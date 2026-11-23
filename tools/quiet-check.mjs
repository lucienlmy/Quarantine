// The page makes no sound until it is pressed: the state of its sound before a click and after one (muted, headless,
// against the page as served on port 5512).
//   node tools/quiet-check.mjs [query]
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(`http://localhost:5512/?${process.argv[2] ?? 'game'}&dpr=0.5`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
const state = () => page.evaluate(() => ({ context: window.__sw.audio.ctx.state, running: window.__sw.audio.running, level: +window.__sw.audio.level().rms.toFixed(4) }));
await page.waitForTimeout(3000);
console.log('opened, not pressed (a browser that lets sound start at once):', JSON.stringify(await state()));
await page.mouse.click(480, 270);
await page.waitForTimeout(3000);
console.log('after a click:', JSON.stringify(await state()));
await browser.close();
