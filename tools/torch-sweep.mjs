// The torch swept slowly across the far end of the corridor, from four metres short of the doorway into the hall (a
// fifth of a degree at a time, thirty degrees in all, across both edges of that doorway), at night: what the light given back by whatever the beam lands on does at two fixed spots (where you stand, and on
// the wall three metres on) and what the whole picture's brightness does, step by step. A real torch's beam has width,
// so as it crosses the edge of a doorway what it gives back changes by degrees; anything that changes all at once in
// one step shows here as a jump.
//   node tools/torch-sweep.mjs [out folder]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/torch-sweep');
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
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 400)));
await page.goto(`http://127.0.0.1:${server.address().port}/?night&step&dpr=1&shutter=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
const rows = [];
const steps = 150;
for (let n = 0; n <= steps; n++) {
  const r = await page.evaluate(({ n, steps }) => {
    const { rig, vm, world, tick, renderer, THREE, lens } = window.__sw;
    if (n === 0) {
      vm.torch.on = true;
      rig.pos.set(10.4, 0, 0.1);
      window.__yaw0 = -Math.PI / 2; // (looking along the corridor at the doorway)
      rig.yaw = window.__yaw0 + (15 * Math.PI) / 180;
      for (let i = 0; i < 90; i++) tick(1 / 60);
    }
    rig.yaw = window.__yaw0 + ((15 - (30 * n) / steps) * Math.PI) / 180;
    for (let i = 0; i < 4; i++) tick(1 / 60);
    // (what is given back, at a spot: by the numbers every surface's shader is handed)
    const u = world.flash;
    const lights = Array.isArray(u.uFillPos.value) ? u.uFillPos.value.map((p, i) => [p, u.uFillCol.value[i]]) : [[u.uFillPos.value, u.uFillCol.value]];
    const at = (p) => lights.reduce((sum, [pos, col]) => sum + col.x / (pos.distanceToSquared(p) + 0.35), 0);
    const fwd = new THREE.Vector3(-Math.sin(window.__yaw0), 0, -Math.cos(window.__yaw0));
    const here = rig.pos.clone().setY(rig.pos.y + 1.2);
    const on = here.clone().addScaledVector(fwd, 3).add(new THREE.Vector3(fwd.z, 0, -fwd.x).multiplyScalar(0.9));
    return { here: at(here), wall: at(on), exposure: lens.exposure, lights: lights.filter(([, c]) => c.x > 1e-6).length };
  }, { n, steps });
  // (and the picture itself: its mean brightness)
  const shot = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 960, height: 540 }, path: n % 25 === 0 ? join(out, `${String(n).padStart(3, '0')}.png`) : undefined });
  rows.push({ ...r, bytes: shot.length });
}
const jump = (key) => {
  const v = rows.map((r) => r[key]);
  const range = Math.max(...v) - Math.min(...v);
  let worst = 0, at = 0;
  for (let i = 1; i < v.length; i++) if (Math.abs(v[i] - v[i - 1]) > worst) { worst = Math.abs(v[i] - v[i - 1]); at = i; }
  return `${key}: from ${Math.min(...v).toExponential(2)} to ${Math.max(...v).toExponential(2)}; the biggest change in one step (a fifth of a degree) is ${((worst / (range || 1)) * 100).toFixed(0)}% of that whole range, at ${(15 - (30 * at) / steps).toFixed(1)} degrees`;
};
console.log(jump('here'));
console.log(jump('wall'));
console.log(jump('exposure'));
console.log(`lights given back at once: at most ${Math.max(...rows.map((r) => r.lights))}`);
console.log('where you stand, every 2 degrees: ' + rows.filter((_, i) => i % 10 === 0).map((r) => r.here.toExponential(1)).join(' '));
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
await browser.close();
server.close();
