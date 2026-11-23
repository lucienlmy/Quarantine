// One still of the title as it is, for trying where the camera and the pistol lie (?titlecam= and ?titlegun=, see
// src/menu.js) and how somebody down the corridor reads.
//   node tools/title-still.mjs out.png [more of the query] [which time they come, from 0; none if left out]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/title/concept.png');
mkdirSync(dirname(out), { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg' };
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&menu&nowait&dpr=1&shutter=1&game&night&figure=999${process.argv[3] ? '&' + process.argv[3] : ''}`);
await page.waitForFunction(() => window.__sw?.ready && window.__sw.menu, null, { timeout: 180000 });
await page.waitForTimeout(300);
const n = process.argv[4] === undefined ? -1 : Number(process.argv[4]);
await page.evaluate((n) => {
  const { menu, frame, renderer } = window.__sw;
  for (let i = 0; i < 170; i++) frame(1 / 60);
  if (n >= 0) { menu.fig.n = n; menu.fig.wait = 0; for (let i = 0; i < 60; i++) frame(1 / 60); }
  for (let i = 0; i < 120; i++) frame(1 / 60);
  renderer.getContext().finish();
}, n);
await page.waitForTimeout(1900);
await page.screenshot({ path: out });
console.log(out, errors.length ? [...new Set(errors)].join('; ') : 'no page errors');
await browser.close();
server.close();
