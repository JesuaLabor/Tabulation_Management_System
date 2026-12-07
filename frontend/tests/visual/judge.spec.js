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
    branding: { event_name: 'Miss Riverside', category_mode: 'both' },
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
        '/api/branding/active': data.branding,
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

test('the division tab decides which rounds the bar shows', async ({ page }) => {
  const data = eventData();
  data.branding.divisions = [
    { id: 'male', name: 'Male' },
    { id: 'female', name: 'Female' },
    { id: 'sing', name: 'Sing' },
  ];
  data.contestants = [
    { id: 'p1', pageant_number: 1, name: 'Maria', category: 'Female', status: 'Active' },
    // Numbers restart in each division, so Leo is #1 like Maria.
    { id: 'p2', pageant_number: 1, name: 'Leo', category: 'Male', status: 'Active' },
    { id: 'p3', pageant_number: 3, name: 'Niong', category: 'Sing', status: 'Active' },
    // A pageant candidate who also sings: ticked into both rounds.
    { id: 'p4', pageant_number: 4, name: 'Ana', category: 'Female', status: 'Active', round_ids: ['r1', 'r2'] },
  ];
  await mockApi(page, data);
  await page.goto('/judge');
  // Tabs live in the contestant panel, which is a drawer on phones.
  const tab = async (label) => {
    const menu = page.locator('.mobile-hamburger');
    if ((await menu.isVisible()) && !(await page.locator('.col-left.show').count())) await menu.click();
    return page.locator('.division-filter-tab').filter({ has: page.locator('.division-chip-label', { hasText: new RegExp(`^${label}$`) }) });
  };
  const active = page.locator('.timeline-card.active .t-card-name');
  // The "x / y scored" on each visible round card, counted within the tab.
  const counts = () => page.locator('.timeline-card .t-card-progress');

  // All: every round; Evening Gown lists the pageant candidates, not the singing contestant.
  await (await tab('All')).click();
  await expect(bar(page)).toHaveText(['Evening Gown', 'Singing Contest']);
  await expect(active).toHaveText('Evening Gown');
  await expect(page.getByText('Niong')).toHaveCount(0);
  await expect(counts()).toHaveText(['0 / 3 scored', '0 / 2 scored']); // Maria, Leo, Ana | Niong, Ana

  // Selecting a contestant no longer changes the bar.
  await (await tab('All')).click();
  await page.locator('.col-left').getByText('Leo', { exact: true }).click();
  await expect(name(page)).toHaveText('Leo');
  await expect(bar(page)).toHaveText(['Evening Gown', 'Singing Contest']);

  // My scores on All: one group per division, each with its own count.
  const review = page.getByRole('dialog', { name: 'My scores for Evening Gown' });
  const openReview = async () => {
    await tab('All'); // opens the drawer on phones
    await page.getByRole('button', { name: 'My scores for this round' }).click();
  };
  await openReview();
  await expect(review.getByRole('heading')).toHaveText('My scores · Evening Gown');
  // Groups follow the division order set in Branding (Male, Female, Sing here).
  await expect(review.locator('.review-group')).toHaveText(['Male · 0 of 1 scored', 'Female · 0 of 2 scored']);
  await expect(review.locator('tbody tr:not(.review-group) td:first-child')).toHaveText(['#1 Leo', '#1 Maria', '#4 Ana']);
  await review.getByRole('button', { name: 'Close' }).click();

  // On a division tab: that division only, named in the title, no group rows.
  await (await tab('Female')).click();
  await openReview();
  await expect(review.getByRole('heading')).toHaveText('My scores · Evening Gown · Female');
  await expect(review.locator('.review-group')).toHaveCount(0);
  await expect(review.locator('tbody tr td:first-child')).toHaveText(['#1 Maria', '#4 Ana']);
  await review.getByRole('button', { name: 'Close' }).click();

  // Sing: only the singing round, which the bar switches to.
  await (await tab('Sing')).click();
  await expect(bar(page)).toHaveText(['Singing Contest']);
  await expect(active).toHaveText('Singing Contest');
  await expect(name(page)).toHaveText('Niong');
  await expect(counts()).toHaveText(['0 / 1 scored']);

  // Female: Evening Gown (Maria) and Singing (Ana is entered); the round stays where it was.
  await (await tab('Female')).click();
  await expect(bar(page)).toHaveText(['Evening Gown', 'Singing Contest']);
  await expect(active).toHaveText('Singing Contest');
  await expect(name(page)).toHaveText('Ana');
  await expect(page.locator('.cpb-entered')).toHaveText('Entered in: Evening Gown, Singing Contest');
  await expect(counts()).toHaveText(['0 / 2 scored', '0 / 1 scored']); // Maria, Ana | Ana

  // Male: no Male contestant sings, so only Evening Gown, and the bar moves there.
  await (await tab('Male')).click();
  await expect(bar(page)).toHaveText(['Evening Gown']);
  await expect(active).toHaveText('Evening Gown');
  await expect(name(page)).toHaveText('Leo');
  await expect(counts()).toHaveText(['0 / 1 scored']);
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
  // No "All done" banner: the card count and the Scored badges already say it.
  await expect(page.getByText(/All done for/)).toHaveCount(0);

  // The review table lists the judge's own scores for a round.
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

test('division chips fit the panel for any number of divisions', async ({ page }) => {
  const data = eventData();
  const longName = 'Little Mister and Miss Barangay';
  data.branding.divisions = ['Male', 'Female', 'Sing', 'Dance', 'Kids', longName].map((n) => ({ id: n.toLowerCase(), name: n, icon: '★', color: '#8b5cf6' }));
  data.contestants = [
    { id: 'p1', pageant_number: 1, name: 'Maria', category: 'Female', status: 'Active' },
    { id: 'p2', pageant_number: 1, name: 'Leo', category: 'Male', status: 'Active' },
    { id: 'p3', pageant_number: 2, name: 'Lia', category: 'Female', status: 'Active' },
    { id: 'p4', pageant_number: 1, name: 'Niong', category: 'Sing', status: 'Active' },
    { id: 'p5', pageant_number: 1, name: 'Tess', category: 'Kids', status: 'Active' },
  ];
  await mockApi(page, data);
  await page.goto('/judge');
  await expect(name(page)).toBeVisible();
  const menu = page.locator('.mobile-hamburger');
  if (await menu.isVisible()) await menu.click();

  const chips = page.locator('.division-filter-tab');
  await expect(page.getByRole('radiogroup', { name: 'Division' })).toBeVisible();
  await expect(chips.locator('.division-chip-label')).toHaveText(['All', 'Male', 'Female', 'Sing', 'Dance', 'Kids', longName]);
  // "All" counts the open round (Evening Gown: Maria, Leo, Lia, Tess); each division counts what
  // choosing it would list, so Sing already shows Niong although the singing round isn't open.
  await expect(chips.locator('.status-tab-count')).toHaveText(['4', '1', '2', '1', '0', '1', '0']);
  await expect(page.locator('.status-filter-tab').first().locator('.status-tab-count')).toHaveText('4');
  await expect(chips.filter({ hasText: 'Dance' })).toHaveClass(/is-empty/);
  await expect(chips.filter({ hasText: 'Sing' })).not.toHaveClass(/is-empty/);

  await expect(chips.filter({ hasText: 'Female' })).not.toHaveClass(/is-empty/);
  await expect(chips.filter({ hasText: longName })).toHaveAttribute('title', longName);

  // Every chip stays inside the panel, and the row wraps instead of squeezing.
  // On phones, wait for the drawer to finish sliding in.
  await expect.poll(async () => (await page.locator('.contestants-panel').boundingBox()).x).toBeGreaterThanOrEqual(0);
  const panel = await page.locator('.contestants-panel').boundingBox();
  const rows = new Set();
  for (const box of await chips.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))) {
    expect(box.left).toBeGreaterThanOrEqual(panel.x - 1);
    expect(box.right).toBeLessThanOrEqual(panel.x + panel.width + 1);
    expect(box.height).toBeGreaterThanOrEqual(36);
    rows.add(Math.round(box.top));
  }
  expect(rows.size).toBeGreaterThan(1);

  // Responsive: every wrapped row stretches to the panel's edge instead of leaving a ragged gap.
  const edge = (await page.locator('.division-filter').boundingBox()).x + (await page.locator('.division-filter').boundingBox()).width;
  const lines = new Map();
  for (const box of await chips.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))) {
    const key = Math.round(box.top);
    lines.set(key, Math.max(lines.get(key) ?? 0, box.right));
  }
  for (const [top, right] of lines) expect(Math.abs(right - edge), `row at ${top} ends ${right}, panel edge ${edge}`).toBeLessThanOrEqual(2);

  // Selecting still filters, and the radio state follows.
  await chips.filter({ hasText: 'Female' }).click();
  await expect(chips.filter({ hasText: 'Female' })).toHaveAttribute('aria-checked', 'true');
  await expect(chips.first()).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.col-left').getByText('Lia', { exact: true })).toBeVisible();
  await expect(page.locator('.col-left').getByText('Leo', { exact: true })).toHaveCount(0);

  // Switching to Sing opens the singing round. Only "All" follows the round; no other division
  // drops to zero because of it.
  await chips.filter({ hasText: 'Sing' }).click();
  await expect(chips.locator('.status-tab-count')).toHaveText(['1', '1', '2', '1', '0', '1', '0']);
  await expect(chips.filter({ hasText: 'Female' })).not.toHaveClass(/is-empty/);

  // And back: Female returns to Evening Gown, and Sing keeps its own count.
  await chips.filter({ hasText: 'Female' }).click();
  await expect(chips.locator('.status-tab-count')).toHaveText(['4', '1', '2', '1', '0', '1', '0']);
});

