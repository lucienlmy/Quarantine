// How fast you go, walking and hurrying, forward and backward (headless, muted): metres a second along the corridor.
//   node tools/run-speed.mjs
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
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&night`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
console.log(await page.evaluate(() => {
  const { rig, tick } = window.__sw;
  const go = (keys, yaw) => {
    rig.pos.set(2.0, 0, 0);
    rig.yaw = yaw;
    for (const k of keys) rig.keys.add(k);
    for (let i = 0; i < 60; i++) tick(1 / 60); // (up to speed)
    const x0 = rig.pos.x;
    for (let i = 0; i < 90; i++) tick(1 / 60);
    for (const k of keys) rig.keys.delete(k);
    for (let i = 0; i < 30; i++) tick(1 / 60);
    return (Math.abs(rig.pos.x - x0) / 1.5).toFixed(2);
  };
  return `walking ${go(['KeyW'], -Math.PI / 2)} m/s; hurrying ${go(['KeyW', 'ShiftLeft'], -Math.PI / 2)} m/s; hurrying backward ${go(['KeyS', 'ShiftLeft'], Math.PI / 2)} m/s; hurrying sideways ${go(['KeyD', 'ShiftLeft'], 0)} m/s`;
}));
await browser.close();
server.close();
