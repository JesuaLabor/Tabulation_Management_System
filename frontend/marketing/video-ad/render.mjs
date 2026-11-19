// Renders ad.html to an MP4 by stepping its timeline frame by frame and piping the frames to ffmpeg.
//
//   npm run ad:render
//   npm run ad:render -- --contact "0917 123 4567 · fb.com/yourpage"
//   npm run ad:render -- --stills          (a few PNG frames to check the layout quickly)
//
// Text options: --productLine1 --productLine2 --tagline --cta --ctaSub --contact --audience
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const TEXT_OPTIONS = ['productLine1', 'productLine2', 'tagline', 'cta', 'ctaSub', 'contact', 'audience'];

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
const fps = Number(option('fps') || 30);
const stills = args.includes('--stills');
const outDir = `${HERE}out/`;
const outFile = option('out') || `${outDir}tabulation-ad-9x16.mp4`;

const url = pathToFileURL(`${HERE}ad.html`);
url.searchParams.set('render', '1');
for (const name of TEXT_OPTIONS) {
  const value = option(name);
  if (value !== undefined) url.searchParams.set(name, value);
}

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(url.href);
await page.evaluate(() => window.adReady);
const duration = await page.evaluate(() => window.AD_DURATION);

if (stills) {
  // One frame from the middle of each scene, plus the final frame.
  const times = await page.evaluate(() =>
    [...document.querySelectorAll('.scene')].map((s) => (Number(s.dataset.start) + Number(s.dataset.end)) / 2 + 0.4),
  );
  times.push(duration - 0.05);
  for (const [i, t] of times.entries()) {
    await page.evaluate((time) => window.renderFrame(time), t);
    await page.screenshot({ path: `${outDir}still-${String(i + 1).padStart(2, '0')}.png` });
  }
  console.log(`Saved ${times.length} stills to ${outDir}`);
} else {
  const ffmpeg = spawn('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', outFile,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const finished = new Promise((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))));
  });

  const frames = Math.round(duration * fps);
  for (let frame = 0; frame < frames; frame += 1) {
    await page.evaluate((time) => window.renderFrame(time), frame / fps);
    const png = await page.screenshot({ type: 'png' });
    if (!ffmpeg.stdin.write(png)) await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));
    if (frame % fps === 0) process.stdout.write(`\rRendering ${Math.round((frame / frames) * 100)}%`);
  }
  ffmpeg.stdin.end();
  await finished;
  console.log(`\rRendered ${frames} frames (${duration}s at ${fps} fps) to ${outFile}`);
}

await browser.close();
if (errors.length) {
  console.error('Page errors:', errors);
  process.exitCode = 1;
}
