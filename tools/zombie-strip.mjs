// One of the figures at full run, seen from a little ahead and to one side by a camera that keeps pace with it: a
// frame every twentieth of a second, so a whole stride can be read pose by pose. Headless and muted.
//   node tools/zombie-strip.mjs [out folder] [query] [which figure, 0 or 1] [extra query for the page] [start]
// With `start`, the camera stands still and the frames begin the moment the figure sets off: its turn and its first strides.
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/zombie-strip');
const who = Number(process.argv[4] ?? 0);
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
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&zombies&${process.argv[3] ?? ''}&${process.argv[5] ?? ''}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
await page.addStyleTag({ content: '#hint, .overlay { display: none !important; }' });
const run = (fn, arg) => page.evaluate(fn, arg);
// stand where the figure has a long clear run at you, and let it know
await run((who) => { const { rig, vm } = window.__sw; if (who === 1) rig.pos.set(1.3, 0, -0.3); vm.zombies.heard(); }, who);
const follow = (who) => run((who) => {
  const { rig, vm } = window.__sw;
  const z = vm.zombies.all[who];
  const p = z.group.position;
  const a = z.group.rotation.y;
  // 3.4 m ahead of it along its own heading, 0.7 m to its left, looking back at its chest
  const cx = p.x + Math.sin(a) * 3.4 + Math.cos(a) * 0.7;
  const cz = p.z + Math.cos(a) * 3.4 - Math.sin(a) * 0.7;
  const dx = p.x - cx, dz = p.z - cz;
  rig.view = { x: cx, y: 1.15, z: cz, yaw: (Math.atan2(-dx, -dz) * 180) / Math.PI, pitch: -2 };
  return { state: z.state, speed: +z.speed.toFixed(2), x: +p.x.toFixed(2) };
}, who);
const frames = (n) => run((n) => { for (let i = 0; i < n; i++) window.__sw.tick(1 / 60); window.__sw.renderer.getContext().finish(); }, n);
const fromStart = process.argv[6] === 'start';
const peek = (who) => run((who) => { const z = window.__sw.vm.zombies.all[who]; return { state: z.state, speed: +z.speed.toFixed(2), x: +z.group.position.x.toFixed(2), facing: Math.round((z.group.rotation.y * 180) / Math.PI), spin: +z.spin.toFixed(1), bank: +z.bank.toFixed(2) }; }, who);
if (fromStart) {
  // a still camera a few metres off, a little to one side of the line it will run
  await run((who) => { const { rig, vm } = window.__sw; const p = vm.zombies.all[who].group.position; const cx = p.x - 3.6, cz = p.z - 0.85; rig.view = { x: cx, y: 1.3, z: cz, yaw: (Math.atan2(-(p.x - cx), -(p.z - cz)) * 180) / Math.PI, pitch: -4 }; }, who);
  let q = await peek(who);
  for (let i = 0; i < 400 && q.state !== 'chase' && q.state !== 'turn'; i++) { await frames(1); q = await peek(who); }
  const said = [];
  for (let i = 0; i < 24; i++) {
    await page.screenshot({ path: join(out, `t-${String(i).padStart(2, '0')}.png`) });
    said.push(`${(i * 0.05).toFixed(2)} s: ${q.state}, facing ${q.facing}, turning ${q.spin} rad/s, ${q.speed} m/s`);
    await frames(3);
    q = await peek(who);
  }
  console.log(said.join('; '));
  await browser.close();
  server.close();
  process.exit(0);
}
let s = await follow(who);
for (let i = 0; i < 400 && !(s.state === 'chase' && s.speed > 5.5); i++) { await frames(1); s = await follow(who); }
console.log('up to speed:', JSON.stringify(s));
for (let i = 0; i < 12; i++) {
  s = await follow(who);
  await frames(1);
  await page.screenshot({ path: join(out, `s-${String(i).padStart(2, '0')}.png`) });
  await frames(2);
}
console.log('after twelve frames:', JSON.stringify(s), problems.length ? problems.join('\n') : 'no page errors');
await browser.close();
server.close();
