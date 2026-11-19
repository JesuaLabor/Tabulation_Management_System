// Captures real screens of the demo copy of the app for the ad.
//
//   BASE=http://127.0.0.1:3005 API=http://localhost:8091 ADMIN_KEY=... JUDGE_KEY=... \
//     node scripts/capture-screens.mjs [outDir] [--survey]
//
// --survey grabs every admin section in light and dark at 1x, to pick shots from.

import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.BASE || 'http://127.0.0.1:3005';
const API = process.env.API || 'http://localhost:8091';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const args = process.argv.slice(2);
const survey = args.includes('--survey');
const outDir = args.find((a) => !a.startsWith('--')) || 'assets/screens';
await mkdir(outDir, { recursive: true });

const { token } = await (
  await fetch(`${API}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ admin_key: process.env.ADMIN_KEY }),
  })
).json();

const browser = await chromium.launch({ executablePath: CHROME, headless: true });

async function adminPage(theme, { width = 1600, height = 1000, scale = 2 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, ignoreHTTPSErrors: true });
  await context.addInitScript(
    ([t, th]) => {
      localStorage.setItem('adminToken', t);
      localStorage.setItem('adminTheme', th);
    },
    [token, theme],
  );
  return context.newPage();
}

async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
}

async function shoot(page, name, options = {}) {
  await page.screenshot({ path: `${outDir}/${name}.png`, ...options });
  console.log(`${outDir}/${name}.png`);
}

const SECTIONS = ['monitor', 'analytics', 'branding', 'rounds', 'criteria', 'contestants', 'judges', 'reports', 'awards', 'audit'];

if (survey) {
  for (const theme of ['light', 'dark']) {
    const page = await adminPage(theme, { width: 1440, height: 900, scale: 1 });
    for (const section of SECTIONS) {
      await page.goto(`${BASE}/admin/${section}`);
      await settle(page);
      await shoot(page, `survey-${theme}-${section}`);
    }
    await page.context().close();
  }
  const judge = await browser.newContext({
    viewport: { width: 430, height: 932 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const page = await judge.newPage();
  await page.goto(`${BASE}/judge?key=${encodeURIComponent(process.env.JUDGE_KEY)}`);
  await settle(page);
  await shoot(page, 'survey-judge-home');
  await judge.close();
}

// A judge scores #9 in the live round and submits. --judge uses a phone; --judge=<prefix>:<W>x<H>:<scale>
// picks another device, e.g. --judge=tablet-l:1180x820:2 for a landscape iPad.
for (const arg of args.filter((a) => a === '--judge' || a.startsWith('--judge='))) {
  const [prefix, size, scale] = arg === '--judge' ? ['judge', '430x932', '3'] : arg.slice('--judge='.length).split(':');
  const [width, height] = size.split('x').map(Number);
  const phone = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: Number(scale),
    isMobile: phone,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/judge?key=${encodeURIComponent(process.env.JUDGE_KEY)}`);
  await settle(page);
  await page.locator('.timeline-card', { hasText: 'Evening Gown' }).click();
  await settle(page);
  const hamburger = page.locator('.mobile-hamburger');
  if (await hamburger.isVisible()) await hamburger.click();
  await page.locator('.contestant-card', { hasText: 'Isla Navarro' }).click();
  await settle(page);
  await shoot(page, `${prefix}-01-selected`);
  await shoot(page, `${prefix}-01-selected-full`, { fullPage: true });

  const inputs = page.locator('.criteria-block input[type=number]');
  for (const [i, v] of ['9.2', '8.8', '9.0'].entries()) {
    await inputs.nth(i).fill(v);
    await page.waitForTimeout(250);
    await shoot(page, `${prefix}-02-filled-${i + 1}`);
    await shoot(page, `${prefix}-02-filled-${i + 1}-full`, { fullPage: true });
  }

  await page.locator('.btn-submit-lock-new').click();
  await page.waitForTimeout(400);
  await shoot(page, `${prefix}-03-confirm`);
  await page.locator('.modal-content .btn-submit').click();
  await page.waitForTimeout(700);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  await shoot(page, `${prefix}-04-submitted`);
  // The confirmation dismisses itself after 3.6 s; this is the same screen without it.
  await page.waitForTimeout(4200);
  await shoot(page, `${prefix}-05-next`);
  await context.close();
}

// The live monitor and other admin screens at 2x, light theme.
for (const arg of args.filter((a) => a.startsWith('--admin='))) {
  const [section, name] = arg.slice('--admin='.length).split(':');
  const page = await adminPage('light');
  await page.goto(`${BASE}/admin/${section}`);
  await settle(page);
  await shoot(page, name || `admin-${section}`);
  await shoot(page, `${name || `admin-${section}`}-full`, { fullPage: true });
  await page.context().close();
}

await browser.close();
