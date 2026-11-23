// The picture's levels (src/quality.js), tried: each level comes up without an error and a still of the same moment is
// kept for each (shots/quality/); the watch steps down when frames come slowly, steps back when the step did not help,
// keeps what it settled on, begins one above that on the next visit, and leaves a level chosen by hand alone.
//   node tools/quality-check.mjs [before]     (before: only the still, of the build in DIST, as 'before.png')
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
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' }[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const at = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
let bad = 0;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`); if (!ok) bad++; };
const open = async (query, context = null) => {
  const page = await (context ?? browser).newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { console.log('PAGE ERROR', e.message.slice(0, 300)); bad++; });
  await page.goto(`${at}?step&${query}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
  return page;
};
// (the same moment each time: part way down the corridor, torch on, looking along it, the same number of frames in)
const still = async (page, name) => {
  await page.evaluate(() => {
    const { vm, rig, game, tick } = window.__sw;
    game.pause = 1e6;
    rig.pos.set(5.0, 0, 0);
    if (vm.torch && !vm.torch.on) vm.torch.toggle();
    for (let i = 0; i < 90; i++) { game.hurt = 0; tick(1 / 60); }
  });
  await page.screenshot({ path: join(out, `${name}.png`) });
};
try {
  if (process.argv[2] === 'before') {
    const page = await open('');
    await still(page, 'before');
    console.log('before.png');
  } else {
    for (const [k, name] of ['high', 'medium', 'low', 'lowest'].entries()) {
      const page = await open(`q=${k}`);
      const got = await page.evaluate(() => ({ level: window.__sw.quality.level, w: window.__sw.renderer.domElement.width }));
      check(`${name} comes up`, got.level === k, `the canvas ${got.w} wide`);
      await still(page, `q${k}-${name}`);
      await page.close();
    }
    // ---- the watch ----
    const context = await browser.newContext();
    let page = await open('watch', context);
    const feed = (page, ms, seconds) => page.evaluate(({ ms, seconds }) => { const q = window.__sw.quality; window.__t ??= 1000; for (let t = 0; t < seconds * 1000; t += ms) q.frame((window.__t += ms), true); return q.level; }, { ms, seconds });
    check('left to itself it begins at the top', (await feed(page, 16, 3)) === 0);
    check('fast frames leave it there', (await feed(page, 14, 8)) === 0);
    check('slow frames step it down', (await feed(page, 30, 6)) === 1);
    check('and faster frames after the step keep it there', (await feed(page, 18, 6)) === 1);
    check('what it settled on is kept', (await page.evaluate(() => JSON.parse(localStorage.getItem('stairwell.settings') || '{}').found)) === 1);
    check('slower still, and it steps down again', (await feed(page, 40, 2.1)) === 2);
    check('a step that did not help is taken back, and the watch stops', (await feed(page, 40, 12)) === 1);
    await page.close();
    page = await open('watch', context);
    check('the next visit begins one above where the last settled', (await page.evaluate(() => window.__sw.quality.level)) === 0);
    await page.evaluate(() => { localStorage.setItem('stairwell.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('stairwell.settings') || '{}'), quality: 2 })); });
    await page.close();
    page = await open('watch', context);
    check('a level chosen by hand is held, however slow the frames', (await page.evaluate(() => window.__sw.quality.level)) === 2 && (await feed(page, 45, 10)) === 2);
    await page.close();
  }
  console.log(bad ? `${bad} failed` : 'all pass');
} finally { await browser.close(); server.close(); }
process.exitCode = bad ? 1 : 0;
