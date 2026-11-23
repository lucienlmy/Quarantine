// Runs the built page headless and muted, in real time, and reports what the sound does: that the files load, that
// steps fire as the feet move, and how loud the output is standing still, walking the corridor and in the stairwell.
// It measures; it cannot listen.   node tools/sound-check.mjs
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', process.env.DIST ?? 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg' };
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 300)));
await page.goto(`http://127.0.0.1:${server.address().port}/?dpr=1&ss=1`);
await page.waitForFunction(() => window.__sw?.ready && window.__sw.audio.ready, null, { timeout: 60000 });
console.log('sound files loaded; context', await page.evaluate(() => (window.__sw.audio.resume(), window.__sw.audio.ctx.state)));
const db = (v) => (20 * Math.log10(Math.max(v, 1e-6))).toFixed(1);
const trial = process.argv.includes('--makeup') ? process.argv[process.argv.indexOf('--makeup') + 1].split(',').map(Number) : [null];
// each leg: where to stand, which way to face, whether to walk, for how long
const legs = [
  ['standing in the corridor', 1.3, 0, -0.1, -90, null, 4],
  ['walking down the middle of the corridor', 1.3, 0, 0.0, -90, 'KeyW', 6],
  ['walking along the corridor wall (rubble)', 1.3, 0, -0.85, -90, 'KeyW', 6],
  ['hurrying down the corridor', 1.3, 0, 0.0, -90, 'ShiftLeft', 3],
  ['standing in the stair hall', 16.5, 0, 0.5, -90, null, 4],
  ['up the first flight', 15.3, 0, -2.4, -90, 'KeyW', 3.5],
  ['standing in the dark room', 9.2, 0, 3.0, 180, null, 4],
];
for (const makeup of trial) {
if (makeup !== null) { await page.evaluate((g) => { window.__sw.audio.makeup.gain.value = g; }, makeup); console.log('--- makeup', makeup); }
for (const [name, x, y, z, yaw, key, seconds] of makeup === null ? legs : legs.slice(0, 3).map((l) => [...l.slice(0, 6), 3.5])) {
  const got = await page.evaluate(
    async ({ x, y, z, yaw, key, seconds }) => {
      const { rig, audio } = window.__sw;
      rig.pos.set(x, y, z);
      rig.vel.set(0, 0, 0);
      rig.yaw = (yaw * Math.PI) / 180;
      rig.keys.clear();
      await new Promise((r) => setTimeout(r, 700));
      const before = audio.steps;
      if (key) rig.keys.add('KeyW');
      if (key === 'ShiftLeft') rig.keys.add('ShiftLeft');
      const levels = [];
      const peaks = [];
      const t0 = performance.now();
      while (performance.now() - t0 < seconds * 1000) {
        await new Promise((r) => setTimeout(r, 50));
        const l = audio.level();
        levels.push(l.rms);
        peaks.push(l.peak);
      }
      rig.keys.clear();
      levels.sort((a, b) => a - b);
      return { steps: audio.steps - before, quiet: levels[Math.floor(levels.length * 0.1)], usual: levels[Math.floor(levels.length * 0.5)], loud: levels[Math.floor(levels.length * 0.95)], peak: Math.max(...peaks), clipped: peaks.filter((p) => p > 0.77).length / peaks.length, at: [rig.pos.x, rig.pos.y, rig.pos.z].map((n) => Math.round(n * 10) / 10) };
    },
    { x, y, z, yaw, key, seconds },
  );
  console.log(`${name}: ${got.steps} steps; level quiet ${db(got.quiet)} dB, usual ${db(got.usual)} dB, loud ${db(got.loud)} dB, peak ${db(got.peak)} dB; near the ceiling ${(got.clipped * 100).toFixed(0)}% of the time; ended at ${got.at}`);
}
}
// three shots in the corridor, as the microphone has them
const shots = await page.evaluate(async () => {
  const { rig, vm, audio } = window.__sw;
  rig.keys.clear(); rig.pos.set(6.3, 0, 0); rig.vel.set(0, 0, 0); rig.yaw = -Math.PI / 2;
  await new Promise((r) => setTimeout(r, 600));
  const before = audio.level().rms;
  const peaks = [], levels = [];
  for (let i = 0; i < 3; i++) {
    vm.fire();
    for (let k = 0; k < 9; k++) { await new Promise((r) => setTimeout(r, 45)); const l = audio.level(); peaks.push(l.peak); levels.push(l.rms); }
  }
  const after = [];
  for (let k = 0; k < 30; k++) { await new Promise((r) => setTimeout(r, 50)); after.push(audio.level().rms); }
  return { fired: audio.shots ?? 0, before, peak: Math.max(...peaks), loud: Math.max(...levels), dip: Math.min(...after.slice(0, 8)), end: after[after.length - 1] };
});
console.log(`three shots: ${shots.fired} heard; peak ${db(shots.peak)} dB, loudest stretch ${db(shots.loud)} dB; the room before ${db(shots.before)} dB, just after ${db(shots.dip)} dB, a second and a half later ${db(shots.end)} dB`);
if (problems.length) console.log('problems:\n' + [...new Set(problems)].slice(0, 6).join('\n'));
await browser.close();
server.close();
