// The page running on its own clock, as a player has it (headless, muted): that it comes up, that the camera's meter,
// which is read late there and not at once (lens.js), holds the exposure where the meter read at once holds it, and
// what the watch over the picture's level does in the first ten seconds (quality.js).
//   node tools/live-check.mjs [query]     (DIST=dist-try for a trial build)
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
let bad = 0;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`); if (!ok) bad++; };
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  await page.goto(`http://127.0.0.1:${server.address().port}/${process.argv[2] ? `?${process.argv[2]}` : ''}`);
  await page.waitForFunction(() => window.__sw?.ready && window.__sw.menu && window.__sw.menu.state !== 'wait', null, { timeout: 180000 }).catch(() => {});
  const state = () => page.evaluate(() => { const { lens, quality, menu, renderer } = window.__sw; return { exposure: lens.exposure, later: lens.later, level: quality.level, watched: quality.watched, menu: menu?.state, w: renderer.domElement.width }; });
  // (the title: wake it, and let it run)
  await page.keyboard.press('Enter');
  const counted = await page.evaluate(() => new Promise((done) => { let n = 0; const t0 = performance.now(); const go = () => { n++; if (performance.now() - t0 < 10000) requestAnimationFrame(go); else done(n / 10); }; requestAnimationFrame(go); }));
  const live = await state();
  await page.screenshot({ path: join(out, 'live-title.png') });
  console.log(`after ten seconds: ${counted.toFixed(0)} frames a second, level ${live.level}, the watch ${live.watched ? 'on' : 'off'}, menu '${live.menu}', the canvas ${live.w} wide, exposure ${live.exposure.toFixed(2)}`);
  check('the meter is read late here', live.later === true);
  // (the same picture with the meter read at once: a few frames, and where the exposure goes)
  const at = await page.evaluate(async () => { const { lens } = window.__sw; lens.later = false; await new Promise((r) => setTimeout(r, 3000)); const e = lens.exposure; lens.later = true; return e; });
  check('read late, the exposure sits where it sits read at once', Math.abs(Math.log2(at / live.exposure)) < 0.25, `${live.exposure.toFixed(2)} late, ${at.toFixed(2)} at once`);
  check('nothing went wrong', errors.length === 0, [...new Set(errors)].join(' | '));
  console.log(bad ? `${bad} failed` : 'all pass');
} finally { await browser.close(); server.close(); }
process.exitCode = bad ? 1 : 0;
