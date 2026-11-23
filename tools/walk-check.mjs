// Walks the built page headless and muted and says where the feet end up: down the corridor, into the stairwell,
// up both flights to the gallery. Catches falling through floors, sticking on steps and walking through walls.
//   node tools/walk-check.mjs
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', process.env.DIST ?? 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&ss=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
// each leg: face this way (degrees), hold W for so many seconds
const legs = [
  ['down the corridor', -90, 8.9],
  ['across the hall to the sun side', 0, 1.5],
  ['up the first flight', -90, 3.9],
  ['across the half landing', 180, 1.0],
  ['up the second flight', 90, 3.5],
  ['toward the gallery rail (should stop at it)', 180, 2.5],
  ['back, and off the landing edge toward the hall (the rail should stop it)', -90, 2.0],
];
for (const [name, yaw, seconds] of legs) {
  const at = await page.evaluate(
    ({ yaw, seconds }) => {
      const { rig, tick } = window.__sw;
      rig.yaw = (yaw * Math.PI) / 180;
      rig.keys.add('KeyW');
      for (let i = 0; i < seconds * 60; i++) tick(1 / 60);
      rig.keys.clear();
      for (let i = 0; i < 20; i++) tick(1 / 60);
      return [rig.pos.x, rig.pos.y, rig.pos.z].map((n) => Math.round(n * 100) / 100);
    },
    { yaw, seconds },
  );
  console.log(`${name}: feet at x ${at[0]}, height ${at[1]}, z ${at[2]}`);
}
if (problems.length) console.log('problems:', problems.slice(0, 5).join('\n'));
await browser.close();
server.close();
