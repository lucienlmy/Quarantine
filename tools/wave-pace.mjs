// How the waves go by, measured headless and muted: someone stands where the game begins and shoots the nearest one
// in sight four times a second (one round in five at the head), and cannot be hurt. For each wave: how long it took,
// how many came, the most there were alive at once, rounds fired, and the points held when it ended (nothing is
// bought). It says what a wave is worth and how crowded it is, not whether it can be lived through.
//   node tools/wave-pace.mjs [waves, 6]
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
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&game&night&drops=0`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
const WAVES = Number(process.argv[2] ?? 6);
const told = await page.evaluate((WAVES) => {
  const { rig, vm, tick, game, world, camera, THREE } = window.__sw;
  const zs = vm.zombies, ray = new THREE.Raycaster(), out = [];
  window.__sw.again();
  const home = rig.pos.clone();
  let wave = 0, began = 0, t = 0, most = 0, rounds = 0, killedAt = 0, shots = 0;
  const alive = () => zs.all.filter((z) => z.state !== 'gone' && z.state !== 'dead').length;
  for (let f = 0; f < 60 * 900 && game.wave <= WAVES; f++) {
    game.hurt = 0;
    rig.pos.copy(home);
    vm.reserve = 45; // (never short of rounds: what is measured is the waves)
    vm.ammo = vm.mag;
    tick(1 / 60);
    t += 1 / 60;
    if (game.wave !== wave) {
      if (wave) out.push(`wave ${wave}: ${(t - began).toFixed(0)} s, ${game.killed - killedAt} put down, ${most} at once at most, ${rounds} rounds, ${game.points} points held at its end`);
      wave = game.wave; began = t; most = 0; rounds = 0; killedAt = game.killed;
    }
    most = Math.max(most, alive());
    if (f % 15) continue;
    const from = camera.position.clone();
    let best = null;
    for (const z of zs.all) {
      if (z.state === 'gone' || z.state === 'dead') continue;
      const p = z.hips.getWorldPosition(new THREE.Vector3()), off = p.distanceTo(from);
      if (off > 9) continue;
      ray.set(from, p.clone().sub(from).normalize());
      ray.far = off;
      if (ray.intersectObjects(world.solid, false).length) continue;
      if (!best || off < best.off) best = { p, off };
    }
    if (!best) continue;
    best.p.y += shots++ % 5 === 4 ? 0.55 : 0.2;
    const dir = best.p.sub(from).normalize();
    vm.shots.fire(from.clone().addScaledVector(dir, 0.4), dir, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
    game.scored(vm.shots.lastBody);
    rounds++;
  }
  out.push(`in all: ${(t / 60).toFixed(1)} minutes to the end of wave ${WAVES}, ${game.killed} put down, ${game.points} points`);
  return out;
}, WAVES);
console.log(told.join(String.fromCharCode(10)));
console.log(errors.length ? [...new Set(errors)].join(String.fromCharCode(10)) : 'no page errors');
await browser.close();
server.close();
