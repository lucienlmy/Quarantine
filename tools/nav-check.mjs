// The creatures' floor map (src/nav.js) and whether they keep to it: draws the map, then sends a figure from place to
// place across the building with you standing somewhere else each time, and for every run prints whether it reached
// you, how long it took and the nearest it ever came to a wall or a thing. Its tracks are drawn on the map.
//   node tools/nav-check.mjs [out folder] [query, e.g. "cast=pale"]
// Writes map.png (black: something stands there; grey: too close to it for a body; white: open floor; blue: floor
// that cannot be reached) and tracks.png.
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/nav');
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
const run = (fn, arg) => page.evaluate(fn, arg);
const save = (name, url) => writeFileSync(join(out, name), Buffer.from(url.split(',')[1], 'base64'));
const info = await run(() => window.__sw.vm.zombies.nav.info);
console.log(`the map: ${info.W} x ${info.H} squares of 10 cm, from ${info.meshes} things (${info.triangles} triangles between shin and head height); ${info.open} m2 of open floor`);
save('map.png', await run(() => window.__sw.vm.zombies.nav.picture([], 5)));

// [what, where the figure starts (x, z), where you stand (x, z)]
const RUNS = [
  ['from the foot of the stairs to you near the start', [15.0, -2.3], [2.7, -0.1]],
  ['from the foot of the stairs to you just inside room A', [15.0, -2.3], [4.1, 2.3]],
  ['from room B to you at the start', [9.2, 3.2], [1.5, 0.0]],
  ['from the start to you at the foot of the stairs', [1.5, 0.0], [15.2, -2.0]],
  ['from room A to you in room B', [4.1, 2.3], [9.4, 3.4]],
  ['from the stairwell doorway to you by the corridor windows', [15.2, 0.4], [6.5, -0.8]],
  ['from room B to you in the stairwell by the chair', [8.0, 3.8], [15.0, 1.2]],
  ['from the start to you standing in the middle of the chair and mattress', [1.5, 0.0], [16.4, 1.3]],
];
const colours = ['#e02020', '#1f6fe0', '#1a9b3c', '#d98a00', '#9b30c9', '#00a3a3', '#d0307a'];
const marks = [];
let bad = 0;
for (const [n, [what, from, you]] of RUNS.entries()) {
  const r = await run(({ from, you }) => {
    const { vm, rig } = window.__sw;
    const nav = vm.zombies.nav;
    vm.zombies.reset();
    const z = vm.zombies.all[0];
    const at = nav.nearest(from[0], from[1]);
    z.group.position.set(at[0], 0, at[1]);
    rig.pos.set(you[0], 0, you[1]);
    vm.zombies.heard();
    const track = [[z.group.position.x, z.group.position.z]];
    let least = 9, top = 0, t = 0, stuck = 0, last = track[0];
    for (; t < 45 && z.state !== 'attack'; t += 1 / 60) { // (long enough for one that comes slowly first)
      window.__sw.tick(1 / 60);
      const p = z.group.position;
      least = Math.min(least, nav.room(p.x, p.z));
      top = Math.max(top, z.speed);
      if (z.state === 'chase' && Math.hypot(p.x - last[0], p.z - last[1]) < 0.002) stuck++;
      last = [p.x, p.z];
      if (Math.round(t * 60) % 3 === 0) track.push(last);
    }
    return { track, least, top, t, stuck, state: z.state, gap: Math.hypot(z.group.position.x - rig.pos.x, z.group.position.z - rig.pos.z), allowed: nav.least };
  }, { from, you });
  const reached = r.state === 'attack';
  const kept = r.least >= r.allowed - 1e-6;
  if ((!reached && !/standing in the middle/.test(what)) || !kept) bad++; // (the last run is one it must NOT finish: you are inside furniture)
  console.log(`${reached ? 'reached you' : `DID NOT reach you (${r.state}, ${r.gap.toFixed(1)} m short)`} in ${r.t.toFixed(1)} s ${what}: nearest it came to anything ${(r.least * 100).toFixed(0)} cm${kept ? '' : ' (CLOSER THAN ALLOWED)'}, top speed ${r.top.toFixed(1)} m/s, held up for ${(r.stuck / 60).toFixed(2)} s`);
  marks.push({ points: r.track, colour: colours[n % colours.length], width: 3 });
}
save('tracks.png', await run((marks) => window.__sw.vm.zombies.nav.picture(marks, 5), marks));
console.log(bad ? `\n${bad} run(s) went wrong` : '\nevery run reached you and kept to open floor');
console.log(problems.length ? `page errors: ${problems.join('; ')}` : 'no page errors');
await browser.close();
server.close();
