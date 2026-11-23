// Stills of the built page, headless and muted (npm run build first).
//   node tools/shots.mjs [names...] [--out shots/work] [--query "noise=0"] [--size 1920x1080]
// A view is where the camera is (metres, three.js axes: x along the corridor, y up, z toward the rooms) and where it
// points (degrees: yaw 0 looks down -z, -90 looks along +x; pitch + looks up).
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const VIEWS = {
  corridor: { x: 1.3, y: 1.42, z: -0.1, yaw: -90, pitch: -2 },
  windows: { x: 4.6, y: 1.42, z: 0.5, yaw: -62, pitch: 0 },
  patch: { x: 6.2, y: 1.42, z: 0.4, yaw: -150, pitch: -32 },
  doorway: { x: 5.6, y: 1.42, z: -0.3, yaw: 152, pitch: -4 },
  roomB: { x: 9.1, y: 1.42, z: 2.0, yaw: 170, pitch: -8 },
  end: { x: 11.6, y: 1.42, z: 0.0, yaw: -90, pitch: 4 },
  hall: { x: 14.9, y: 1.42, z: 0.6, yaw: -128, pitch: 14 },
  stairs: { x: 15.2, y: 1.42, z: -2.3, yaw: -92, pitch: 12 },
  landing: { x: 18.6, y: 3.02, z: -2.3, yaw: 96, pitch: 8 },
  gallery: { x: 15.0, y: 4.62, z: -0.4, yaw: -118, pitch: -24 },
  down: { x: 16.4, y: 4.62, z: 2.3, yaw: -20, pitch: -38 },
  back: { x: 12.8, y: 1.42, z: 0.1, yaw: 90, pitch: -3 },
  well: { x: 14.6, y: 1.42, z: 0.3, yaw: -105, pitch: 2 },
  roomBwall: { x: 9.1, y: 1.42, z: 0.9, yaw: 180, pitch: 0 },
  under: { x: 15.6, y: 1.42, z: -0.6, yaw: -62, pitch: 24 },
  yard: { x: 6.7, y: 1.5, z: 0.2, yaw: 0, pitch: 3 },
  lamps: { x: 3.4, y: 1.42, z: 0.0, yaw: -90, pitch: 30 },
  lamp: { x: 4.3, y: 1.7, z: 0.25, yaw: -112, pitch: 42 },
  sill: { x: 3.7, y: 1.3, z: -0.7, yaw: -40, pitch: -15 },
  wires: { x: 6.3, y: 1.5, z: 0.45, yaw: -100, pitch: 38 },
  wireEnd: { x: 5.9, y: 1.6, z: -0.1, yaw: 30, pitch: 30 },
  gunSun: { x: 6.3, y: 1.42, z: -0.4, yaw: -90, pitch: -2 },
  gunShade: { x: 7.6, y: 1.42, z: -0.4, yaw: -90, pitch: -2 },
  gunStairs: { x: 16.4, y: 1.9, z: -2.35, yaw: -90, pitch: 14 },
  lobby: { x: 14.9, y: 1.42, z: 0.2, yaw: -139.5, pitch: -6 },
  roomA: { x: 3.7, y: 1.42, z: 1.9, yaw: 172, pitch: -12 },
  chair: { x: 15.2, y: 1.42, z: 0.4, yaw: -150, pitch: -18 },
  floor: { x: 8.6, y: 1.42, z: -0.2, yaw: -78, pitch: -28 },
  // the course
  tPaper: { x: 2.0, y: 1.42, z: -0.2, yaw: -70, pitch: -6 },
  tSteel: { x: 5.9, y: 1.42, z: -0.3, yaw: -69, pitch: -5 },
  tMid: { x: 8.9, y: 1.42, z: -0.1, yaw: -80, pitch: -4 },
  tEnd: { x: 16.6, y: 1.42, z: 0.2, yaw: -88, pitch: -8 },
  tRoomA: { x: 3.7, y: 1.42, z: 1.9, yaw: -148, pitch: -4 },
  tPopper: { x: 9.1, y: 1.42, z: 1.8, yaw: 122, pitch: -25 },
  tRoomB: { x: 9.1, y: 1.42, z: 1.8, yaw: -110, pitch: -6 },
  tHall: { x: 14.9, y: 1.42, z: 0.3, yaw: -114, pitch: 10 },
  tRack: { x: 18.6, y: 3.02, z: -1.2, yaw: 162, pitch: 18 },
  tAlcove: { x: 15.3, y: 4.62, z: -0.9, yaw: 120, pitch: -3 },
  tLanding: { x: 16.6, y: 2.3, z: -2.35, yaw: -84, pitch: 6 },
};
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const names = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) i++;
  else names.push(args[i]);
}
const out = resolve(here, flag('out', 'shots/work'));
const [width, height] = flag('size', '1920x1080').split('x').map(Number);
mkdirSync(out, { recursive: true });

const root = resolve(here, 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/?step&dpr=1&${flag('query', '')}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
const problems = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text().slice(0, 1200)}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
const t0 = Date.now();
await page.goto(url);
try {
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
} catch {
  console.log(`never ready\n${problems.join('\n')}`);
  await browser.close();
  server.close();
  process.exit(1);
}
console.log(`ready in ${Date.now() - t0} ms`);
await page.addStyleTag({ content: '#hint { display: none !important; }' });
for (const name of names.length ? names : Object.keys(VIEWS)) {
  const view = VIEWS[name];
  if (!view) {
    console.log(`no view called ${name}`);
    continue;
  }
  const info = await page.evaluate((v) => {
    const sw = window.__sw;
    sw.rig.view = v;
    for (let i = 0; i < 6; i++) sw.tick(1 / 60, true);
    sw.renderer.getContext().finish();
    const a = performance.now();
    for (let i = 0; i < 10; i++) sw.tick(1 / 60, true);
    sw.renderer.getContext().finish();
    return { ms: (performance.now() - a) / 10, exposure: sw.lens.exposure, gun: sw.vm ? `; gun sunlit ${sw.vm.sunlit.toFixed(2)}, surroundings ${sw.vm.level.toFixed(2)} of ${sw.vm.space}` : '' };
  }, view);
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(`shot ${name} (${info.ms.toFixed(1)} ms a frame, exposure ${info.exposure.toFixed(2)}${info.gun})`);
}
if (problems.length) console.log([...new Set(problems)].slice(0, 12).join('\n'));
await browser.close();
server.close();
