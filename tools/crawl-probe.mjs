// One crawler to you where you stand, and what it is doing every two seconds: where it is, how far off, how far round
// from facing you, its state, how much of its way is left, and the room it has. For finding why one stops short.
//   node tools/crawl-probe.mjs <x> <z> [way] [seconds]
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
await page.goto(`http://127.0.0.1:${server.address().port}/?game&step&dpr=0.5&shutter=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
const [x, z, way = 'low crawl', seconds = '40'] = process.argv.slice(2);
const rows = await page.evaluate(({ x, z, way, seconds }) => {
  const { vm, rig, game, tick } = window.__sw;
  const nav = vm.zombies.nav;
  window.__sw.again();
  game.pause = 1e6;
  rig.pos.set(x, 0, z);
  for (let i = 0; i < 5; i++) tick(1 / 60);
  let c = null;
  for (let n = 0; n < 50 && !c; n++) c = vm.zombies.spawn(way);
  const rows = [`you at (${rig.pos.x.toFixed(2)}, ${rig.pos.z.toFixed(2)}): open floor ${nav.isOpen(rig.pos.x, rig.pos.z)}, room ${nav.room(rig.pos.x, rig.pos.z).toFixed(2)}; the open floor nearest you ${JSON.stringify(nav.nearest(rig.pos.x, rig.pos.z)?.map((v) => +v.toFixed(2)))}`];
  for (let f = 0; f < 60 * seconds; f++) {
    game.hurt = 0;
    tick(1 / 60);
    if (f % 120 === 0) {
      const p = c.group.position;
      const far = Math.hypot(p.x - rig.pos.x, p.z - rig.pos.z);
      let off = Math.atan2(rig.pos.x - p.x, rig.pos.z - p.z) - c.group.rotation.y;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      rows.push(`${(f / 60).toFixed(0)} s: at (${p.x.toFixed(2)}, ${p.z.toFixed(2)}), ${far.toFixed(2)} m off, you ${(off * 57.3).toFixed(0)} deg round from its front, ${c.state}/${c.now}, ${c.speed.toFixed(2)} m/s, way left ${c.route?.length ?? '-'} spots, room ${nav.room(p.x, p.z).toFixed(2)}, open ${nav.isOpen(p.x, p.z)}, held ${(c.held ?? 0).toFixed(1)}, freeing ${c.freeing ? 'yes' : 'no'}`);
    }
  }
  return rows;
}, { x: Number(x), z: Number(z), way, seconds: Number(seconds) });
console.log(rows.join('\n'));
await browser.close();
server.close();
