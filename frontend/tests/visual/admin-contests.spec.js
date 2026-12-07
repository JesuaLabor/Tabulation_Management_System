import { expect, test } from '@playwright/test';
import * as data from './fixtures.js';

// Behaviour of the separate-contest controls in the admin console: which rounds a contestant is
// entered in, and which division a round is for. The API is mocked; saves are recorded.

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function mockAdmin(page, { contestants = data.contestants, brandings = data.brandings, rounds = data.rounds } = {}) {
  const saved = [];
  const routes = {
    '/api/branding/active': data.branding,
    '/api/admin/branding': brandings,
    '/api/admin/contestants': contestants,
    '/api/admin/judges': data.judges,
    '/api/admin/rounds': rounds,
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
  await expect(entered.getByRole('status')).toHaveText('No rounds ticked: scored in Preliminaries, Evening gown, Final question.');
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

// A minimal valid PDF, standing in for the server's report.
const TINY_PDF = '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';

test('Print sends the official PDF to the print dialog, for every report and the breakdown', async ({ page }) => {
  await mockAdmin(page);
  const pdfRequests = [];
  await page.route('**/api/admin/reports/pdf/**', (route) => {
    pdfRequests.push(new URL(route.request().url()));
    return route.fulfill({ status: 200, contentType: 'application/pdf', body: TINY_PDF });
  });
  // A browser with a PDF viewer. The real print dialog can't be driven here, so the frame's
  // print() is recorded, and the frame reports itself loaded as a viewer would.
  await page.addInitScript(() => {
    window.__printed = [];
    Object.defineProperty(navigator, 'pdfViewerEnabled', { value: true });
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      get() {
        const frame = this;
        return { focus() {}, print() { window.__printed.push(frame.src); } };
      },
    });
    const src = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
    Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
      get() { return src.get.call(this); },
      set(value) { src.set.call(this, value); setTimeout(() => this.onload && this.onload(), 0); },
    });
  });
  await page.goto('/admin/reports');
  await page.locator('h1').first().waitFor();
  const printed = () => page.evaluate(() => window.__printed.length);

  // By round: the round's official PDF is printed, not the on-screen table.
  await page.getByRole('radio', { name: /By round/ }).click();
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await expect.poll(printed).toBe(1);
  expect(pdfRequests.at(-1).pathname).toBe('/api/admin/reports/pdf/round-scores');
  expect(await page.evaluate(() => window.__printed[0])).toMatch(/^blob:/);

  // By cut.
  await page.getByRole('radio', { name: /By cut/ }).click();
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await expect.poll(printed).toBe(2);
  expect(pdfRequests.at(-1).pathname).toBe('/api/admin/reports/pdf/cut-scores');

  // The leaderboard, and the detailed breakdown of a chosen round.
  await page.getByRole('radio', { name: /Leaderboard/ }).click();
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await expect.poll(printed).toBe(3);
  expect(pdfRequests.at(-1).pathname).toBe('/api/admin/reports/pdf/total-scores');

  await page.getByRole('radio', { name: /By round/ }).click();
  await expect(page.getByRole('button', { name: 'Print detailed breakdown' })).toHaveCount(0); // needs a round
  await page.getByLabel('Round', { exact: true }).selectOption('r2');
  await page.getByRole('button', { name: 'Print detailed breakdown' }).click();
  await expect.poll(printed).toBe(4);
  expect(pdfRequests.at(-1).pathname).toBe('/api/admin/reports/pdf/cross-tab');
  expect(pdfRequests.at(-1).searchParams.get('round_id')).toBe('r2');

  // Score sheets have their own buttons and no report Print.
  await page.getByRole('radio', { name: /Score sheets/ }).click();
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toHaveCount(0);
});

test('Print falls back to a download in a browser that cannot print PDFs', async ({ page }) => {
  await mockAdmin(page);
  await page.route('**/api/admin/reports/pdf/**', (route) => route.fulfill({ status: 200, contentType: 'application/pdf', body: TINY_PDF }));
  await page.addInitScript(() => Object.defineProperty(navigator, 'pdfViewerEnabled', { value: false }));
  await page.goto('/admin/reports');
  await page.locator('h1').first().waitFor();
  await page.getByRole('radio', { name: /By cut/ }).click();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/^cut-report-\d{4}-\d{2}-\d{2}\.pdf$/);
  await expect(page.getByText('This browser can’t print PDFs directly, so the report was downloaded.')).toBeVisible();
  // The button is usable again: no endless spinner.
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeEnabled();
});

