// You and the furniture: walks you (keys held, as a player would) straight at the things that stand in the place and
// along the usual ways through it, and says where your feet end up and how near they ever came to a thing.
//   node tools/things-check.mjs [out folder] [query]
// Writes things.png: the map of what holds you off (black: a thing; grey: nearer than you may come), with your walks on it.
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/things');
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
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&${process.argv[3] ?? ''}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
const run = (fn, arg) => page.evaluate(fn, arg);
// [what, where you start (x, z), where you walk toward, seconds, running?, must you get there?]
const WALKS = [
  ['straight at the chair and mattress from the stairwell doorway', [14.8, 0.2], [16.4, 1.3], 4, false, false],
  ['at the chair and mattress from the corner, at a slant', [14.8, 2.6], [17.0, 0.6], 4, true, false],
  ['into the boards pile in room A from its door', [3.7, 1.9], [3.6, 3.6], 4, false, false],
  ['at the radiator under the first corridor window', [3.1, 0.0], [3.1, -1.2], 3, false, false],
  ['down the middle of the corridor, start to far doorway', [1.3, -0.1], [14.6, 0.0], 12, false, true],
  ['down the corridor at a run', [1.3, -0.1], [14.6, 0.0], 6, true, true],
  ['from the corridor into room B', [9.1, 0.0], [9.1, 2.6], 4, false, true],
  ['from the corridor into room A', [3.7, 0.0], [3.8, 2.0], 5, false, true],
  ['up the first stairs from their foot', [15.2, -2.4], [18.6, -2.4], 6, false, true],
  ['from the far doorway to the foot of the stairs', [14.6, 0.0], [15.3, -2.3], 4, false, true],
];
const marks = [];
let bad = 0;
for (const [what, from, to, seconds, hurry, must] of WALKS) {
  const r = await run(({ from, to, seconds, hurry }) => {
    const { rig, world } = window.__sw;
    const things = world.things;
    rig.pos.set(from[0], 0, from[1]);
    rig.vel.set(0, 0, 0);
    rig.keys.clear();
    rig.keys.add('KeyW');
    if (hurry) rig.keys.add('ShiftLeft');
    const track = [[rig.pos.x, rig.pos.z]];
    let least = 9;
    for (let t = 0; t < seconds * 60; t++) {
      // (kept facing where you are going, as someone walking there would)
      rig.yaw = Math.atan2(-(to[0] - rig.pos.x), -(to[1] - rig.pos.z));
      window.__sw.tick(1 / 60);
      if (rig.pos.y < 0.35) least = Math.min(least, things.room(rig.pos.x, rig.pos.z));
      if (t % 3 === 0) track.push([rig.pos.x, rig.pos.z]);
      if (Math.hypot(to[0] - rig.pos.x, to[1] - rig.pos.z) < 0.25) break;
    }
    rig.keys.clear();
    return { track, least, at: [rig.pos.x, rig.pos.z], short: Math.hypot(to[0] - rig.pos.x, to[1] - rig.pos.z), inThing: things.room(to[0], to[1]) };
  }, { from, to, seconds, hurry });
  const arrived = r.short < 0.3;
  const fine = must ? arrived : r.least >= 0.2;
  if (!fine) bad++;
  console.log(`${fine ? 'ok ' : 'BAD'} ${what}: ${arrived ? 'got there' : `stopped ${r.short.toFixed(2)} m short, at (${r.at[0].toFixed(2)}, ${r.at[1].toFixed(2)})`}; nearest your feet came to a thing ${(r.least * 100).toFixed(0)} cm${must ? '' : ` (where you were heading is ${(r.inThing * 100).toFixed(0)} cm from one)`}`);
  marks.push({ points: r.track, colour: must ? '#1a9b3c' : '#e02020', width: 3 });
}
writeFileSync(join(out, 'things.png'), Buffer.from((await run((marks) => window.__sw.world.things.picture(marks, 5), marks)).split(',')[1], 'base64'));
console.log(bad ? `\n${bad} walk(s) went wrong` : '\nevery thing held you off, and every usual way is open');
console.log(problems.length ? `page errors: ${problems.join('; ')}` : 'no page errors');
await browser.close();
server.close();
