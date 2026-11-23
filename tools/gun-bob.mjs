// How much the pistol moves in the picture at each step, walking and hurrying: headless, muted, stepped at 60 a second.
// Reports the gun's up-and-down and side-to-side travel as seen from the lens (millimetres, and as a share of the
// picture's height), and its fastest change from one frame to the next.   node tools/gun-bob.mjs
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const root = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), process.env.DIST ?? 'dist');
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&ss=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
for (const [name, keys, aim] of [['walking', ['KeyW'], false], ['hurrying', ['KeyW', 'ShiftLeft'], false], ['walking, aimed', ['KeyW'], true]]) {
  const got = await page.evaluate(({ keys, aim }) => {
    const { rig, vm, camera, tick } = window.__sw;
    rig.pos.set(1.0, 0, 0); rig.vel.set(0, 0, 0); rig.yaw = -Math.PI / 2; rig.pitch = 0; rig.aiming = aim; rig.keys.clear();
    for (let i = 0; i < 40; i++) tick(1 / 60);
    for (const k of keys) rig.keys.add(k);
    for (let i = 0; i < 50; i++) tick(1 / 60);
    const ys = [], xs = [], cam = [];
    for (let i = 0; i < 150; i++) {
      tick(1 / 60);
      const c = vm.hands.position.clone().applyMatrix4(camera.matrixWorldInverse);
      ys.push((c.y / -c.z)); xs.push(c.x / -c.z); cam.push(camera.position.y);
    }
    rig.keys.clear(); rig.aiming = false;
    const span = (a) => Math.max(...a) - Math.min(...a);
    const jump = (a) => Math.max(...a.slice(1).map((v, i) => Math.abs(v - a[i])));
    const tanHalf = Math.tan((34.9 * Math.PI) / 180);
    return { up: span(ys) / (2 * tanHalf), side: span(xs) / (2 * tanHalf), fastest: jump(ys) / (2 * tanHalf), camera: span(cam) * 1000 };
  }, { keys, aim });
  console.log(`${name}: the gun travels ${(got.up * 100).toFixed(1)}% of the picture's height up and down, ${(got.side * 100).toFixed(1)}% side to side; fastest ${(got.fastest * 100).toFixed(2)}% in one frame; the camera itself bobs ${got.camera.toFixed(0)} mm`);
}
await browser.close();
server.close();
