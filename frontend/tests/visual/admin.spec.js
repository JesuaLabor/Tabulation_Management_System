import { expect, test } from '@playwright/test';
import * as data from './fixtures.js';

const SECTIONS = ['monitor', 'projector', 'analytics', 'branding', 'cuts', 'rounds', 'criteria', 'contestants', 'judges', 'reports', 'awards', 'audit', 'backup'];
const THEMES = ['dark', 'light', 'soft'];

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

const ROUTES = {
  '/api/branding/active': () => data.branding,
  '/api/admin/branding': () => data.brandings,
  '/api/admin/contestants': () => data.contestants,
  '/api/admin/judges': () => data.judges,
  '/api/admin/rounds': () => data.rounds,
  '/api/admin/criteria': () => data.criteria,
  '/api/admin/cuts': () => data.cuts,
  '/api/admin/scores/all': () => data.scores,
  '/api/admin/reports/total-scores': () => data.totalScores,
  '/api/admin/reports/round-scores': () => data.roundScores,
  '/api/admin/reports/cut-scores': () => data.cutScores,
  '/api/admin/reports/judge-scores': () => data.judgeScores,
  '/api/admin/reports/criteria-scores': () => data.criteriaScores,
  '/api/admin/audit-logs': () => data.auditLogs,
  '/api/admin/settings/tiebreak': () => data.tieBreak,
  '/api/admin/projector': () => data.projector,
  '/api/admin/awards': () => data.awardResults.map((r) => r.award),
  '/api/admin/awards/results': () => data.awardResults,
  '/api/public/results': () => data.publicResults,
};

async function prepare(page, theme, { authenticated = true } = {}) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('Failed to load resource')) errors.push(message.text());
  });

  await page.clock.setFixedTime(data.NOW);
  // Web fonts load from the network; block them so screenshots don't depend on connectivity.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/api/sse/stream') return route.abort();
      const handler = ROUTES[pathname];
      return route.fulfill(handler ? json(handler()) : json({ error: 'not mocked' }, 404));
    },
  );
  await page.addInitScript(
    ({ themeName, signedIn }) => {
      localStorage.setItem('adminTheme', themeName);
      if (signedIn) localStorage.setItem('adminToken', 'visual-test-token');
      else localStorage.removeItem('adminToken');
    },
    { themeName: theme, signedIn: authenticated },
  );
  return errors;
}

async function settle(page) {
  await page.locator('h1').first().waitFor();
  await expect(page.locator('.ui-skeleton')).toHaveCount(0);
}

for (const theme of THEMES) {
  test(`login · ${theme}`, async ({ page }) => {
    const errors = await prepare(page, theme, { authenticated: false });
    await page.goto('/admin');
    await page.locator('#admin-access-key').waitFor();
    await expect(page).toHaveScreenshot(`login-${theme}.png`);
    expect(errors).toEqual([]);
  });

  for (const section of SECTIONS) {
    test(`${section} · ${theme}`, async ({ page }) => {
      const errors = await prepare(page, theme);
      await page.goto(`/admin/${section}`);
      await settle(page);
      await expect(page).toHaveScreenshot(`${section}-${theme}.png`, {
        fullPage: true,
        mask: [page.locator('.adm-live-note')],
      });
      expect(errors).toEqual([]);
    });
  }
}

test('contestant drawer guards unsaved changes', async ({ page }) => {
  await prepare(page, 'dark');
  await page.goto('/admin/contestants');
  await settle(page);
  await page.getByRole('button', { name: 'Add contestant' }).first().click();
  await page.getByLabel('Full name').fill('Draft contestant');
  await page.keyboard.press('Escape');
  const guard = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByLabel('Full name')).toHaveValue('Draft contestant');
});

test('sidebar links update the URL and keep history', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The sidebar is a drawer on mobile');
  await prepare(page, 'dark');
  await page.goto('/admin/monitor');
  await settle(page);
  await page.getByRole('link', { name: /Rounds/ }).click();
  await expect(page).toHaveURL(/\/admin\/rounds$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Rounds' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/monitor$/);
});

test('projector · winner reveal in progress', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The projector is a big-screen view');
  const errors = await prepare(page, 'dark', { authenticated: false });
  await page.setViewportSize({ width: 1920, height: 1080 });
  const entries = data.publicResults.entries.slice(3, 5).map((e, i) => ({ ...e, label: ['3rd runner-up', '4th runner-up'][i] }));
  await page.route('**/api/public/results', (route) =>
    route.fulfill(json({ ...data.publicResults, mode: 'reveal', total: 5, revealed: 2, entries })),
  );
  await page.goto('/projector');
  await page.locator('.pj-slot--shown').first().waitFor();
  await page.waitForTimeout(1000); // let the reveal animation finish
  await expect(page).toHaveScreenshot('projector-reveal.png');
  expect(errors).toEqual([]);
});

test('public results page', async ({ page }) => {
  const errors = await prepare(page, 'dark', { authenticated: false });
  await page.goto('/results');
  await page.locator('.rp-row').first().waitFor();
  await expect(page).toHaveScreenshot('results-page.png', { fullPage: true });
  expect(errors).toEqual([]);
});
