// Where in each of a figure's recordings it is narrowest above the knee (headless, muted): for finding a pose with its
// arms in front of it.
//   node tools/pose-width.mjs [who]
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
const who = process.argv[2] ?? 'heavy';
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&night&zombies&cast=${who}&where=corridor&gait=1&show=${process.argv[3] ?? ''}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
console.log(await page.evaluate(() => {
  const { vm, tick, THREE } = window.__sw;
  const z = vm.zombies.all[0];
  for (let i = 0; i < 5; i++) tick(1 / 60);
  const meshes = [];
  z.group.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const hands = ['mixamorigLeftHand', 'mixamorigRightHand'].map((n) => z.group.getObjectByName(n));
  const v = new THREE.Vector3(), out = [];
  const yaw = z.group.rotation.y, cx = z.group.position.x, cz = z.group.position.z;
  const rx = Math.cos(yaw), rz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
  for (const name of Object.keys(z.acts)) {
    const a = z.acts[name];
    if (!a?.getClip || name === 'dash') continue;
    z.mixer.stopAllAction();
    a.reset().play();
    a.weight = 1;
    const long = a.getClip().duration;
    let best = null; const all = [];
    for (let k = 0; k < 40; k++) {
      a.time = (k / 40) * long;
      z.mixer.update(0);
      z.group.updateMatrixWorld(true);
      let lo = 9, hi = -9;
      for (const m of meshes) for (let i = 0; i < m.geometry.attributes.position.count; i += 7) {
        m.getVertexPosition(i, v);
        v.applyMatrix4(m.matrixWorld);
        if (v.y < 0.4) continue;
        const side = (v.x - cx) * rx + (v.z - cz) * rz;
        if (side < lo) lo = side;
        if (side > hi) hi = side;
      }
      const reach = hands.map((h) => { h.getWorldPosition(v); return [((v.x - cx) * fx + (v.z - cz) * fz).toFixed(2), v.y.toFixed(2)]; });
      if (!best || hi - lo < best.w) best = { w: hi - lo, t: a.time, reach };
      all.push((hi - lo).toFixed(2));
    }
    out.push(`${name} (${long.toFixed(2)} s): narrowest ${best.w.toFixed(2)} m at ${best.t.toFixed(2)} s, hands forward/up ${best.reach.map((r) => r.join('/')).join(' and ')}`);
    if ((new URLSearchParams(location.search).get('show') ?? '').split(',').includes(name)) out.push('   ' + all.join(' '));
  }
  return out.join(String.fromCharCode(10));
}));
await browser.close();
server.close();