test('removing a division that rounds still use offers to open those rounds', async ({ page }) => {
  await mockAdmin(page);
  const puts = [];
  await page.route('**/api/admin/branding/brand1**', (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    const url = new URL(route.request().url());
    puts.push({ release: url.searchParams.get('release_rounds'), body: route.request().postDataJSON() });
    if (url.searchParams.get('release_rounds') === '1') return route.fulfill(json({ message: 'ok' }));
    return route.fulfill(
      json(
        { error: 'The Male division is still used by 2 rounds.', code: 'division_in_use', division: 'Male', contestants: 0, rounds: ['Sport Wear', 'Formal Wear'] },
        409,
      ),
    );
  });
  await page.goto('/admin/branding');
  await page.locator('h1').first().waitFor();
  await page.getByRole('tab', { name: 'Divisions' }).click();
  await page.getByRole('button', { name: /Female Only Pageant/ }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();

  // The refusal becomes a question that names the rounds.
  const ask = page.getByRole('alertdialog', { name: 'Remove the Male division?' });
  await expect(ask).toContainText('These 2 rounds are limited to Male: Sport Wear, Formal Wear.');
  await expect(ask).toContainText('Contestants and scores are not changed.');

  // Keeping the division changes nothing and sends no second save.
  await ask.getByRole('button', { name: 'Keep division' }).click();
  expect(puts).toHaveLength(1);
  expect(puts[0].release).toBeNull();

  // Agreeing saves again with the option set.
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('alertdialog', { name: 'Remove the Male division?' }).getByRole('button', { name: 'Open rounds and save' }).click();
  await expect.poll(() => puts.length).toBe(3);
  expect(puts[2].release).toBe('1');
  expect(puts[2].body.divisions.map((d) => d.name)).toEqual(['Female']);
});

test('a division that still has contestants keeps the plain message', async ({ page }) => {
  await mockAdmin(page);
  await page.route('**/api/admin/branding/brand1**', (route) =>
    route.request().method() !== 'PUT'
      ? route.fallback()
      : route.fulfill(json({ error: 'The Male division still has 2 contestants. Move or delete them before removing it.', code: 'division_in_use', division: 'Male', contestants: 2, rounds: [] }, 409)),
  );
  await page.goto('/admin/branding');
  await page.locator('h1').first().waitFor();
  await page.getByRole('tab', { name: 'Divisions' }).click();
  await page.getByRole('button', { name: /Female Only Pageant/ }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('The Male division still has 2 contestants. Move or delete them before removing it.')).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('the form lists the rounds a contestant gets when nothing is ticked', async ({ page }) => {
  // Evening gown is reserved for the Male division: Maria (Female) isn't in it, Carlos (Male) is.
  const rounds = data.rounds.map((round) => (round.id === 'r2' ? { ...round, division: 'Male' } : round));
  await mockAdmin(page, { rounds });
  await page.goto('/admin/contestants');
  await page.locator('h1').first().waitFor();
  const note = page.getByRole('group', { name: 'Entered in' }).getByRole('status');

  await page.getByRole('button', { name: 'Edit Maria Santos' }).first().click();
  await expect(note).toHaveText('No rounds ticked: scored in Preliminaries, Final question.');
  // Ticking a round replaces the list, whatever the round's division.
  await page.getByRole('group', { name: 'Entered in' }).getByLabel(/Evening gown/).check();
  await expect(note).toHaveText('Scored only in: Evening gown.');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /Discard/ }).click();

  // A division with a round of its own is a separate contest: Carlos is kept out of the open rounds.
  await page.getByRole('button', { name: 'Edit Carlos Reyes' }).first().click();
  await expect(note).toHaveText('No rounds ticked: scored in Evening gown.');
});

test('the form says when no round accepts the contestant’s division', async ({ page }) => {
  // Every round is reserved for the Male division, so Maria (Female) has nowhere to be scored.
  await mockAdmin(page, { rounds: data.rounds.map((round) => ({ ...round, division: 'Male' })) });
  await page.goto('/admin/contestants');
  await page.locator('h1').first().waitFor();
  await page.getByRole('button', { name: 'Edit Maria Santos' }).first().click();
  await expect(page.getByRole('group', { name: 'Entered in' }).getByRole('status')).toHaveText(
    'No rounds ticked, and no round accepts the Female division yet. Tick rounds above, or open a round to every division.',
  );
});