test('a sign-in link signs the judge in and removes the key from the address bar', async ({ page }) => {
  await mockApi(page, eventData());
  // No saved key: the link has to do the work. mockApi only sets one for the other tests.
  await page.addInitScript(() => localStorage.removeItem('judgeAccessKey'));
  const verified = [];
  const urls = [];
  page.on('request', (request) => {
    urls.push(request.url());
    if (request.url().includes('/api/judges/verify')) verified.push(request.headers()['x-access-key']);
  });

  await page.goto('/judge#key=K7QM-2XRP-9HDT');
  await expect(name(page)).toBeVisible();
  expect(verified).toContain('K7QM-2XRP-9HDT');
  // The fragment never reaches the server: the key travels only in the header.
  expect(urls.filter((u) => u.includes('K7QM'))).toEqual([]);
  expect(page.url()).not.toContain('K7QM');
  expect(await page.evaluate(() => localStorage.getItem('judgeAccessKey'))).toBe('K7QM-2XRP-9HDT');

  // Links made before the change (?key=) still work, and are cleaned the same way.
  await page.evaluate(() => localStorage.removeItem('judgeAccessKey'));
  await page.goto('/judge?key=K7QM-2XRP-9HDT');
  await expect(name(page)).toBeVisible();
  expect(page.url()).not.toContain('K7QM');
});
