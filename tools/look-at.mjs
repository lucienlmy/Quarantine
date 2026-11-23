// A still of the place from a spot, looking a way, at night with the torch on (headless and muted): for checking one
// thing with the eye. Also says what was cut out of the place as it loaded.
//   node tools/look-at.mjs <out.png> <x> <z> <yaw degrees> [pitch degrees] [query]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg' };
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const [out, x, z, yaw, pitch = '-25', query = 'night'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&shutter=1&${query}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
await page.evaluate(({ x, z, yaw, pitch }) => {
  const { rig, vm, tick, renderer } = window.__sw;
  if (vm?.torch && !vm.torch.on) vm.torch.on = true;
  rig.pos.set(x, 0, z);
  rig.yaw = (yaw * Math.PI) / 180;
  rig.pitch = (pitch * Math.PI) / 180;
  for (let i = 0; i < 90; i++) tick(1 / 60);
  renderer.getContext().finish();
}, { x: Number(x), z: Number(z), yaw: Number(yaw), pitch: Number(pitch) });
await page.screenshot({ path: resolve(here, out) });
console.log(problems.length ? `page errors: ${problems.join('; ')}` : 'no page errors');
await browser.close();
server.close();
