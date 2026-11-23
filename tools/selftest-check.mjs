// The page as Patch's test opens it (?patch-test=1, on its own clock, in a window that cannot take the mouse): that it
// plays a little of itself and says what it saw (src/selftest.js), with when each was said, the longest stretch the
// page answered nothing in, and a still from the run.   node tools/selftest-check.mjs     (DIST=dist-try for a trial)
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..'), root = join(here, process.env.DIST ?? 'dist'), out = join(here, 'shots', 'quality');
mkdirSync(out, { recursive: true });
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.ogg': 'audio/ogg' }[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const WANT = ['run-begins', 'creature-comes', 'shot-fired', 'creature-down'];
let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const t0 = Date.now(), said = [], errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  page.on('console', (m) => { const text = m.text(); if (/^(pass|fail) /.test(text)) { said.push(text); console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s  ${text}`); } else if (m.type() === 'error') errors.push(text.slice(0, 300)); });
  await page.addInitScript(() => { window.__gap = 0; let last = performance.now(); setInterval(() => { const now = performance.now(); window.__gap = Math.max(window.__gap, now - last); last = now; }, 20); });
  await page.goto(`http://127.0.0.1:${server.address().port}/?patch-test=1`);
  for (let i = 0; i < 400 && !(WANT.every((w) => said.some((s) => s.startsWith(`pass ${w}`))) || said.some((s) => s.startsWith('fail '))); i++) await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'selftest.png') });
  const end = await page.evaluate(() => ({ gap: Math.round(window.__gap), wave: window.__sw?.game?.wave, kills: window.__sw?.game?.kills, state: window.__sw?.menu?.state }));
  for (const w of WANT) if (!said.some((s) => s.startsWith(`pass ${w}`))) { console.log(`FAIL ${w} was never passed`); bad++; }
  console.log(`at the end: wave ${end.wave}, ${end.kills} down, menu '${end.state}'; the longest the page answered nothing: ${end.gap} ms`);
  if (errors.length) { console.log(`errors: ${[...new Set(errors)].join(' | ')}`); bad++; }
  console.log(bad ? `${bad} failed` : 'all pass');
} finally { await browser.close(); server.close(); }
process.exitCode = bad ? 1 : 0;
