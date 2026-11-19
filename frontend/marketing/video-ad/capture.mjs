// Takes the app screenshots used by the video ad. Every /api call is answered from the demo
// event in tests/visual/fixtures.js, so the real database is never read or written.
// Needs the dev server running on port 3000 (npm start).
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import * as data from '../../tests/visual/fixtures.js';

// A LAN-style hostname mapped to this machine, so sign-in links look the way judges see them
// on the venue Wi-Fi (the admin warns about "localhost" links).
const HOST = 'tabulation.local';
const BASE = `http://${HOST}:${process.env.AD_PORT || 3000}`;
const OUT = fileURLToPath(new URL('./assets/', import.meta.url));
const shotPath = (name) => `${OUT}${name}`;
// Gold accent so the admin screens match the ad's palette.
const branding = { ...data.branding, primary_color: '#d9a441' };
const judge = data.judges[1];
const liveRounds = data.rounds.filter((r) => r.status === 'Live');

const ROUTES = {
  '/api/branding/active': () => branding,
  '/api/admin/branding': () => [branding, ...data.brandings.slice(1)],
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
  '/api/results': () => data.totalScores,
  '/api/judges/verify': () => judge,
  '/api/judge/rounds': () => liveRounds,
  '/api/judge/criteria': () => data.criteria.filter((c) => liveRounds.some((r) => r.id === c.round_id)),
  '/api/judge/contestants': () => data.contestants.filter((c) => c.status === 'Active'),
  '/api/judge/scores': () => data.scores.filter((s) => s.judge_id === judge.id && s.round_id === 'r2'),
};

async function open(browser, path, { viewport, scale, judgeKey = false, theme = 'dark' }) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: scale, colorScheme: 'dark' });
  await page.clock.setFixedTime(data.NOW);
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    const handler = ROUTES[pathname];
    if (req.method() !== 'GET' || !handler) return route.abort();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(handler()) });
  });
  await page.addInitScript(({ withJudge, key, themeName }) => {
    localStorage.setItem('adminToken', 'demo-token');
    localStorage.setItem('adminTheme', themeName);
    if (withJudge) localStorage.setItem('judgeAccessKey', key);
  }, { withJudge: judgeKey, key: judge.access_key, themeName: theme });
  await page.goto(`${BASE}${path}`);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

async function settle(page, ms = 1200) {
  await page.locator('.ui-skeleton').first().waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`] });
const desktop = { viewport: { width: 1280, height: 800 }, scale: 2 };
const shots = [];

// Single cards cut out of the admin pages; a whole page is too small to read in a 9:16 video.
const cardTitled = (title) => (page) =>
  page.locator('.ui-card').filter({ has: page.locator('.ui-card__heading', { hasText: title }) }).first();
const CARDS = {
  monitor: [
    ['card-kpis', (page) => page.locator('.adm-kpis').first()],
    ['card-matrix', cardTitled('Scoring progress')],
    ['card-top5', cardTitled('Projected top 5')],
  ],
  analytics: [['card-top10', cardTitled('Top 10 overall')]],
  reports: [['card-podium', (page) => page.locator('.adm-podium').first()]],
  branding: [['card-preview', cardTitled(/^Preview/)]],
};

for (const section of ['monitor', 'rounds', 'analytics', 'reports', 'branding']) {
  const page = await open(browser, `/admin/${section}`, desktop);
  await settle(page, section === 'analytics' ? 2000 : 1200);
  await page.screenshot({ path: shotPath(`admin-${section}.png`) });
  shots.push(`admin-${section}.png`);
  for (const [name, locate] of CARDS[section] || []) {
    await locate(page).screenshot({ path: shotPath(`${name}.png`) });
    shots.push(`${name}.png`);
  }
  await page.close();
}

{
  const page = await open(browser, '/admin/judges', desktop);
  await settle(page);
  await page.getByRole('button', { name: `Show sign-in for ${data.judges[0].name}` }).click();
  await page.locator('[role="dialog"] canvas, [role="dialog"] img').first().waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: shotPath('admin-judge-qr.png') });
  await page.locator('[role="dialog"]').screenshot({ path: shotPath('card-qr.png') });
  shots.push('admin-judge-qr.png', 'card-qr.png');
  await page.close();
}

{
  const page = await open(browser, '/judge', { viewport: { width: 390, height: 844 }, scale: 3, judgeKey: true });
  await page.locator('.cpb-name').waitFor();
  await page.waitForTimeout(1500);
  // On phones the score sliders sit below the status panels; scroll the contestant card to the top.
  await page.evaluate(() => {
    const target = document.querySelector('.cpb-name');
    let scroller = target.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))) {
      scroller = scroller.parentElement;
    }
    scroller = scroller || document.scrollingElement;
    const offset = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
    scroller.scrollTop += target.getBoundingClientRect().top - offset - 110;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: shotPath('judge-phone.png') });
  shots.push('judge-phone.png');
  await page.close();
}

{
  const page = await open(browser, '/judge', { viewport: { width: 1280, height: 800 }, scale: 2, judgeKey: true });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: shotPath('judge-tablet.png') });
  shots.push('judge-tablet.png');
  await page.close();
}

{
  const page = await open(browser, '/projector', { viewport: { width: 1920, height: 1080 }, scale: 1 });
  // The settings and fullscreen buttons are operator controls, not part of what the audience sees.
  await page.addStyleTag({ content: '.action-buttons { display: none; }' });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: shotPath('projector.png') });
  shots.push('projector.png');
  await page.close();
}

await browser.close();
console.log(`Saved ${shots.length} screenshots to ${OUT}`);
