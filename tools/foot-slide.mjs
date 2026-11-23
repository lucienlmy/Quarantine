// Do its feet hold the floor? Follows one figure from the moment it sets off and, sixty times a second, takes the foot
// that is lower as the one that is down and measures how fast that foot is moving over the floor. A foot that is down
// should not be moving at all. Prints the worst and the total slide for the turn, the start and the run at speed.
//   node tools/foot-slide.mjs [which figure, 0 or 1] [query]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', process.env.DIST ?? 'dist');
const who = Number(process.argv[2] ?? 0);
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
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&zombies&${process.argv[3] ?? ''}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
const rows = await page.evaluate((who) => {
  const { vm, tick, THREE, rig } = window.__sw;
  if (who === 1) rig.pos.set(1.3, 0, -0.3);
  const z = vm.zombies.all[who];
  const feet = ['mixamorigLeftToeBase', 'mixamorigRightToeBase'].map((n) => z.model.getObjectByName(n));
  vm.zombies.heard();
  for (let i = 0; i < 600 && z.state !== 'turn' && z.state !== 'chase'; i++) tick(1 / 60);
  const rows = [];
  let before = null;
  for (let i = 0; i < 110 && z.state !== 'attack'; i++) {
    tick(1 / 60);
    z.group.updateMatrixWorld(true);
    const now = feet.map((f) => f.getWorldPosition(new THREE.Vector3()));
    if (before) {
      const low = now[0].y < now[1].y ? 0 : 1;
      const down = now[low].y < 0.045 && before[low].y < 0.045; // (within a few centimetres of the floor, this frame and the last)
      const slide = down ? Math.hypot(now[low].x - before[low].x, now[low].z - before[low].z) * 60 : 0;
      rows.push({ t: i / 60, state: z.state, speed: z.speed, spin: z.spin, low, height: Math.min(now[0].y, now[1].y), other: Math.max(now[0].y, now[1].y), slide, down });
    }
    before = now;
  }
  return rows;
}, who);
const part = (name, pick) => {
  const r = rows.filter(pick);
  if (!r.length) return console.log(`${name}: no frames`);
  const total = r.reduce((s, x) => s + x.slide / 60, 0);
  const air = r.filter((x) => !x.down).length / r.length;
  const worst = Math.max(...r.map((x) => x.slide));
  const body = r.reduce((s, x) => s + x.speed / 60, 0);
  console.log(`${name}: ${r.length} frames (${(r.length / 60).toFixed(2)} s); the foot that is down slid ${total.toFixed(2)} m in all (the body went ${body.toFixed(2)} m), at worst ${worst.toFixed(2)} m/s; no foot down for ${Math.round(air * 100)}% of it`);
};
part('the turn', (x) => x.state === 'turn' && x.speed < 0.05);
part('pushing off under the turn', (x) => x.state === 'turn' && x.speed >= 0.05);
part('the start (below 3 m/s)', (x) => x.state === 'chase' && x.speed < 3);
part('gathering (3 to 6 m/s)', (x) => x.state === 'chase' && x.speed >= 3 && x.speed < 6);
part('at speed', (x) => x.state === 'chase' && x.speed >= 6);
console.log(rows.filter((_, i) => i % 4 === 0).slice(0, 22).map((x) => `${x.t.toFixed(2)} ${x.state} v ${x.speed.toFixed(1)} foot ${x.low ? 'R' : 'L'} down at ${x.height.toFixed(2)} (other ${x.other.toFixed(2)}) ${x.down ? `sliding ${x.slide.toFixed(2)} m/s` : 'neither foot down'}`).join('\n'));
await browser.close();
server.close();
