// Does a body go through the sides of a doorway as it passes? Headless and muted: every door open; at each doorway one
// creature is stood a few steps to one side of it and you to the other, and it comes through (then the other way
// about). Every frame it is near the doorway: at each height, its outermost points to left and right, and whether a
// wall, a frame or a thing stands between its middle and that point, and by how much the point is past it.
// And how high its highest point is while it is under the doorway's head (2.04 m under the frame).
//   node tools/door-squeeze.mjs [way of coming: lumber, walk, sprint ... or cast:tall for one of the others] [query, e.g. tuck=0]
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
const CAST = (process.argv[2] ?? '').startsWith('cast:') ? process.argv[2].slice(5) : null;
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&${CAST ? 'night&zombies&where=corridor&cast=' + CAST : 'game'}&${process.argv[3] ?? ''}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
// (x, z on the page; z is toward the side rooms, the yard is at -z): the middle of each doorway, a spot on either side
const ONLY = process.env.ONLY; const DOORS = [
  ['room A, from the corridor', [3.7, 1.35], [3.7, 0.2], [3.7, 3.2]],
  ['room B, from the corridor', [9.1, 1.35], [9.1, 0.2], [9.1, 3.2]],
  ['room A, its back door', [3.7, 5.15], [3.7, 3.6], [3.7, 6.6]],
  ['room B, its back door', [10.0, 4.9], [10.0, 3.2], [10.0, 6.6]],
  ['the hole between the rooms', [6.5, 3.1], [4.6, 3.1], [8.4, 3.1]],
  ['the ward, west door', [3.45, 7.65], [3.45, 6.3], [3.45, 9.0]],
  ['the ward, east door', [8.05, 7.65], [8.05, 6.3], [8.05, 9.0]],
  ['the ward to the chamber', [9.65, 9.55], [8.2, 9.55], [11.2, 9.55]],
  ['the hall to the link', [14.9, 3.15], [15.1, 1.6], [14.9, 4.9]],
  ['the hall to the yard', [14.9, -3.2], [15.1, -1.6], [14.9, -5.0]],
  ['the corridor to the yard', [0.95, -1.375], [0.95, 0.3], [0.95, -3.2]],
  ["the corridor's end", [-0.2, 0], [1.6, 0], [-1.6, 0]],
  ['the corridor to the hall', [14.15, 0], [12.6, 0], [15.8, 0]],
];
const told = await page.evaluate(([WAY, DOORS, CAST]) => {
  const { rig, vm, tick, game, doors, world, THREE } = window.__sw;
  const zs = vm.zombies;
  globalThis.WHY = new URLSearchParams(location.search).has('why');
  const ray = new THREE.Raycaster(), v = new THREE.Vector3(), mid = new THREE.Vector3(), dir = new THREE.Vector3();
  const out = [];
  let worst = 0, highest = 0;
  if (CAST) {
    // (one of the cast, alone: walked at until it comes)
    rig.pos.set(3.0, 0, 0.3);
    for (let i = 0; i < 500 && zs.all[0].now !== 'dash'; i++) { rig.pos.x += 0.02; tick(1 / 60); }
  }
  for (const [name, at, a, b] of DOORS) {
    const rows = [];
    for (const [from, to] of [[a, b], [b, a]]) {
      if (!CAST) window.__sw.again();
      doors.reset(true);
      if (game) game.pause = 1e9;
      rig.pos.set(to[0], 0, to[1]);
      let one = CAST ? zs.all[0] : null;
      for (let f = 0; f < 200 && !one; f++) {
        if (zs.spawn(WAY)) one = zs.all.find((o) => o.style?.name === WAY && o.state !== 'gone' && o.state !== 'dead');
        tick(1 / 60);
        rig.pos.set(to[0], 0, to[1]);
      }
      if (!one) { rows.push('none could be put in'); continue; }
      one.group.position.set(from[0], 0, from[1]);
      one.group.rotation.y = Math.atan2(to[0] - from[0], to[1] - from[1]);
      const meshes = [], head = one.group.getObjectByName('mixamorigHead'), hv = new THREE.Vector3(); let topNote = '', headTop = 0;
      one.group.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
      let near = 0, through = 0, deepest = 0, where = 0, arrived = -1, tucked = 0, top = 0, why = '';
      for (let f = 0; f < 14 * 60; f++) {
        if (game) game.hurt = 0;
        rig.pos.set(to[0], 0, to[1]);
        tick(1 / 60);
        const p = one.group.position;
        const under = Math.hypot(p.x - at[0], p.z - at[1]) < 0.3;
        if (one.state === 'dead' || one.state === 'gone') break;
        if (Math.hypot(p.x - to[0], p.z - to[1]) < 1.4) { arrived = f / 60; break; }
        if (Math.hypot(p.x - at[0], p.z - at[1]) > 0.75) continue;
        near++;
        tucked += one.tuck ?? 0;
        const yaw = one.group.rotation.y, rx = Math.cos(yaw), rz = -Math.sin(yaw);
        const bands = Array.from({ length: 8 }, () => [null, null, 0, 0]); // (from 0.3 m up, each 0.2 m: its leftmost point, its rightmost)
        for (const m of meshes) for (let i = 0; i < m.geometry.attributes.position.count; i += 5) {
          m.getVertexPosition(i, v);
          v.applyMatrix4(m.matrixWorld);
          if (under && v.y > headTop && Math.hypot(v.x - head.getWorldPosition(hv).x, v.z - hv.z) < 0.22) headTop = v.y;
          if (under && v.y > top) { top = v.y; topNote = ` (stooped ${(one.duck ?? 0).toFixed(2)}, ${(Math.hypot(v.x - head.getWorldPosition(hv).x, v.z - hv.z)).toFixed(2)} m from its head bone, route ${one.route?.length})`; }
          const k = Math.floor((v.y - 0.3) / 0.2);
          if (k < 0 || k > 7) continue;
          const side = (v.x - p.x) * rx + (v.z - p.z) * rz;
          if (side < bands[k][2]) { bands[k][2] = side; bands[k][0] = v.clone(); }
          if (side > bands[k][3]) { bands[k][3] = side; bands[k][1] = v.clone(); }
        }
        let deep = 0, high = 0, note = '';
        for (const band of bands) for (const point of [band[0], band[1]]) {
          if (!point) continue;
          mid.set(p.x, point.y, p.z);
          dir.copy(point).sub(mid);
          const far = dir.length();
          ray.set(mid, dir.normalize());
          ray.far = far;
          const hit = ray.intersectObjects(world.solid, false)[0];
          if (hit && far - hit.distance > deep) { deep = far - hit.distance; high = point.y; note = `point ${((point.x - p.x) * rx + (point.z - p.z) * rz).toFixed(2)} to its right and ${((point.x - p.x) * Math.sin(yaw) + (point.z - p.z) * Math.cos(yaw)).toFixed(2)} ahead of its middle, it at ${p.x.toFixed(2)}, ${p.z.toFixed(2)} facing ${(yaw * 57.3).toFixed(0)}, met ${hit.object.name} ${hit.distance.toFixed(2)} out, arms in ${(one.tuck ?? 0).toFixed(2)}, ${one.state} ${one.now}, weights ${[one.acts.dash, one.partner, one.still?.[1], one.tucked].map((a) => a ? a.getEffectiveWeight().toFixed(2) : '-').join(' ')}, frame ${f}`; }
        }
        if (deep > 0.02) through++;
        if (deep > deepest) { deepest = deep; where = high; why = note; }
      }
      worst = Math.max(worst, deepest);
      highest = Math.max(highest, top);
      rows.push(`${arrived < 0 ? `DID NOT ARRIVE (ended at ${one.group.position.x.toFixed(1)}, ${one.group.position.z.toFixed(1)}, ${one.state}, ${one.now}, speed ${one.speed?.toFixed(1)}, room there ${zs.nav.room(one.group.position.x, one.group.position.z).toFixed(2)}, room where put ${zs.nav.room(from[0], from[1]).toFixed(2)})` : 'through in ' + arrived.toFixed(1) + ' s'}; in the doorway ${near} frames, past its side in ${through} of them, by ${(deepest * 100).toFixed(0)} cm at most${deepest > 0.02 ? ' (' + where.toFixed(1) + ' m up)' : ''}; arms in ${near ? Math.round((100 * tucked) / near) : 0}%; under the door's head its own head is at most ${headTop.toFixed(2)} m up, its highest point ${top.toFixed(2)} m${topNote}${why && globalThis.WHY ? ' [' + why + ']' : ''}`);
    }
    out.push(`${name}:` + String.fromCharCode(10) + '    ' + rows.join(String.fromCharCode(10) + '    '));
  }
  out.push(`deepest anywhere: ${(worst * 100).toFixed(0)} cm; highest under a door's head: ${highest.toFixed(2)} m`);
  return out;
}, [process.argv[2] ?? 'lumber', DOORS.filter((d) => !ONLY || ONLY.split(';').some((o) => d[0].includes(o))), CAST]);
console.log(told.join(String.fromCharCode(10)));
console.log(errors.length ? [...new Set(errors)].join(String.fromCharCode(10)) : 'no page errors');
await browser.close();
server.close();
