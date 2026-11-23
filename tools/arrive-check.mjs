// What a runner does as it reaches you in the wave game, headless and muted. One is put in at a time, and you do one
// of four things while it comes (stand, back away, step sideways, run away), turning to keep it in view as fast as a
// person can (3 rad/s). From when it is within 5 m, for six seconds, every twentieth of a second:
//   how far off it is, how fast it is going, how far round from the middle of your view it is (0 ahead, 180 behind),
//   and how far you have been moved by anything but your own feet.
// Told for each: the fastest it went within 2.5 m of you, the nearest it came, how long it was out of your view
// (more than 60 degrees round) and behind you (more than 100), and how far you were carried.
// With `blank`: once it is on you, the real pistol is fired at it every third of a second, pointed at its middle, and
// how many of those rounds met it is told.
//   node tools/arrive-check.mjs [way, e.g. "sprint"] [shoot | blank]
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
const ways = process.argv[2] ? [process.argv[2]] : ['sprint', 'zombie run'];
const shoot = process.argv.includes('shoot');
const blank = process.argv.includes('blank');
for (const way of ways) {
  for (const what of ['stand', 'back away', 'step sideways', 'run away']) {
    const r = await page.evaluate(({ way, what, shoot, blank }) => {
      const { vm, rig, game, tick, world, THREE, camera } = window.__sw;
      window.__sw.again();
      game.pause = 1e6;
      rig.keys.clear();
      for (let i = 0; i < 10; i++) tick(1 / 60);
      let z = null;
      for (let n = 0; n < 50 && !z; n++) z = vm.zombies.spawn(way);
      if (!z) return { failed: 'nowhere to put it' };
      const rows = [];
      let t = 0, since = -1, carried = 0, fastest = 0, nearest = 9, out = 0, behind = 0, blows0 = vm.zombies.struck, states = new Set(), fired = 0, rounds = 0, met = 0;
      for (let f = 0; f < 60 * 40 && (since < 0 || t - since < 6); f++) {
        game.hurt = 0;
        const dx = z.group.position.x - rig.pos.x, dz = z.group.position.z - rig.pos.z;
        const far = Math.hypot(dx, dz);
        // (turn to keep it in view, no faster than a person does)
        const want = Math.atan2(-dx, -dz);
        let turn = Math.atan2(Math.sin(want - rig.yaw), Math.cos(want - rig.yaw));
        const round = Math.abs(turn) * 180 / Math.PI;
        if (far < 12) rig.yaw += Math.max(-3 / 60, Math.min(3 / 60, turn));
        if (since < 0 && far < 5) {
          since = t;
          if (what === 'back away') rig.keys.add('KeyS');
          if (what === 'step sideways') rig.keys.add('KeyD');
          if (what === 'run away') { rig.keys.add('KeyS'); rig.keys.add('ShiftLeft'); }
        }
        const before = rig.pos.clone(), vel = rig.vel.clone();
        if (shoot && since >= 0 && f % 20 === 0 && z.state !== 'dead' && fired < 2) {
          const p = z.hips.getWorldPosition(new THREE.Vector3());
          const from = camera.position.clone();
          const dir = p.sub(from).normalize();
          vm.shots.fire(from.clone().addScaledVector(dir, 0.4), dir, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
          fired++;
        }
        if (blank && z.state === 'attack') {
          // (pointed at its middle, as someone would, and the trigger pulled)
          const p = z.hips.getWorldPosition(new THREE.Vector3());
          rig.pitch = Math.atan2(p.y - camera.position.y, Math.max(0.3, Math.hypot(p.x - camera.position.x, p.z - camera.position.z))) / 0.72;
          if (f % 20 === 0) {
            vm.refill();
            const hp = z.hp;
            z.hp = 99;
            if (vm.fire()) { rounds++; if (vm.shots.lastBody) met++; }
            z.hp = hp;
            if (z.state !== 'attack') z.state = 'attack';
          }
        }
        tick(1 / 60);
        t += 1 / 60;
        if (since >= 0) {
          // (what moved you that was not your own feet: where you are, less where your own speed would have put you)
          const own = Math.hypot(rig.vel.x, rig.vel.z) / 60;
          const moved = Math.hypot(rig.pos.x - before.x, rig.pos.z - before.z);
          carried += Math.max(0, moved - own - 0.002);
          states.add(`${z.state}/${z.now}`);
          if (far < 2.5) fastest = Math.max(fastest, z.speed);
          nearest = Math.min(nearest, far);
          if (z.state !== 'dead') { if (round > 60) out += 1 / 60; if (round > 100) behind += 1 / 60; }
          if (f % 6 === 0) rows.push(`${(t - since).toFixed(1)}s ${far.toFixed(1)}m ${z.speed.toFixed(1)}m/s ${round.toFixed(0)}deg ${z.state}`);
        }
      }
      rig.keys.clear();
      return { rows, fastest, nearest, out, behind, carried, blows: vm.zombies.struck - blows0, states: [...states], rounds, met };
    }, { way, what, shoot, blank });
    if (r.failed) { console.log(`${way}, you ${what}: ${r.failed}`); continue; }
    console.log(`\n${way}, you ${what}${shoot ? ', two rounds into it' : ''}: fastest within 2.5 m ${r.fastest.toFixed(1)} m/s; nearest ${r.nearest.toFixed(2)} m; out of view ${r.out.toFixed(1)} s, behind you ${r.behind.toFixed(1)} s; you were carried ${r.carried.toFixed(2)} m; ${r.blows} blows in six seconds${blank ? `; ${r.met} of ${r.rounds} rounds from the pistol met it` : ''}`);
    console.log(`  ${r.states.join(', ')}`);
    console.log(`  ${r.rows.filter((_, i) => i % 2 === 0).slice(0, 22).join(' | ')}`);
  }
}
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : '\nno page errors');
await browser.close();
server.close();
