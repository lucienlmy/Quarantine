// A crawler on its way to you, headless and muted: how it turns, and how near the walls its length comes.
// One is put in at a time and you stand in one of three places it has to turn corners to reach (inside each side room,
// and at the start of the corridor); once it is within 2.5 m you walk round it sideways for five seconds, then stand.
// Every frame until it has been on you for three seconds:
//   how fast it is turning; whether that flips from one way to the other from one frame to the next (jitter); whether
//   it turns without going anywhere (a pivot); and how much room there is at its hips, at its head (0.8 m ahead of
//   them), at its feet (0.7 m behind) and at each elbow (0.45 m to either side).
//   node tools/crawl-check.mjs [way, e.g. "low crawl"]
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
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?game&step&dpr=0.5&shutter=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
const ways = process.argv[2] ? [process.argv[2]] : ['low crawl', 'zombie crawl'];
const places = [['in room A', 5.6, 3.0], ['in room B', 9.6, 3.2], ['at the start of the corridor', 1.2, 0.0]];
for (const way of ways) {
  for (const [where, x, zz] of places) {
    for (let again = 0; again < (process.argv.includes('once') ? 1 : 2); again++) {
      const r = await page.evaluate(({ way, x, zz }) => {
        const { vm, rig, game, tick } = window.__sw;
        const nav = vm.zombies.nav;
        window.__sw.again();
        game.pause = 1e6;
        rig.keys.clear();
        rig.pos.set(x, 0, zz);
        for (let i = 0; i < 5; i++) tick(1 / 60);
        let z = null;
        for (let n = 0; n < 50 && !z; n++) z = vm.zombies.spawn(way);
        if (!z) return { failed: 'nowhere to put it' };
        const from = [z.group.position.x, z.group.position.z];
        const m = { t: 0, turned: 0, fastest: 0, quick: 0, flips: 0, pivot: 0, back: 0, onYou: 0, hips: 9, head: 9, feet: 9, elbow: 9, headLow: 0, elbowLow: 0, went: 0, nearHead: 0, nearElbow: 0, door: 0, round: 0 };
        let yaw = z.group.rotation.y, rate0 = 0, px = from[0], pz = from[1], dx0 = 0, dz0 = 0;
        for (let f = 0; f < 60 * 90 && m.onYou < 3; f++) {
          game.hurt = 0;
          const far = Math.hypot(z.group.position.x - rig.pos.x, z.group.position.z - rig.pos.z);
          rig.yaw = Math.atan2(-(z.group.position.x - rig.pos.x), -(z.group.position.z - rig.pos.z));
          // (round it, sideways, for five seconds; then you stand)
          if (far < 2.5 && m.round < 5) { rig.keys.add('KeyD'); m.round += 1 / 60; } else rig.keys.delete('KeyD');
          tick(1 / 60);
          m.t += 1 / 60;
          const p = z.group.position, a = z.group.rotation.y;
          const rate = Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)) * 60;
          const dx = p.x - px, dz = p.z - pz, step = Math.hypot(dx, dz);
          m.turned += Math.abs(rate) / 60;
          m.fastest = Math.max(m.fastest, Math.abs(rate));
          if (Math.abs(rate) > 2) m.quick += 1 / 60;
          if (rate * rate0 < 0 && Math.abs(rate) > 0.4 && Math.abs(rate0) > 0.4) m.flips++;
          if (Math.abs(rate) > 0.6 && step * 60 < 0.12) m.pivot += 1 / 60;
          if (dx * dx0 + dz * dz0 < 0 && step > 0.001) m.back++;
          m.went += step;
          const fx = Math.sin(a), fz = Math.cos(a);
          const head = nav.room(p.x + fx * 0.8, p.z + fz * 0.8), feet = nav.room(p.x - fx * 0.7, p.z - fz * 0.7);
          const elbow = Math.min(nav.room(p.x + fz * 0.45, p.z - fx * 0.45), nav.room(p.x - fz * 0.45, p.z + fx * 0.45));
          m.hips = Math.min(m.hips, nav.room(p.x, p.z)); m.head = Math.min(m.head, head); m.feet = Math.min(m.feet, feet); m.elbow = Math.min(m.elbow, elbow);
          // (on its way to you, and once it is near you, told apart: near you it is wherever you have gone and stood.
          // And a doorway is narrower than its elbows are wide: the time it has a wall close on both sides is told.)
          const both = nav.room(p.x + fz * 0.45, p.z - fx * 0.45) < 0.1 && nav.room(p.x - fz * 0.45, p.z + fx * 0.45) < 0.1;
          if (far >= 2.5) {
            if (head < 0.1) m.headLow += 1 / 60;
            if (elbow < 0.1 && !both) m.elbowLow += 1 / 60;
            if (both) m.door += 1 / 60;
          } else {
            if (head < 0.1) m.nearHead += 1 / 60;
            if (elbow < 0.1) m.nearElbow += 1 / 60;
          }
          if (z.state === 'attack') m.onYou += 1 / 60;
          yaw = a; rate0 = rate; px = p.x; pz = p.z; dx0 = dx; dz0 = dz;
        }
        rig.keys.clear();
        return { from, m, state: z.state };
      }, { way, x, zz });
      if (r.failed) { console.log(`${way}, you ${where}: ${r.failed}`); continue; }
      const m = r.m;
      console.log(`${way}, you ${where}, it from (${r.from.map((v) => v.toFixed(1)).join(', ')}): ${m.t.toFixed(0)} s, went ${m.went.toFixed(1)} m, turned ${(m.turned * 57.3).toFixed(0)} deg in all${r.state !== 'attack' ? ' (NEVER REACHED YOU)' : ''}`);
      console.log(`   turning: fastest ${(m.fastest * 57.3).toFixed(0)} deg/s; ${m.quick.toFixed(1)} s faster than 115 deg/s; flipped from one way to the other ${m.flips} times; ${m.pivot.toFixed(1)} s turning without going anywhere; went backward ${m.back} times`);
      console.log(`   least room: hips ${(m.hips * 100).toFixed(0)} cm, feet ${(m.feet * 100).toFixed(0)} cm. On its way: head under 10 cm for ${m.headLow.toFixed(1)} s, an elbow for ${m.elbowLow.toFixed(1)} s, and ${m.door.toFixed(1)} s in a doorway narrower than its elbows. Near you: head ${m.nearHead.toFixed(1)} s, an elbow ${m.nearElbow.toFixed(1)} s`);
    }
  }
}
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
await browser.close();
server.close();
