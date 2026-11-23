// Drives the page with a made-up controller (the browser is told one is plugged in), headless and muted, and says
// what each control did. Also taps and holds the lean keys.   node tools/pad-check.mjs
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const root = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), process.env.DIST ?? 'dist');
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.addInitScript(() => {
  window.__gp = { id: 'made-up pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })), rumbles: 0 };
  window.__gp.vibrationActuator = { playEffect: () => { window.__gp.rumbles++; return Promise.resolve(); } };
  navigator.getGamepads = () => [window.__gp];
});
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&ss=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
const go = (set, frames = 60) => page.evaluate(({ set, frames }) => {
  const { rig, vm, pad, tick } = window.__sw;
  const gp = window.__gp;
  if (set.reset) { rig.keys.clear(); rig.vel.set(0, 0, 0); rig.pos.set(6.3, 0, 0); rig.yaw = -Math.PI / 2; rig.pitch = 0; gp.axes = [0, 0, 0, 0]; for (const b of gp.buttons) { b.pressed = false; b.value = 0; } for (let i = 0; i < 30; i++) tick(1 / 60); }
  if (set.axes) gp.axes = set.axes;
  for (const [i, v] of Object.entries(set.buttons ?? {})) { gp.buttons[i].value = v; gp.buttons[i].pressed = v > 0.5; }
  const from = { x: rig.pos.x, z: rig.pos.z, yaw: rig.yaw, pitch: rig.pitch };
  for (let i = 0; i < frames; i++) tick(1 / 60);
  return `moved ${(rig.pos.x - from.x).toFixed(2)} m along the corridor, ${(rig.pos.z - from.z).toFixed(2)} m across; turned ${(((rig.yaw - from.yaw) * 180) / Math.PI).toFixed(0)} deg, tipped ${(((rig.pitch - from.pitch) * 180) / Math.PI).toFixed(0)} deg; aiming ${rig.aiming}, lean ${rig.lean.toFixed(2)}, hurrying ${rig.run}, rounds ${vm.ammo}, reloading ${vm.reloading}, rumbles ${gp.rumbles}, pad seen ${pad.connected}`;
}, { set, frames });
console.log('nothing touched:        ', await go({ reset: true }));
console.log('left stick half ahead:  ', await go({ axes: [0, -0.55, 0, 0] }));
console.log('left stick full ahead:  ', await go({ axes: [0, -1, 0, 0] }));
console.log('  and L3 clicked:       ', await go({ axes: [0, -1, 0, 0], buttons: { 10: 1 } }));
console.log('stick let go:           ', await go({ axes: [0, 0, 0, 0], buttons: { 10: 0 } }));
console.log('left stick full right:  ', await go({ reset: true, axes: [1, 0, 0, 0] }));
console.log('right stick full right: ', await go({ reset: true, axes: [0, 0, 1, 0] }));
console.log('right stick up:         ', await go({ reset: true, axes: [0, 0, 0, -1] }, 30));
console.log('L2 held:                ', await go({ reset: true, buttons: { 6: 1 } }));
console.log('  right stick, aiming:  ', await go({ axes: [0, 0, 1, 0] }));
console.log('  R2 pulled:            ', await go({ axes: [0, 0, 0, 0], buttons: { 7: 1 } }, 20));
console.log('  R2 still held:        ', await go({}, 30));
console.log('  R2 let go and pulled: ', (await go({ buttons: { 7: 0 } }, 5), await go({ buttons: { 7: 1 } }, 20)));
console.log('  R3 clicked (aiming):  ', (await go({ buttons: { 7: 0, 11: 1 } }, 4), await go({ buttons: { 11: 0 } }, 50)));
console.log('  R3 clicked again:     ', (await go({ buttons: { 11: 1 } }, 4), await go({ buttons: { 11: 0 } }, 50)));
console.log('R1 held, not aiming:    ', await go({ reset: true, buttons: { 5: 1 } }, 50));
console.log('R1 let go, square:      ', (await go({ buttons: { 5: 0, 2: 1 } }, 5), await go({ buttons: { 2: 0 } }, 10)));
// the keyboard's lean: a tap stays, a hold lets go
const key = async (code, ms) => { await page.keyboard.down(code); await page.waitForTimeout(ms); await page.keyboard.up(code); };
await go({ reset: true });
await key('KeyQ', 60);
console.log('Q tapped:               ', await go({}, 50));
await key('KeyQ', 60);
console.log('Q tapped again:         ', await go({}, 50));
await page.keyboard.down('KeyE'); await page.waitForTimeout(400);
console.log('E held:                 ', await go({}, 50));
await page.keyboard.up('KeyE');
console.log('E let go:               ', await go({}, 50));
if (problems.length) console.log('problems:', [...new Set(problems)].slice(0, 5).join('\n'));
await browser.close();
server.close();
