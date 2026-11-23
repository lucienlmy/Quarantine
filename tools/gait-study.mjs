// A close look at how one figure moves, since motion cannot be judged from a still: numbers for every frame, and
// pictures from square on to its side (the camera stands inside the corridor's window wall, which is not drawn from
// behind, and keeps level with the figure).
//   node tools/gait-study.mjs [out folder] [which figure, 0 or 1] [query]
// Prints, for the start (from the moment it sets off) and for the run at speed:
//   - its speed and how hard it is gaining speed, every tenth of a second
//   - how its hips rise and fall, and the sharpest change in their vertical speed in one frame
//   - for each foot while it is on the floor: how fast it is moving over the floor along the line of travel.
//     Forward means the body is outrunning its feet (it skates); backward means the feet are racing (it scrabbles).
// Writes series.json (everything, every frame) and side-on frames: start-NN.png every 0.05 s, run-NN.png every 1/60 s.
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/gait');
const who = Number(process.argv[3] ?? 0);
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
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&zombies&shutter=1&noise=0&${process.argv[4] ?? ''}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
await page.addStyleTag({ content: '#hint, .overlay { display: none !important; }' });
const run = (fn, arg) => page.evaluate(fn, arg);
await run((who) => {
  const { vm, rig, THREE, camera } = window.__sw;
  vm.hands.visible = false; // (the wearer's own arms would be in every picture)
  camera.near = Number(new URLSearchParams(location.search).get('cut') ?? 1.0); // (nothing nearer than this is drawn: the wall the camera stands in, its sill and its frames)
  camera.updateProjectionMatrix();
  if (who === 1) rig.pos.set(1.3, 0, -0.3);
  const z = vm.zombies.all[who];
  const bone = (n) => z.model.getObjectByName(n);
  const parts = { hips: bone('mixamorigHips'), head: bone('mixamorigHead'), chest: bone('mixamorigSpine2'), lt: bone('mixamorigLeftToeBase'), rt: bone('mixamorigRightToeBase'), lh: bone('mixamorigLeftHand'), rh: bone('mixamorigRightHand') };
  window.__study = {
    z,
    read() {
      z.group.updateMatrixWorld(true);
      const p = {};
      for (const [k, b] of Object.entries(parts)) p[k] = b.getWorldPosition(new THREE.Vector3()).toArray();
      return { state: z.state, speed: z.speed, acc: z.acc, pitch: z.pitch, bank: z.bank, lift: z.lift, facing: z.group.rotation.y, at: z.group.position.toArray(), w: z.reach ?? 0, taken: z.taken ?? 0, sink: z.sink ?? 0, rate: z.acts.dash.timeScale, phase: z.acts.dash.time / z.legsFor, cycle: z.legsFor, top: z.runSpeed, now: z.now, ...p };
    },
    side() {
      // square on to its side, from inside the window wall, level with its middle
      const p = z.group.position;
      rig.view = { x: p.x, y: 0.98, z: -1.44, yaw: 180, pitch: 0 };
    },
  };
  vm.zombies.heard();
}, who);
const tick = (n = 1) => run((n) => { for (let i = 0; i < n; i++) window.__sw.tick(1 / 60); window.__sw.renderer.getContext().finish(); return window.__study.read(); }, n);
let s = await tick();
for (let i = 0; i < 900 && s.state !== 'turn' && s.state !== 'chase'; i++) s = await tick();
const rows = [];
let shots = 0;
// the start: 1.3 s from the moment it sets off
for (let i = 0; i < 78; i++) {
  await run(() => window.__study.side());
  s = await tick();
  rows.push({ t: i / 60, part: 'start', ...s });
  if (i % 3 === 0) { await run(() => window.__study.side()); await tick(0); await page.screenshot({ path: join(out, `start-${String(shots++).padStart(2, '0')}.png`) }); }
  if (s.state === 'attack') break;
}
// the run: back to the far end of a long clear line, up to speed, then every frame of a little over one whole stride
await run((who) => { const { rig, vm } = window.__sw; vm.zombies.reset(); rig.pos.set(1.3, 0, who === 1 ? -0.3 : -0.1); vm.zombies.heard(); }, who);
s = await tick();
for (let i = 0; i < 900 && !(s.state === 'chase' && s.speed > s.top * 0.88); i++) s = await tick();
for (let i = 0; i < 40 && s.state === 'chase'; i++) {
  await run(() => window.__study.side());
  s = await tick();
  rows.push({ t: i / 60, part: 'run', ...s });
  await run(() => window.__study.side());
  await tick(0);
  await page.screenshot({ path: join(out, `run-${String(i).padStart(2, '0')}.png`) });
}
writeFileSync(join(out, 'series.json'), JSON.stringify(rows));

