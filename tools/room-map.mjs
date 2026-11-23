// How much room there is everywhere a body can stand (headless, muted), as the creatures' map has it with every door
// open: written to a file, so the same can be taken after a change to the place and the two set side by side. What
// differs away from what was meant to change is something that moved without being asked to.
//   node tools/room-map.mjs <out.json>
//   node tools/room-map.mjs --diff <before.json> <after.json>
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const X0 = -3.0, X1 = 19.7, Z0 = -9.6, Z1 = 11.7, STEP = 0.1;
if (process.argv[2] === '--diff') {
  const a = JSON.parse(readFileSync(process.argv[3], 'utf8')), b = JSON.parse(readFileSync(process.argv[4], 'utf8'));
  // cells whose room differs by more than a cell, gathered into patches that touch
  const rows = a.length, cols = a[0].length, mark = a.map((r, j) => r.map((v, i) => Math.abs(v - b[j][i]) > 0.11));
  const seen = mark.map((r) => r.map(() => false)), patches = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (!mark[j][i] || seen[j][i]) continue;
    const p = { n: 0, i0: i, i1: i, j0: j, j1: j, less: 0, more: 0 }, todo = [[i, j]];
    seen[j][i] = true;
    while (todo.length) {
      const [x, y] = todo.pop();
      p.n++; p.i0 = Math.min(p.i0, x); p.i1 = Math.max(p.i1, x); p.j0 = Math.min(p.j0, y); p.j1 = Math.max(p.j1, y);
      const d = b[y][x] - a[y][x];
      if (d < 0) p.less = Math.min(p.less, d); else p.more = Math.max(p.more, d);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const u = x + dx, w = y + dy;
        if (u >= 0 && w >= 0 && u < cols && w < rows && mark[w][u] && !seen[w][u]) { seen[w][u] = true; todo.push([u, w]); }
      }
    }
    patches.push(p);
  }
  const f = (v) => v.toFixed(1);
  for (const p of patches.sort((u, w) => w.n - u.n)) {
    if (p.n < 4) continue;
    console.log(`x ${f(X0 + p.i0 * STEP)}..${f(X0 + p.i1 * STEP)}  z ${f(Z0 + p.j0 * STEP)}..${f(Z0 + p.j1 * STEP)}  (y ${f(-(Z0 + p.j1 * STEP))}..${f(-(Z0 + p.j0 * STEP))} in the build)  ${p.n} cells, room ${p.less < 0 ? 'down by up to ' + (-p.less).toFixed(2) : ''}${p.less < 0 && p.more > 0 ? ', ' : ''}${p.more > 0 ? 'up by up to ' + p.more.toFixed(2) : ''}`);
  }
  console.log(patches.filter((p) => p.n >= 4).length, 'patches differ');
  process.exit(0);
}
const { chromium } = await import('playwright-core');
const { guard } = await import('./no-pointer-lock.mjs');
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
const map = await page.evaluate(([x0, x1, z0, z1, step]) => {
  const nav = window.__sw.vm.zombies.nav, rows = [];
  for (let z = z0; z <= z1 + 1e-6; z += step) {
    const row = [];
    for (let x = x0; x <= x1 + 1e-6; x += step) row.push(Math.round(Math.min(2, Math.max(0, nav.room(x, z))) * 100) / 100);
    rows.push(row);
  }
  return rows;
}, [X0, X1, Z0, Z1, STEP]);
writeFileSync(process.argv[2], JSON.stringify(map));
console.log('written', process.argv[2], map.length, 'x', map[0].length);
await browser.close();
server.close();
