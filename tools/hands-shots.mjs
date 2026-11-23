// Stills of tools/hands.html: the others' hands on their pistol from every side, in plain light.
//   node tools/hands-shots.mjs <label> [json of poses]     (needs `npx vite --port 5598` running in this folder)
// Each pose is { name, ...what window.__hands.set takes }; every pose is taken from every view in VIEWS (or its own
// `views`), and laid out as one sheet per pose in shots/hands/<label>-<name>.png. It prints what __hands.measure() says.
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = resolve(fileURLToPath(import.meta.url), '..', '..'), out = resolve(here, 'shots/hands');
mkdirSync(out, { recursive: true });
const label = process.argv[2] ?? 'now';
const poses = process.argv[3] ? JSON.parse(process.argv[3].startsWith('@') ? readFileSync(process.argv[3].slice(1), 'utf8') : process.argv[3]) : [{ name: 'idle', clip: 'idle', t: 0 }];
const VIEWS = ['right', 'left', 'top', 'under', 'front', 'rear'];
const W = 640, H = 520;
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
try {
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  await page.goto(`http://localhost:5598/tools/hands.html?dpr=1${process.env.QUERY ? '&' + process.env.QUERY : ''}`);
  await page.waitForFunction(() => window.__hands?.ready, null, { timeout: 60000 });
  await page.addStyleTag({ content: '#bar { display: none }' });
  const sheet = await (await browser.newContext({ viewport: { width: W * 3, height: H * 2 } })).newPage();
  for (const pose of poses) {
    const { name, views = VIEWS, ...rest } = pose;
    const shots = [];
    for (const view of views) {
      await page.evaluate((s) => window.__hands.set(s), { far: 0.6, ...rest, view });
      shots.push({ view, data: (await page.screenshot({ type: 'png' })).toString('base64') });
    }
    console.log(`${name}:`, JSON.stringify(await page.evaluate(() => window.__hands.measure())));
    const cols = Math.min(3, shots.length), rows = Math.ceil(shots.length / cols);
    await sheet.setViewportSize({ width: W * cols, height: H * rows });
    await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${W}px);background:#000">${shots.map((s) => `<div style="position:relative"><img src="data:image/png;base64,${s.data}" style="display:block"><span style="position:absolute;left:8px;top:6px;font:14px monospace;color:#000;background:#fffc;padding:1px 5px">${name} · ${s.view}</span></div>`).join('')}</body>`);
    await sheet.screenshot({ path: resolve(out, `${label}-${name}.png`) });
  }
  console.log(errors.length ? [...new Set(errors)].join(String.fromCharCode(10)) : 'no page errors');
} finally {
  await browser.close();
}
