// A figure that waits out of sight and comes when you set off (`moved` and `via` in src/zombies.js): is it unseen at
// the start, does it get through the doorway without running into the wall, how long is it in sight and how fast.
//   node tools/run-in-check.mjs [out folder] [query, e.g. "night&cast=pale"]
// Prints where it is every tenth of a second from the moment you move, and saves what the camera sees every 0.2 s.
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/run-in');
mkdirSync(out, { recursive: true });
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
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&zombies&${process.argv[3] ?? 'cast=pale'}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
const run = (fn, arg) => page.evaluate(fn, arg);
const tick = (n) => run((n) => {
  const { vm, rig } = window.__sw;
  for (let i = 0; i < n; i++) window.__sw.tick(1 / 60);
  window.__sw.renderer.getContext().finish();
  const z = vm.zombies.all[0];
  return { state: z.state, x: z.group.position.x, z: z.group.position.z, speed: z.speed, off: Math.hypot(z.group.position.x - rig.pos.x, z.group.position.z - rig.pos.z), you: [rig.pos.x, rig.pos.z], left: z.route?.length ?? 0, room: vm.zombies.nav.room(z.group.position.x, z.group.position.z), hidden: !vm.zombies.nav.straight(z.group.position.x, z.group.position.z, rig.pos.x, rig.pos.z) , all: vm.zombies.all.map((o) => `${o.who} ${o.state} ${o.speed.toFixed(1)} m/s ${Math.hypot(o.group.position.x - rig.pos.x, o.group.position.z - rig.pos.z).toFixed(1)} m off, ${(vm.zombies.nav.room(o.group.position.x, o.group.position.z) * 100).toFixed(0)} cm clear`).join(' | ') };
}, n);
let s = await tick(30);
console.log(`at the start: ${s.hidden ? 'round a corner from you' : 'IN A STRAIGHT LINE FROM YOU'}, ${s.state} at (${s.x.toFixed(2)}, ${s.z.toFixed(2)}), ${s.off.toFixed(1)} m from you at (${s.you[0].toFixed(2)}, ${s.you[1].toFixed(2)})`);
await page.screenshot({ path: join(out, '00-start.png') });
s = await tick(120);
console.log(`two seconds on, you not having moved: ${s.state} at (${s.x.toFixed(2)}, ${s.z.toFixed(2)})`);
// you set off: a step and a half down the corridor
await run(() => { window.__sw.rig.pos.x += 1.4; });
let seenFrom = null, top = 0, stops = 0, before = 0, blow = null, through = null, least = 9;
const whole = process.argv[4] === 'group'; // (go on after the first of them reaches you, to see the rest come)
for (let i = 1; i <= (whole ? 140 : 80) && (whole || blow === null); i++) {
  s = await tick(6);
  const t = i / 10;
  if (s.speed < before * 0.7 && before > 1) stops++;
  before = s.speed; top = Math.max(top, s.speed);
  if (through === null && s.x < 14.2) through = t;
  if (seenFrom === null && !s.hidden) seenFrom = t;
  least = Math.min(least, s.room);
  if (s.state === 'attack' && blow === null) blow = t;
  if (whole && i % 10 === 0) console.log('   ', s.all);
  console.log(`${t.toFixed(1)} s ${s.state.padEnd(6)} at (${s.x.toFixed(2)}, ${s.z.toFixed(2)}) ${s.speed.toFixed(2)} m/s, ${s.off.toFixed(1)} m off${s.hidden ? ', round a corner from you' : ''}`);
  if (i % 2 === 0) await page.screenshot({ path: join(out, `${String(i).padStart(2, '0')}.png`) });
}
console.log(`\nit has a straight run at you from ${seenFrom} s, is through the doorway at ${through} s and on you at ${blow} s: ${blow && through ? (blow - through).toFixed(1) : '?'} s running down the corridor at you; top speed ${top.toFixed(2)} m/s; ran into something ${stops} time(s); nearest it came to anything ${(least * 100).toFixed(0)} cm`);
console.log(problems.length ? `page errors: ${problems.join('; ')}` : 'no page errors');
await browser.close();
server.close();
