// Do the walkers' hands go through walls? Headless and muted: every door open, you stood in seven places in turn, three
// walkers put in at each and left to come for fourteen seconds. Every frame, for each hand of each one that is coming
// or striking: whether a wall stands between its chest and that hand, and how far past the wall the hand is.
//   node tools/reach-check.mjs [query, e.g. tuck=0 for their arms as recorded, or x for none] [way of coming: walk, lumber ...]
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
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&game&${process.argv[2] ?? ''}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
const told = await page.evaluate((WAY) => {
  const { rig, vm, tick, game, doors, world, THREE } = window.__sw;
  const zs = vm.zombies;
  doors.reset(true);
  const ray = new THREE.Raycaster();
  const chest = new THREE.Vector3(), hand = new THREE.Vector3(), dir = new THREE.Vector3();
  const out = [];
  let allFrames = 0, allThrough = 0;
  for (const [x, z, name] of [[7, 0, 'the corridor'], [4.3, 2.0, 'room A'], [9.5, 3.2, 'room B'], [15.0, -2.3, 'the hall'], [10, 6.4, 'the back corridor'], [6.3, 8.6, 'the ward'], [8.5, -3.0, 'the yard']]) {
    window.__sw.again();
    doors.reset(true);
    game.pause = 1e9;
    rig.pos.set(x, 0, z);
    let put = 0, frames = 0, through = 0, deepest = 0, striking = 0, down = 0, up = 0, coming = 0, out3 = 0;
    for (let f = 0; f < 14 * 60; f++) {
      if (f % 40 === 0 && put < 3 && zs.spawn(WAY)) put++;
      game.hurt = 0;
      rig.pos.set(x, 0, z);
      tick(1 / 60);
      for (const one of zs.all) {
        if (one.style?.name !== WAY || (one.state !== 'chase' && one.state !== 'attack')) continue;
        if (one.state === 'chase') { coming++; if ((one.tuck ?? 0) < 0.3) out3++; }
        chest.copy(one.group.position);
        chest.y += 1.25;
        for (const n of ['mixamorigLeftHand', 'mixamorigRightHand']) {
          one.group.getObjectByName(n).getWorldPosition(hand);
          dir.copy(hand).sub(chest);
          const far = dir.length();
          ray.set(chest, dir.normalize());
          ray.far = far;
          const hit = ray.intersectObjects(world.solid, false)[0];
          frames++;
          if (hit) {
            through++;
            deepest = Math.max(deepest, far - hit.distance);
            if (one.state === 'attack') striking++;
            else if ((one.tuck ?? 0) > 0.7) down++;
            else if ((one.tuck ?? 0) < 0.3) up++;
          }
        }
      }
    }
    allFrames += frames;
    allThrough += through;
    out.push(`${name}: ${put} put in; a hand through a wall ${frames ? ((100 * through) / frames).toFixed(1) : '-'}% of the time (${through} of ${frames}), ${striking} of those while striking, ${down} with its arms down, ${up} with them out; arms out ${coming ? Math.round((100 * out3) / coming) : '-'}% of the time it is coming; deepest ${(deepest * 100).toFixed(0)} cm`);
  }
  out.push(`in all: ${((100 * allThrough) / Math.max(1, allFrames)).toFixed(1)}% (${allThrough} of ${allFrames})`);
  return out;
}, process.argv[3] ?? 'walk');
console.log(told.join(String.fromCharCode(10)));
console.log(errors.length ? [...new Set(errors)].join(String.fromCharCode(10)) : 'no page errors');
await browser.close();
server.close();
