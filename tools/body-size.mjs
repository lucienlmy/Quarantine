// How big a figure is against a doorway (headless, muted): how tall it stands, how high its head and hands get as it
// comes, and how wide it is through a stride with its arms and without.
//   node tools/body-size.mjs [who: heavy, pale, tall, grey, brute] [gait number]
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
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&night&zombies&cast=${who}&where=corridor&gait=${process.argv[3] ?? 1}${process.argv[4] ?? ""}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
console.log(await page.evaluate(() => {
  const { rig, vm, tick, THREE } = window.__sw;
  const z = vm.zombies.all[0];
  const top = () => {
    let y = 0, head = 0;
    const w = new THREE.Vector3();
    z.group.traverse((o) => {
      if (o.isSkinnedMesh) for (let i = 0; i < o.geometry.attributes.position.count; i += 5) { o.getVertexPosition(i, w); w.applyMatrix4(o.matrixWorld); if (w.y > y) y = w.y; }
      if (/Head$/.test(o.name)) { o.getWorldPosition(w); head = w.y; }
    });
    return [y, head];
  };
  for (let i = 0; i < 30; i++) tick(1 / 60);
  const stood = top();
  let high = 0, crown = 0;
  // walk at it until it comes, then let it get into its stride
  rig.pos.set(3.0, 0, 0.3);
  rig.yaw = -Math.PI / 2;
  for (let i = 0; i < 400 && z.now !== 'dash'; i++) { rig.pos.x += 0.02; tick(1 / 60); }
  for (let i = 0; i < 50; i++) { rig.pos.x -= 0.03; tick(1 / 60); }
  const meshes = [];
  z.group.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const v = new THREE.Vector3();
  const bands = Array.from({ length: 18 }, () => [0, 0]); // (per 0.2 m of height: widest to the left, to the right)
  const trunk = Array.from({ length: 18 }, () => [0, 0]); // (the same, of what hangs on its hips, spine, neck and head alone)
  const core = (m, i) => {
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
    let w = 0;
    for (let k = 0; k < 4; k++) if (/Hips|Spine|Neck|Head|UpLeg/.test(m.skeleton.bones[si.getComponent(i, k)].name)) w += sw.getComponent(i, k);
    return w > 0.7;
  };
  let frames = 0;
  for (let f = 0; f < 60; f++) {
    rig.pos.x -= 0.03;
    tick(1 / 60);
    if (z.now !== 'dash') continue;
    frames++;
    const t = top();
    high = Math.max(high, t[0]);
    const yaw = z.group.rotation.y, cx = z.group.position.x, cz = z.group.position.z;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw); // (its right)
    for (const m of meshes) {
      const n = m.geometry.attributes.position.count;
      for (let i = 0; i < n; i += 7) {
        m.getVertexPosition(i, v);
        v.applyMatrix4(m.matrixWorld);
        const side = (v.x - cx) * rx + (v.z - cz) * rz;
        const b = Math.max(0, Math.min(17, Math.floor(v.y / 0.2)));
        if (side < bands[b][0]) bands[b][0] = side;
        if (side > bands[b][1]) bands[b][1] = side;
        if (core(m, i)) { if (side < trunk[b][0]) trunk[b][0] = side; if (side > trunk[b][1]) trunk[b][1] = side; }
      }
    }
  }
  const rows = bands.filter(([l, r]) => r - l > 0).map(([l, r], b) => `${(b * 0.2).toFixed(1)}-${(b * 0.2 + 0.2).toFixed(1)} m up: ${(r - l).toFixed(2)} m wide with its arms, ${(trunk[b][1] - trunk[b][0]).toFixed(2)} m its trunk alone`);
  const all = [Math.min(...bands.map((b) => b[0])), Math.max(...bands.map((b) => b[1]))];
  const NL = String.fromCharCode(10);
  return [`${z.who}, ${z.style?.name}, ${frames} frames at ${z.speed.toFixed(1)} m/s`, ...rows, `widest anywhere: ${(all[1] - all[0]).toFixed(2)} m`, `stands ${stood[0].toFixed(2)} m tall (head bone at ${stood[1].toFixed(2)}, info.tall ${z.tall}); highest point as it comes ${high.toFixed(2)} m`, `trunk at its widest ${Math.max(...trunk.map((b) => b[1] - b[0])).toFixed(2)} m`].join(NL);
}));
await browser.close();
server.close();
