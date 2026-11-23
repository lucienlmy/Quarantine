// How much room there is along the lines people walk (door to door, lane by lane), headless and muted: for each line,
// the tightest spot on it, as the creatures' map has it (how far the nearest wall or thing is, every door open). A
// body is 0.3 m; under 0.38 m is told as a pinch. the designer, 2026-11-21: "I would like to be able to walk".
//   node tools/walk-lines.mjs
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
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&night&zombies`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
// (x, z on the page: z is toward the side rooms, the yard is at -z)
const LINES = {
  'the corridor, end to end': [[0.6, 0], [13.6, 0]],
  'room A: its door to its back door': [[3.7, 1.0], [3.7, 5.6]],
  'room A to room B by the hole, and out': [[3.7, 2.0], [5.6, 3.1], [7.6, 3.1], [9.1, 2.0], [9.1, 1.0]],
  'room B: its door to its back door': [[9.1, 2.0], [10.0, 4.0], [10.0, 5.6]],
  'the hall: corridor to the link': [[13.6, 0], [14.9, 0.6], [14.95, 2.6], [14.95, 5.6]],
  'the hall: corridor to the yard door': [[14.9, 0], [15.0, -2.6], [15.0, -3.9]],
  'the back corridor, end to end': [[-1.5, 6.4], [18.6, 6.4]],
  'the west passage, round to the corridor': [[-1.5, 6.4], [-1.5, 0], [0.6, 0]],
  'the ward: door to door': [[3.45, 6.6], [3.45, 8.7], [8.05, 8.7], [8.05, 6.6]],
  'the ward to the chamber and the switch': [[8.05, 8.7], [8.8, 9.55], [10.6, 9.55], [12.9, 9.1]],
  'the yard: its door, the south lane, the hall door': [[0.95, -0.8], [0.95, -2.6], [8.5, -2.7], [13.0, -3.0], [15.0, -4.4], [15.0, -3.0]],
  'the yard: round the shed': [[2.6, -2.7], [2.6, -7.3], [7.9, -7.4], [8.7, -5.5], [8.6, -2.8]],
};
const told = await page.evaluate((LINES) => {
  const nav = window.__sw.vm.zombies.nav;
  const out = [];
  for (const [name, pts] of Object.entries(LINES)) {
    let least = 9, at = null, shut = 0;
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05);
      for (let i = 0; i <= n; i++) {
        const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
        // (the best of a hand's breadth either side: a line drawn by guess need not be the middle of the way)
        let r = 0;
        for (let d = -0.3; d <= 0.301; d += 0.1) r = Math.max(r, nav.room(x + (d * (bz - az)) / Math.hypot(bx - ax, bz - az), z - (d * (bx - ax)) / Math.hypot(bx - ax, bz - az)));
        if (r < least) [least, at] = [r, [x, z]];
        if (r < 0.3) shut++;
      }
    }
    out.push(`${least < 0.3 ? 'SHUT ' : least < 0.38 ? 'PINCH' : 'ok   '} ${name}: ${least.toFixed(2)} m of room at its tightest, at (${at.map((v) => v.toFixed(1)).join(', ')})${shut ? `; ${(shut * 0.05).toFixed(1)} m of it too tight for a body` : ''}`);
  }
  return out;
}, LINES);
console.log(told.join(String.fromCharCode(10)));
await browser.close();
server.close();
