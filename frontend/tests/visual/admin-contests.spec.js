import { expect, test } from '@playwright/test';
import * as data from './fixtures.js';

// Behaviour of the separate-contest controls in the admin console: which rounds a contestant is
// entered in, and which division a round is for. The API is mocked; saves are recorded.

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function mockAdmin(page, { contestants = data.contestants } = {}) {
  const saved = [];
  const routes = {
    '/api/branding/active': data.branding,
    '/api/admin/branding': data.brandings,
    '/api/admin/contestants': contestants,
    '/api/admin/judges': data.judges,
    '/api/admin/rounds': data.rounds,
    '/api/admin/criteria': data.criteria,
    '/api/admin/cuts': data.cuts,
    '/api/admin/scores/all': data.scores,
    '/api/admin/projector': data.projector,
    '/api/admin/settings/tiebreak': data.tieBreak,
  };
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      if (pathname === '/api/sse/stream') return route.abort();
      if (request.method() === 'PUT') {
        saved.push({ path: pathname, body: request.postDataJSON() });
        return route.fulfill(json({ message: 'ok' }));
      }
      return pathname in routes ? route.fulfill(json(routes[pathname])) : route.fulfill(json({ error: 'not mocked' }, 404));
    },
  );
  await page.addInitScript(() => localStorage.setItem('adminToken', 'visual-test-token'));
  return saved;
}

test('a contestant can be entered in chosen rounds only', async ({ page }) => {
  const saved = await mockAdmin(page, {
    contestants: data.contestants.map((c) => (c.id === 'p2' ? { ...c, round_ids: ['r2'] } : c)),
  });
  await page.goto('/admin/contestants');
  await page.locator('h1').first().waitFor();

  // A contestant with entries is marked on the list.
  await expect(page.getByText('Only: Evening gown').first()).toBeVisible();

  // Maria has none: tick a round, save, and only that round is sent.
  await page.getByRole('button', { name: 'Edit Maria Santos' }).first().click();
  const entered = page.getByRole('group', { name: 'Entered in' });
  await expect(entered.getByRole('checkbox')).toHaveCount(data.rounds.length);
  await expect(entered.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await expect(entered.getByRole('status')).toHaveText('No rounds ticked: scored in every round for their division.');
  await entered.getByLabel(/Final question/).check();
  await expect(entered.getByRole('status')).toHaveText('Scored only in: Final question.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0].path).toBe('/api/admin/contestants/p1');
  expect(saved[0].body.round_ids).toEqual(['r3']);

  // Andrea starts in Evening gown; unticking it sends an empty list, which clears the entry.
  await page.getByRole('button', { name: 'Edit Andrea Lim' }).first().click();
  await expect(entered.getByLabel(/Evening gown/)).toBeChecked();
  await entered.getByLabel(/Evening gown/).uncheck();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => saved.length).toBe(2);
  expect(saved[1].path).toBe('/api/admin/contestants/p2');
  expect(saved[1].body.round_ids).toEqual([]);
});

test('a round can be limited to one division', async ({ page }) => {
  const saved = await mockAdmin(page);
  await page.goto('/admin/rounds');
  await page.locator('h1').first().waitFor();

  await page.getByRole('button', { name: 'Edit Evening gown' }).click();
  const contestants = page.getByLabel('Contestants', { exact: true });
  await expect(contestants).toHaveValue('');
  await expect(contestants.locator('option')).toHaveText(['Every division', 'Male only', 'Female only']);
  await contestants.selectOption({ label: 'Female only' });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0].path).toBe('/api/admin/rounds/r2');
  expect(saved[0].body.division).toBe('Female');
  // The rest of the round is sent unchanged.
  expect(saved[0].body).toMatchObject({ name: 'Evening gown', weight: 40, status: 'Live' });
});
