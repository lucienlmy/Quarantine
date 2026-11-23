// Shoots every piece of the course, headless and muted, and says what each did: steel struck once, cardboard twice
// (and what the round met behind it), the popper and the rack's plates going over, the gong swinging. Then a timed
// run from the beep to the last piece. Stills of each before and after go to the out folder.
//   node tools/course-check.mjs [out folder] [query]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/course');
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
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&${process.argv[3] ?? ''}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
const run = (fn, arg) => page.evaluate(fn, arg);
const frames = (n) => run((n) => { for (let i = 0; i < n; i++) window.__sw.tick(1 / 60); window.__sw.renderer.getContext().finish(); }, n);
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });

const count = await run(() => window.__sw.vm.targets.pieces.length);
console.log(`${count} pieces; the line reads "${await run(() => window.__sw.vm.targets.line())}"`);
// stand two and a half metres in front of a piece, a little to one side, looking at it
const look = (i, back = 2.4, aside = 0.25, upBy = 0) => run(({ i, back, aside, upBy }) => {
  const { vm, rig, THREE } = window.__sw;
  const p = vm.targets.pieces[i];
  const side = new THREE.Vector3(0, 1, 0).cross(p.ahead).normalize();
  const eye = p.mid.clone().addScaledVector(p.ahead, back).addScaledVector(side, aside);
  eye.y = p.mid.y + 0.1 + upBy;
  const d = p.mid.clone().sub(eye).normalize();
  rig.view = { x: eye.x, y: eye.y, z: eye.z, yaw: (Math.atan2(-d.x, -d.z) * 180) / Math.PI, pitch: (Math.asin(d.y) * 180) / Math.PI };
}, { i, back, aside, upBy });
// a round from in front of the piece, at a chosen spot on it (fractions of its size, across and up from its middle)
const fire = (i, across = 0, upBy = 0) => run(({ i, across, upBy }) => {
  const { vm, THREE } = window.__sw;
  const p = vm.targets.pieces[i];
  const side = new THREE.Vector3(0, 1, 0).cross(p.ahead).normalize();
  const at = p.node.getWorldPosition(new THREE.Vector3());
  const mid = p.pivot ? p.mid.clone().sub(p.pivot).applyQuaternion(p.node.quaternion).add(p.pivot) : p.mid.clone();
  mid.addScaledVector(side, across * p.size).add(new THREE.Vector3(0, upBy * p.size, 0));
  const from = mid.clone().addScaledVector(p.ahead, 2.0);
  const dir = mid.clone().sub(from).normalize();
  vm.targets.shot();
  vm.shots.fire(from, dir, side, new THREE.Vector3(0, 1, 0), new THREE.Vector3());
  const s = vm.shots.lastStruck, h = vm.shots.lastHit;
  return `${s ? `met the course at ${s.distance.toFixed(2)} m (${s.steel ? 'steel' : s.stop ? 'a stand' : 'cardboard'})` : 'missed the course'}${h ? `, then a wall at ${h.distance.toFixed(2)} m` : ''}`;
}, { i, across, upBy });
const state = (i) => run((i) => { const p = window.__sw.vm.targets.pieces[i]; return { kind: p.kind, role: p.role, done: p.done, hits: p.hits, state: p.state, angle: +(p.angle * 57.3).toFixed(1), marks: p.marks.length, old: p.marks.filter((m) => m.userData.old).length }; }, i);

let bad = 0;
for (let i = 0; i < count; i++) {
  const before = await state(i);
  const name = `${String(i).padStart(2, '0')}-${before.kind}`;
  await look(i);
  await frames(40);
  await shot(`${name}-a`);
  const said = [await fire(i, 0.05, 0.05)];
  let swing = 0;
  if (before.role === 'paper') { await frames(8); said.push(await fire(i, -0.08, -0.1)); }
  for (let f = 0; f < 150; f += 3) { await frames(3); swing = Math.max(swing, Math.abs((await state(i)).angle)); if (f === 3) await shot(`${name}-b`); }
  const after = await state(i);
  await shot(`${name}-c`);
  const ok = after.done && (before.role !== 'fall' || after.state === 'down') && (before.role !== 'swing' || swing > 2) && (before.role !== 'paper' || said.every((s) => s.includes('then a wall')));
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '}${name} (${before.role}): ${said.join('; ')}. Old marks ${before.old}, marks now ${after.marks}; ${before.role === 'swing' ? `swung to ${swing} degrees, now ${after.angle}` : before.role === 'fall' ? `${after.state}, turned ${after.angle} degrees` : `hits ${after.hits}`}; counted ${after.done}.`);
}
await run(() => { window.__sw.rig.view = null; });
console.log(`after every piece: "${await run(() => window.__sw.vm.targets.line())}"`);

// a timed run: the wait, the beep, the clock, and the last piece stopping it
await run(() => window.__sw.startRun());
const lines = [await run(() => window.__sw.vm.targets.line())];
let waited = 0;
while ((await run(() => window.__sw.vm.targets.run.state)) === 'standby' && waited < 400) { await frames(6); waited += 6; }
lines.push(`beep after ${(waited / 60).toFixed(1)} s`);
const reset = await run(() => { const t = window.__sw.vm.targets; return { up: t.pieces.every((p) => p.angle === 0 && !p.done && p.state === 'up'), fresh: t.pieces.reduce((n, p) => n + p.marks.filter((m) => !m.userData.old).length, 0), ammo: window.__sw.vm.ammo, at: window.__sw.rig.pos.toArray().map((v) => +v.toFixed(2)) }; });
lines.push(`everything stood up again ${reset.up}, fresh marks left ${reset.fresh}, rounds ${reset.ammo}, standing at ${reset.at}`);
for (let i = 0; i < count; i++) {
  await fire(i, 0.04, 0.03);
  if ((await state(i)).role === 'paper') await fire(i, -0.06, -0.08);
  await frames(20);
  if (i === 4) lines.push(await run(() => window.__sw.vm.targets.line()));
}
await frames(30);
lines.push(await run(() => window.__sw.vm.targets.line()));
console.log(lines.join('\n'));
if (!(await run(() => window.__sw.vm.targets.run.state === 'clear'))) bad++;
console.log(problems.length ? `page errors:\n${problems.join('\n')}` : 'no page errors', bad ? `- ${bad} thing(s) wrong` : '- all as it should be');
await browser.close();
server.close();