// ---- what the numbers say ----
const along = (r) => [Math.sin(r.facing), Math.cos(r.facing)];
for (const part of ['start', 'run']) {
  const R = rows.filter((r) => r.part === part);
  if (R.length < 4) continue;
  console.log(`\n== the ${part} (${R.length} frames) ==`);
  if (part === 'start') console.log(R.filter((_, i) => i % 6 === 0).map((r) => `${r.t.toFixed(2)} s ${r.state.padEnd(5)} ${r.speed.toFixed(2)} m/s, gaining ${r.acc.toFixed(1)} m/s2, trunk forward ${(r.pitch * 57.3).toFixed(0)} deg more, the run ${(r.taken * 100).toFixed(0)}% in, strides ${(r.w * 100).toFixed(0)}% long at ${(r.rate * 100).toFixed(0)}% pace, let down ${(r.sink * 100).toFixed(0)} cm`).join('\n'));
  // hips: height, and how sharply their vertical speed changes
  const hy = R.map((r) => r.hips[1]);
  const vy = hy.slice(1).map((y, i) => (y - hy[i]) * 60);
  const jolt = vy.slice(1).map((v, i) => Math.abs(v - vy[i]));
  const worst = jolt.indexOf(Math.max(...jolt));
  console.log(`hips: between ${Math.min(...hy).toFixed(3)} and ${Math.max(...hy).toFixed(3)} m high; sharpest change of vertical speed in one frame ${Math.max(...jolt).toFixed(2)} m/s (at ${R[worst + 1].t.toFixed(2)} s)`);
  // hips over the floor: is the body's own pace even, frame to frame?
  const hv = R.slice(1).map((r, i) => Math.hypot(r.hips[0] - R[i].hips[0], r.hips[2] - R[i].hips[2]) * 60);
  if (part === 'run') console.log(`hips over the floor: ${Math.min(...hv).toFixed(2)} to ${Math.max(...hv).toFixed(2)} m/s within the stride (the figure itself is moved at ${R[0].speed.toFixed(2)} m/s)`);
  // feet: while one is on the floor, how fast is it moving over the floor along the line of travel?
  for (const foot of ['lt', 'rt']) {
    const floor = Math.min(...R.map((r) => r[foot][1]));
    let sum = 0, n = 0, travel = 0, worstSlide = 0;
    const spans = [];
    let open = null;
    for (let i = 1; i < R.length; i++) {
      const a = R[i - 1], b = R[i];
      const down = b[foot][1] < floor + 0.03 && a[foot][1] < floor + 0.03 && Math.abs(b[foot][1] - a[foot][1]) * 60 < 0.5;
      if (down) {
        const [fx, fz] = along(b);
        const v = ((b[foot][0] - a[foot][0]) * fx + (b[foot][2] - a[foot][2]) * fz) * 60;
        sum += v; n++; travel += b.speed / 60; worstSlide = Math.max(worstSlide, Math.abs(v));
        if (open === null) open = b.t;
      } else if (open !== null) { spans.push(`${open.toFixed(2)}-${a.t.toFixed(2)}`); open = null; }
    }
    if (open !== null) spans.push(`${open.toFixed(2)}-${R[R.length - 1].t.toFixed(2)}`);
    if (n) console.log(`${foot === 'lt' ? 'left' : 'right'} foot: on the floor ${n} frames (${spans.join(', ')} s); there it moves ${sum / n >= 0 ? 'forward' : 'backward'} at ${Math.abs(sum / n).toFixed(2)} m/s on average (worst ${worstSlide.toFixed(2)}), sliding ${Math.abs(sum / 60).toFixed(2)} m while the body went ${travel.toFixed(2)} m; lowest point ${floor.toFixed(3)} m`);
    else console.log(`${foot === 'lt' ? 'left' : 'right'} foot: never settled on the floor (lowest ${floor.toFixed(3)} m)`);
  }
  if (part === 'run') {
    // frames in which neither foot moved against the hips: the pose stood still while the figure was carried on
    let held = 0;
    for (let i = 1; i < R.length; i++) {
      const a = R[i - 1], b = R[i];
      const rel = (k) => Math.hypot(b[k][0] - b.hips[0] - (a[k][0] - a.hips[0]), b[k][1] - b.hips[1] - (a[k][1] - a.hips[1]), b[k][2] - b.hips[2] - (a[k][2] - a.hips[2])) * 60;
      if (rel('lt') < 0.4 && rel('rt') < 0.4) held++;
    }
    console.log(`frames in which its legs did not move at all: ${held} of ${R.length - 1}`);
    const cyc = R.map((r) => r.phase);
    let wraps = 0;
    for (let i = 1; i < cyc.length; i++) if (cyc[i] < cyc[i - 1]) wraps++;
    console.log(`strides: ${(R[0].rate / R[0].cycle).toFixed(2)} cycles a second (${(2 * R[0].rate / R[0].cycle).toFixed(1)} steps a second), each step ${(R[0].speed / (2 * R[0].rate / R[0].cycle)).toFixed(2)} m; lift correction between ${Math.min(...R.map((r) => r.lift)).toFixed(3)} and ${Math.max(...R.map((r) => r.lift)).toFixed(3)} m`);
  }
}
console.log(problems.length ? `page errors: ${problems.join('; ')}` : '\nno page errors');
await browser.close();
server.close();
