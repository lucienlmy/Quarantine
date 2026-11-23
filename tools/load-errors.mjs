// Opens the page as served on port 5512 and says what went wrong while it loaded, if anything (headless, muted).
//   node tools/load-errors.mjs [query]
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const said = [];
page.on('pageerror', (e) => said.push(`error: ${e.message}\n${(e.stack ?? '').split('\n').slice(0, 4).join('\n')}`));
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && said.push(`${m.type()}: ${m.text().slice(0, 900)}`));
await page.goto(`http://localhost:5512/?${process.argv[2] ?? 'game'}&step&dpr=0.5`);
const ready = await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 30000 }).then(() => true, () => false);
console.log(ready ? 'the page came up' : 'THE PAGE DID NOT COME UP');
console.log(said.length ? [...new Set(said)].join('\n') : 'nothing was said');
await browser.close();
