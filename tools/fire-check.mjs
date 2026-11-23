// Fires the pistol, headless and muted, and takes stills of what a shot does: the flash on the walls, the recoil, the
// dust and the hole, the cases on the floor, the slide locked back when empty, and a reload.   node tools/fire-check.mjs [out folder]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/fire');
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ogg': 'audio/ogg' };
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
const run = (fn, arg) => page.evaluate(fn, arg);
const frames = (n) => run((n) => { for (let i = 0; i < n; i++) window.__sw.tick(1 / 60); window.__sw.renderer.getContext().finish(); const { vm, rig } = window.__sw; const c = vm.hands.position.clone().applyMatrix4(window.__sw.camera.matrixWorldInverse); return `gun from lens ${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)}; wall ${vm.wall.ahead.toFixed(2)} tuck ${vm.wall.tuck.toFixed(2)} close ${vm.wall.close.toFixed(2)}; sunlit ${vm.sunlit.toFixed(2)}, surroundings ${vm.level.toFixed(2)} (${vm.space}), at ${rig.pos.x.toFixed(1)},${rig.pos.z.toFixed(1)}`; }, n);
const shot = async (name, note) => { await page.screenshot({ path: join(out, `${name}.png`) }); console.log(name, '-', note); };
const fire = () => run(() => { const { vm } = window.__sw; const ok = vm.fire(); const h = vm.shots.lastHit; return `fired ${ok}; rounds left ${vm.ammo}; hit ${h ? h.distance.toFixed(2) + ' m away, wall light ' + h.light.map((x) => x.toFixed(4)).join(' ') : 'nothing'}`; });
const stand = (x, z, yawDeg, aim = false) => run(({ x, z, yawDeg, aim }) => { const { rig } = window.__sw; rig.keys.clear(); rig.vel.set(0, 0, 0); rig.pos.set(x, 0, z); rig.yaw = (yawDeg * Math.PI) / 180; rig.pitch = 0; rig.aiming = aim; }, { x, z, yawDeg, aim });
// the dark room, three metres from its far wall
await stand(9.2, 1.9, 180, true);
await frames(60);
console.log(await fire());
await shot('1-dark-room-flash', await frames(1));
await shot('2-dark-room-after-3-frames', await frames(2));
await shot('3-dark-room-dust', await frames(9));
await shot('4-dark-room-hole', await frames(80));
// the corridor: at the wall beside a window, from two metres, twice
await stand(6.3, 0.6, 20, true);
await frames(60);
console.log(await fire());
await shot('5-corridor-flash', await frames(1));
await frames(14); console.log(await fire());
await shot('6-corridor-recoil', await frames(3));
await shot('7-corridor-holes', await frames(90));
// the same dark room, three more shots: no two flashes alike
await stand(9.2, 1.9, 150, true);
await frames(120);
for (const n of ['a', 'b', 'c']) { console.log(await fire()); await shot(`4${n}-dark-room-flash`, await frames(1)); await frames(70); }
// a reload with rounds left: the slide stays shut
await stand(6.3, 0.0, -90, false);
await frames(30);
console.log('reload with rounds left started', await run(() => window.__sw.vm.reload()));
await shot('4d-reload-with-rounds-left', await frames(24));
await shot('4e-reload-with-rounds-left', await frames(22));
await frames(60);
// a close look at a hole: stand off its wall and look straight at it
await stand(12.5, 0.2, 180, false);
await frames(40);
console.log(await fire());
await frames(70);
await run(() => { const { rig, vm } = window.__sw; const h = vm.shots.lastHit; rig.view = { x: h.point[0] + h.normal[0] * 0.55, y: h.point[1] + 0.12, z: h.point[2] + h.normal[2] * 0.55, yaw: (Math.atan2(h.normal[0], h.normal[2]) * 180) / Math.PI, pitch: -2 }; });
await shot('7b-hole-close', await frames(40));
await run(() => { window.__sw.rig.view = null; });
// looking down at where the cases fell
await run(() => { window.__sw.rig.pitch = -0.9; window.__sw.rig.yaw -= 1.1; window.__sw.rig.aiming = false; });
await shot('8-cases-on-the-floor', await frames(50));
// to empty, then a reload
await stand(6.3, 0.0, -90, true);
await frames(40);
let last = '';
for (let i = 0; i < 16; i++) { last = await fire(); await frames(10); }
console.log('after sixteen pulls:', last);
await shot('9-empty-slide-back', await frames(30));
console.log('reload started', await run(() => window.__sw.vm.reload()));
await shot('10-reload-magazine-out', await frames(22));
await shot('11-reload-magazine-in', await frames(22));
await shot('12-reload-done', await frames(90));
console.log('rounds after reload', await run(() => `${window.__sw.vm.ammo}, reloading ${window.__sw.vm.reloading}`));
if (problems.length) console.log('problems:', [...new Set(problems)].slice(0, 5).join('\n'));
await browser.close();
server.close();
