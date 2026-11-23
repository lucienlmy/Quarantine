// Runs a piece of JavaScript in tools/hands.html and prints what it gives back (for measuring the figure and pistol).
//   node tools/hands-eval.mjs <file.js>      (the file's text is the body of an async function; `H` is window.__hands)
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 640, height: 480 } })).newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message.slice(0, 400)));
  await page.goto(`http://localhost:5598/tools/hands.html?dpr=1${process.env.QUERY ? '&' + process.env.QUERY : ''}`);
  await page.waitForFunction(() => window.__hands?.ready, null, { timeout: 60000 });
  const got = await page.evaluate(`(async () => { const H = window.__hands; ${readFileSync(process.argv[2], 'utf8')} })()`);
  console.log(typeof got === 'string' ? got : JSON.stringify(got, null, 1));
} finally {
  await browser.close();
}
