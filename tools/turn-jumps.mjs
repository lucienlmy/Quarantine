// Does anything about a figure jump from one frame to the next as it notices you, comes about and sets off? Sixty
// times a second this reads which way its hips, its chest and its head face (degrees, in the world) and where its
// hips are, and reports the largest change in one frame of each, and when.
//   node tools/turn-jumps.mjs [which figure, 0 or 1] [query]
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
  const bone = (n) => z.model.getObjectByName(n);
  const parts = { hips: bone('mixamorigHips'), chest: bone('mixamorigSpine2'), head: bone('mixamorigHead') };
  const lsh = bone('mixamorigLeftShoulder'), rsh = bone('mixamorigRightShoulder'), lup = bone('mixamorigLeftUpLeg'), rup = bone('mixamorigRightUpLeg'), le = bone('mixamorigLeftEye') ?? bone('mixamorigHeadTop_End');
  const P = (o) => o.getWorldPosition(new THREE.Vector3());
  // which way a pair of left and right points faces: square to the line between them
  const facing = (l, r) => { const a = P(l), b = P(r); return (Math.atan2(-(a.z - b.z), a.x - b.x) * 180) / Math.PI; };
  const headFacing = () => { const q = parts.head.getWorldQuaternion(new THREE.Quaternion()); const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q); return (Math.atan2(f.x, f.z) * 180) / Math.PI; };
  vm.zombies.heard();
  const rows = [];
  for (let i = 0; i < 600 && z.state === 'wait'; i++) tick(1 / 60);
  for (let i = 0; i < 150 && z.state !== 'attack'; i++) {
    tick(1 / 60);
    z.group.updateMatrixWorld(true);
    const h = P(parts.hips);
    rows.push({ t: i / 60, state: z.state, body: (z.group.rotation.y * 180) / Math.PI, hips: facing(lup, rup), chest: facing(lsh, rsh), head: headFacing(), x: h.x, y: h.y, z: h.z });
  }
  return rows;
}, who);
const turn = (a, b) => { let d = b - a; while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
for (const key of ['hips', 'chest', 'head']) {
  let worst = 0, at = 0;
  for (let i = 1; i < rows.length; i++) { const d = Math.abs(turn(rows[i - 1][key], rows[i][key])); if (d > worst) { worst = d; at = i; } }
  console.log(`${key}: most it turns in one frame ${worst.toFixed(1)} degrees (${(worst * 60).toFixed(0)} degrees a second), at ${rows[at].t.toFixed(2)} s in ${rows[at].state}`);
}
let worst = 0, at = 0;
for (let i = 1; i < rows.length; i++) { const d = Math.hypot(rows[i].x - rows[i - 1].x, rows[i].y - rows[i - 1].y, rows[i].z - rows[i - 1].z); const was = i > 1 ? Math.hypot(rows[i - 1].x - rows[i - 2].x, rows[i - 1].y - rows[i - 2].y, rows[i - 1].z - rows[i - 2].z) : d; if (Math.abs(d - was) > worst) { worst = Math.abs(d - was); at = i; } }
console.log(`hips: sharpest change of pace in one frame ${(worst * 60).toFixed(2)} m/s, at ${rows[at].t.toFixed(2)} s in ${rows[at].state}`);
console.log('  round then: ' + rows.slice(Math.max(1, at - 3), at + 3).map((r, i, a) => { const q = rows[rows.indexOf(r) - 1]; return `${r.t.toFixed(2)} ${r.state} over the floor ${(Math.hypot(r.x - q.x, r.z - q.z) * 60).toFixed(2)} m/s, up ${((r.y - q.y) * 60).toFixed(2)} m/s, hips at ${r.y.toFixed(3)} m`; }).join(' | '));
console.log(rows.filter((_, i) => i % 3 === 0).slice(0, 34).map((r) => `${r.t.toFixed(2)} ${r.state.padEnd(6)} body ${r.body.toFixed(0).padStart(5)} | hips ${r.hips.toFixed(0).padStart(5)} chest ${r.chest.toFixed(0).padStart(5)} head ${r.head.toFixed(0).padStart(5)}`).join('\n'));
await browser.close();
server.close();
