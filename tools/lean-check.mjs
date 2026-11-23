// Walks and turns with the pistol, headless and muted, and takes a still at moments that show how it moves: mid-stride,
// mid-turn (the hands lead the camera), and coming up to aim.   node tools/gun-check.mjs [out folder]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/lean');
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
const state = () => run(() => { const { rig, vm, camera } = window.__sw; const c = vm.hands.position.clone().applyMatrix4(camera.matrixWorldInverse); const right = { x: Math.cos(rig.yaw), z: -Math.sin(rig.yaw) }; const out = (camera.position.x - rig.pos.x) * right.x + (camera.position.z - rig.pos.z) * right.z; return `lean ${rig.lean.toFixed(2)}; camera ${(out * 100).toFixed(0)} cm to the right of the feet, ${((camera.position.y - rig.pos.y) * 100).toFixed(0)} cm up, rolled ${((camera.rotation.z * 180) / Math.PI).toFixed(1)} deg; gun in the lens frame ${c.x.toFixed(3)},${c.y.toFixed(3)},${c.z.toFixed(2)}; feet at ${rig.pos.x.toFixed(2)},${rig.pos.z.toFixed(2)}`; });
const stand = (x, z, yawDeg) => run(({ x, z, yawDeg }) => { const { rig } = window.__sw; rig.keys.clear(); rig.vel.set(0, 0, 0); rig.pos.set(x, 0, z); rig.yaw = (yawDeg * Math.PI) / 180; rig.pitch = 0; rig.aiming = false; }, { x, z, yawDeg });
const hold = (...keys) => run((keys) => { const { rig, input } = window.__sw; rig.keys.clear(); for (const k of keys) rig.keys.add(k); input.latch = 0; input.held = keys.includes('KeyE') ? 1 : keys.includes('KeyQ') ? -1 : 0; }, keys);
await stand(6.3, 0, -90); await frames(40);
await shot('1-upright', await state());
await hold('KeyE'); await frames(6); await shot('2-leaning-right-on-the-way', await state());
await frames(40); await shot('3-leaning-right', await state());
await hold('KeyQ'); await frames(50); await shot('4-leaning-left', await state());
await run(() => { window.__sw.rig.aiming = true; }); await frames(40); await shot('5-leaning-left-aimed', await state());
await hold(); await run(() => { window.__sw.rig.aiming = false; }); await frames(40);
// a wall close on the right: the lean stops short
await stand(6.3, 0.75, -90); await frames(20); await hold('KeyE'); await frames(50); await shot('6-leaning-right-at-a-wall', await state());
// round the jamb of the dark room's door, from the corridor
await stand(8.4, 0.85, -155); await frames(30); await shot('7-beside-the-door', await state());
await hold('KeyQ'); await frames(50); await shot('8-leaning-round-the-door', await state());
// side steps
await stand(6.3, 0, -90); await frames(30); await hold('KeyD'); await frames(45); await shot('9-stepping-right', await state());
await hold('KeyA'); await frames(70); await shot('10-stepping-left', await state());
await hold();
if (problems.length) console.log('problems:', [...new Set(problems)].slice(0, 5).join('\n'));
await browser.close();
server.close();
