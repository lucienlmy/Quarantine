// How high the floor is under a walker, over a part of the place: a grid of numbers (tenths of a metre; . for the
// ground, # where there is no floor), for seeing where stairs begin and what else stands proud of the floor.
//   node tools/ground-map.mjs [x from] [x to] [z from] [z to] [step]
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
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&${process.argv.includes('creatures') ? 'zombies&doors=' + (process.argv.includes('shut') ? 'shut' : 'open') : 'gun=0'}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
const [x0, x1, z0, z1, step] = [0, 1, 2, 3, 4].map((i) => Number(process.argv[2 + i] ?? [0, 19.5, -3.2, 5.4, 0.25][i]));
const rows = await page.evaluate(({ x0, x1, z0, z1, step, creatures }) => {
  const { rig, world, vm } = window.__sw;
  const nav = creatures ? vm.zombies.nav : null;
  const rows = [];
  for (let z = z0; z <= z1 + 1e-6; z += step) {
    let row = `${z.toFixed(2).padStart(6)} `;
    for (let x = x0; x <= x1 + 1e-6; x += step) {
      const g = rig.groundAt(x, 0, z);
      if (nav) { row += nav.isOpen(x, z) ? '.' : String(Math.min(9, Math.floor(nav.room(x, z) * 10))); continue; }
      row += g === null ? '#' : g < 0.05 ? (world.things.isOpen(x, z) ? '.' : ',') : String(Math.min(9, Math.round(g * 10)));
    }
    rows.push(row);
  }
  return rows;
}, { x0, x1, z0, z1, step, creatures: process.argv.includes('creatures') });
if (process.argv.includes('creatures')) console.log("the creatures' map: '.' floor one can stand on that is reached from the start; else how far the nearest thing is, in tenths of a metre");
console.log(`x ${x0} to ${x1} left to right, a column every ${step} m; z down the page. '.' open floor, ',' floor a body is held off, digits: tenths of a metre up, '#': none`);
console.log(rows.join('\n'));
await browser.close();
server.close();
