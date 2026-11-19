import { expect, test } from '@playwright/test';

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

// Maria follows her division, so she is kept out of the Sing contest round; Niong is entered in
// the singing round only.
function eventData() {
  return {
    rounds: [
      { id: 'r1', name: 'Evening Gown', order: 1, weight: 100, status: 'Live' },
      { id: 'r2', name: 'Singing Contest', order: 2, weight: 0, status: 'Live', division: 'Sing' },
    ],
    criteria: [
      { id: 'c1', name: 'Elegance', max_score: 10, weight: 100, round_id: 'r1' },
      { id: 'c2', name: 'Voice', max_score: 10, weight: 100, round_id: 'r2' },
    ],
    contestants: [
      { id: 'p1', pageant_number: 1, name: 'Maria', category: 'Female', status: 'Active' },
      { id: 'p2', pageant_number: 2, name: 'Niong', category: 'Female', status: 'Active', round_ids: ['r2'] },
    ],
    scores: [],
    posted: [],
  };
}

// Serves the judge API from `data`; submitted scores are kept so later reads see them.
async function mockApi(page, data, { tourSeen = true } = {}) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      if (pathname === '/api/judge/scores' && request.method() === 'POST') {
        const body = request.postDataJSON();
        const score = { ...body, id: `s${data.scores.length + 1}`, judge_id: 'j1' };
        data.posted.push(body);
        data.scores.push(score);
        return route.fulfill(json(score, 201));
      }
      const routes = {
        '/api/branding/active': { event_name: 'Miss Riverside', category_mode: 'both' },
        '/api/judges/verify': { id: 'j1', name: 'Cora', status: 'Accepted', round_ids: ['r1', 'r2'] },
        '/api/judge/rounds': data.rounds,
        '/api/judge/criteria': data.criteria,
        '/api/judge/contestants': data.contestants,
        '/api/judge/scores': data.scores,
      };
      return pathname in routes ? route.fulfill(json(routes[pathname])) : route.abort();
    },
  );
  await page.addInitScript((seen) => {
    localStorage.setItem('judgeAccessKey', 'K7QM-2XRP-9HDT');
    if (seen) localStorage.setItem('judgeTourSeen', '1');
    else localStorage.removeItem('judgeTourSeen');
  }, tourSeen);
}

const bar = (page) => page.locator('.timeline-cards .t-card-name');
const name = (page) => page.locator('.cpb-name');

test('the round bar shows only the selected contestant’s rounds', async ({ page }) => {
  await mockApi(page, eventData());
  await page.goto('/judge');
  const toggle = page.locator('.timeline-rounds-toggle');

  // Evening Gown: Maria isn't in the Sing contest, so the bar shows only her round.
  await expect(name(page)).toHaveText('Maria');
  await expect(bar(page)).toHaveText(['Evening Gown']);
  await expect(page.locator('.cpb-entered')).toHaveCount(0);

  // The judge can still reach the other rounds.
  await expect(toggle).toHaveText('Show all rounds ›');
  await toggle.click();
  await expect(bar(page)).toHaveText(['Evening Gown', 'Singing Contest']);
  await expect(toggle).toHaveText("Show only Maria's rounds");

  // Singing Contest: Niong is selected and the bar narrows to her round.
  await bar(page).filter({ hasText: 'Singing Contest' }).click();
  await expect(name(page)).toHaveText('Niong');
  await expect(bar(page)).toHaveText(['Singing Contest']);
  await expect(page.locator('.cpb-entered')).toHaveText('Entered in: Singing Contest');
  await expect(toggle).toHaveText('Show all rounds ›');

  // And back to the pageant.
  await toggle.click();
  await bar(page).filter({ hasText: 'Evening Gown' }).click();
  await expect(name(page)).toHaveText('Maria');
  await expect(bar(page)).toHaveText(['Evening Gown']);
});

test('opens on the live round, not a finished one', async ({ page }) => {
  const data = eventData();
  data.rounds[0].status = 'Completed';
  await mockApi(page, data);
  await page.goto('/judge');
  await expect(page.locator('.timeline-card.active .t-card-name')).toHaveText('Singing Contest');
  await expect(name(page)).toHaveText('Niong');
});

test('scoring: blank boxes, every criterion required, decimals, progress and review', async ({ page }) => {
  const data = eventData();
  data.criteria.push({ id: 'c3', name: 'Poise', max_score: 10, weight: 0, round_id: 'r1' });
  await mockApi(page, data);
  await page.goto('/judge');
  await expect(name(page)).toHaveText('Maria');

  const elegance = page.getByLabel('Elegance score, 0 to 10');
  const poise = page.getByLabel('Poise score, 0 to 10');
  await expect(elegance).toHaveValue('');
  await expect(elegance).toHaveAttribute('placeholder', '–');
  await expect(elegance).toHaveAttribute('inputmode', 'decimal');
  await expect(page.getByLabel('Elegance slider')).toHaveAttribute('step', '0.1');
  await expect(page.locator('.timeline-card.active .t-card-progress')).toHaveText('0 / 1 scored');

  // One criterion left blank: Submit names it and sends nothing.
  await elegance.fill('8.5');
  await page.getByRole('button', { name: /submit score/i }).click();
  await expect(page.getByText('Missing: Poise.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Confirm Submission' })).toHaveCount(0);

  await poise.fill('9');
  await page.getByRole('button', { name: /submit score/i }).click();
  await expect(page.getByText('They become final when the organizer completes the round.')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm Submit' }).click();

  await expect.poll(() => data.posted.map((s) => s.score).sort()).toEqual([8.5, 9]);
  await expect(page.locator('.timeline-card.active .t-card-progress')).toHaveText('1 / 1 scored');
  await expect(page.locator('.round-done-banner')).toContainText('All done for Evening Gown');
  await page.getByRole('button', { name: 'Go to Singing Contest ›' }).click();
  await expect(name(page)).toHaveText('Niong');

  // The review table lists the judge's own scores for a round.
  await page.locator('.timeline-rounds-toggle').click();
  await bar(page).filter({ hasText: 'Evening Gown' }).click();
  // On phones the contestant list (and this button) sits behind the menu button.
  const menu = page.locator('.mobile-hamburger');
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'My scores for this round' }).click();
  const row = page.getByRole('dialog', { name: 'My scores for Evening Gown' }).getByRole('row', { name: /Maria/ });
  await expect(row).toContainText('8.5');
  await expect(row).toContainText('Scored');
});

test('a round status change keeps the judge on their round', async ({ page }) => {
  const data = eventData();
  await mockApi(page, data);
  await page.goto('/judge');
  await page.locator('.timeline-rounds-toggle').click();
  await bar(page).filter({ hasText: 'Singing Contest' }).click();
  await expect(name(page)).toHaveText('Niong');

  // The organizer completes the other round; the 3-second poll picks it up and reloads.
  data.rounds[0].status = 'Completed';
  await expect(page.getByText(/COMPLETED — Round "Evening Gown"/)).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.timeline-card.active .t-card-name')).toHaveText('Singing Contest');
  await expect(name(page)).toHaveText('Niong');
});

test('first sign-in shows a three-step walkthrough once', async ({ page }) => {
  await mockApi(page, eventData(), { tourSeen: false });
  await page.goto('/judge');
  const tour = page.getByRole('dialog', { name: 'How judging works' });
  await expect(tour).toContainText('Step 1 of 3');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText('Step 2 of 3');
  await tour.getByRole('button', { name: 'Next' }).click();
  await tour.getByRole('button', { name: 'Start judging' }).click();
  await expect(tour).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('judgeTourSeen'))).toBe('1');
});
