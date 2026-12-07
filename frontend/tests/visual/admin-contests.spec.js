import { expect, test } from '@playwright/test';
import * as data from './fixtures.js';

// Behaviour of the separate-contest controls in the admin console: which rounds a contestant is
// entered in, and which division a round is for. The API is mocked; saves are recorded.

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function mockAdmin(page, { contestants = data.contestants, brandings = data.brandings } = {}) {
  const saved = [];
  const routes = {
    '/api/branding/active': data.branding,
    '/api/admin/branding': brandings,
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

test('the report logo accepts PNG and JPG only and is saved with the branding', async ({ page }) => {
  const saved = await mockAdmin(page);
  await page.goto('/admin/branding');
  await page.locator('h1').first().waitFor();

  // A second upload, next to the event logo, for the PDF reports.
  await expect(page.getByText('Report logo', { exact: true })).toBeVisible();
  await expect(page.getByText('Drop report logo here')).toBeVisible();
  const reportInput = page.locator('input[type="file"]').nth(1);
  await expect(reportInput).toHaveAttribute('accept', 'image/png,image/jpeg');

  // PDFs can't print an SVG: refused with a reason, and nothing is attached.
  await reportInput.setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
  await expect(page.getByText("Report logo must be a PNG or JPG file. PDF reports can't print SVG")).toBeVisible();
  await expect(page.getByText('Drop report logo here')).toBeVisible();

  // A PNG is attached and previewed on a white surface.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  await reportInput.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText('Report logo selected')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Report logo preview' })).toBeVisible();

  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0].path).toBe('/api/admin/branding/brand1');
  expect(saved[0].body.report_logo).toMatch(/^data:image\/png;base64,/);
  expect(saved[0].body.event_name).toBe('Aurora Pageant 2026');
});

test('removing the report logo sends an empty one, so reports use the event logo', async ({ page }) => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const saved = await mockAdmin(page, { brandings: [{ ...data.branding, report_logo: png }, data.brandings[1]] });
  await page.goto('/admin/branding');
  await page.locator('h1').first().waitFor();
  await expect(page.getByText('Report logo selected')).toBeVisible();

  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('Drop report logo here')).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0].body.report_logo).toBe('');
});
