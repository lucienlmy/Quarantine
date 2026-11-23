// What a frame costs with you standing in different places while a wave is after you (headless, muted, the page's own
// shutter): in the corridor, in each side room, and in the hall. For each: the time a frame takes (typical and worst),
// and how much of it goes on finding ways over the floor (how many ways were asked for a second, and the milliseconds
// a second they took), which is the one thing that depends on where you are. Any one way that took over 50 ms is told:
// from where to where, and what the floor is like at each end.
//   node tools/room-cost.mjs [rooms]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const root = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), process.env.DIST ?? 'dist');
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
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?game&step&dpr=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
const all = [['in the corridor, at the start', 1.2, 0], ['in the corridor, half way', 7.0, 0], ['in side room A', 5.6, 3.0], ['in side room B', 9.6, 3.2], ['in the hall', 16.5, 0.5]];
const places = process.argv.includes('rooms') ? all.filter((p) => /room A|hall/.test(p[0])) : all;
for (const [where, x, zz] of places) {
  const r = await page.evaluate(({ x, zz }) => {
    const { vm, rig, game, tick, renderer } = window.__sw;
    const nav = vm.zombies.nav;
    if (!nav.__timed) {
      const route = nav.route;
      nav.__timed = { calls: 0, ms: 0, worst: 0 };
      nav.__slow = [];
      nav.route = (...a) => {
        const t0 = performance.now();
        const out = route(...a);
        const d = performance.now() - t0;
        nav.__timed.calls++;
        nav.__timed.ms += d;
        nav.__timed.worst = Math.max(nav.__timed.worst, d);
        if (d > 50 && nav.__slow.length < 6) {
          const f = (v) => v.toFixed(2);
          nav.__slow.push([Math.round(d), f(a[0]), f(a[1]), f(a[2]), f(a[3]), a[4] ? JSON.stringify(a[4]) : 'corners', out.length, nav.isOpen(a[0], a[1]), nav.isOpen(a[2], a[3]), f(nav.room(a[0], a[1])), f(nav.room(a[2], a[3]))].join(' | '));
        }
        return out;
      };
    }
    window.__sw.again();
    game.pause = 1e6;
    rig.pos.set(x, 0, zz);
    for (let i = 0; i < 5; i++) tick(1 / 60);
    let put = 0;
    for (const way of ['sprint', 'zombie run', 'zombie running', 'running crawl', 'low crawl']) {
      for (let n = 0; n < 30; n++) if (vm.zombies.spawn(way)) { put++; break; }
    }
    Object.assign(nav.__timed, { calls: 0, ms: 0, worst: 0 });
    nav.__slow.length = 0;
    const gl = renderer.getContext();
    const frames = [];
    const seconds = 4;
    for (let i = 0; i < 60 * seconds; i++) {
      game.hurt = 0;
      const t0 = performance.now();
      tick(1 / 60);
      gl.finish();
      frames.push(performance.now() - t0);
    }
    frames.sort((a, b) => a - b);
    const states = vm.zombies.all.filter((z) => z.state !== 'gone').map((z) => z.state);
    return { put, typical: frames[frames.length >> 1], worst: frames[frames.length - 1], over: frames.filter((f) => f > 33).length, calls: nav.__timed.calls / seconds, ms: nav.__timed.ms / seconds, longest: nav.__timed.worst, states, slow: nav.__slow.slice() };
  }, { x, zz });
  console.log(`${where} (${r.put} after you: ${r.states.join(', ')}): a frame ${r.typical.toFixed(1)} ms typically, ${r.worst.toFixed(0)} ms at worst, ${r.over} of 240 over 33 ms; ways over the floor: ${r.calls.toFixed(0)} asked for a second, taking ${r.ms.toFixed(0)} ms of each second (the longest one ${r.longest.toFixed(1)} ms)`);
  for (const line of r.slow) console.log(`   slow: ms | from x | z | to x | z | kind | spots back | open from | open to | room from | room to :: ${line}`);
}
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
await browser.close();
server.close();
