// The heavy one's footfalls, measured headless and muted (it measures; it cannot listen).
//   1. How loud one of his footfalls comes out of the camera's microphone at 10, 6, 3 and 1.5 m down the corridor, as
//      it was (the others' feet, slowed) and as it is (his own tread, and the knock through the floor), beside one of
//      your own running steps, a pale one's foot, a blow and a shot.
//   2. In play: he comes at you down the corridor from 11 m. How often a foot comes down, and at each one how far off
//      he was, how much of it the floor gave you, and how far the camera tipped.
//   node tools/tread-check.mjs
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
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const NL = String.fromCharCode(10);
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&game&night&drops=0${process.argv[2] ? '&' + process.argv[2] : ''}`);
await page.waitForFunction(() => window.__sw?.ready && window.__sw.audio.ready, null, { timeout: 180000 });
console.log('context', await page.evaluate(() => (window.__sw.audio.resume(), window.__sw.audio.ctx.state)));

const loud = await page.evaluate(async () => {
  const { rig, vm, tick, game, doors, audio } = window.__sw;
  const lines = [];
  const db = (v) => (20 * Math.log10(Math.max(v, 1e-6))).toFixed(0).padStart(4);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__sw.again();
  doors.reset(true);
  game.pause = 1e9;
  rig.pos.set(2.5, 0, 0.1);
  rig.yaw = -Math.PI / 2;
  for (let i = 0; i < 30; i++) { game.pause = 1e9; game.hurt = 0; tick(1 / 60); }
  await sleep(1500);
  /** What one sound does to what comes out: its loudest 43 ms and its peak, over three goes. */
  const heard = async (make) => {
    let rms = 0, peak = 0;
    for (let k = 0; k < 3; k++) {
      await sleep(1100);
      make();
      let r = 0, p = 0;
      for (let i = 0; i < 28; i++) { await sleep(15); const l = audio.level(); r = Math.max(r, l.rms); p = Math.max(p, l.peak); }
      rms += r / 3; peak = Math.max(peak, p);
    }
    return `${db(rms)} dB, peak ${peak.toFixed(2)}`;
  };
  let still = 0;
  for (let i = 0; i < 20; i++) { await sleep(40); still += audio.level().rms / 20; }
  lines.push(`standing still, nothing happening: ${db(still)} dB`);
  lines.push(`one of your own running steps:    ${await heard(() => rig.footfall(0.5))}`);
  lines.push(`a blow taken (the knock):         ${await heard(() => audio.knock(1))}`);
  const felt = (d) => { const near = Math.max(0, Math.min(1, 1 - (d - 1.5) / 9.5)); return near * near; };
  for (const d of [10, 6, 3, 1.5]) {
    const x = rig.pos.x + d, z = rig.pos.z;
    lines.push(`at ${String(d).padStart(4)} m: a pale one's running foot ${await heard(() => audio.at('feet', x, 0.05, z, 0.69, { ref: 2.2 }))}`
      + ` | his as it was ${await heard(() => audio.at('feet', x, 0.05, z, 0.82, { rate: 0.7, ref: 2.2 }))}`
      + ` | his tread ${await heard(() => audio.at('tread', x, 0.05, z, 1.15, { ref: 3.2 }))}`
      + ` | with the floor (${felt(d).toFixed(2)}) ${await heard(() => { audio.at('tread', x, 0.05, z, 1.15, { ref: 3.2 }); audio.thud(felt(d)); })}`);
  }
  lines.push(`a shot:                           ${await heard(() => vm.fire())}`);
  return lines;
});
console.log(loud.join(NL));

const play = await page.evaluate(() => {
  const { rig, vm, tick, game, doors, audio } = window.__sw;
  const zs = vm.zombies, lines = [];
  window.__sw.again();
  doors.reset(true);
  game.pause = 1e9;
  game.wave = 3;
  rig.pos.set(2.5, 0, 0.1);
  rig.yaw = -Math.PI / 2;
  const home = rig.pos.clone();
  let one = null;
  for (let f = 0; f < 240 && !one; f++) { if (zs.spawn('lumber')) one = zs.all.find((o) => o.who === 'heavy' && o.state !== 'gone' && o.state !== 'dead'); game.pause = 1e9; game.hurt = 0; tick(1 / 60); }
  if (!one) return ['he could not be put in'];
  one.group.position.set(13.5, 0, 0.1);
  const falls = [];
  const shake = rig.shake;
  let t = 0;
  rig.shake = (level) => { falls.push({ t, off: Math.hypot(one.group.position.x - rig.pos.x, one.group.position.z - rig.pos.z), level, tip: 0 }); shake(level); };
  for (let f = 0; f < 60 * 14; f++) {
    game.pause = 1e9; game.hurt = 0;
    rig.pos.copy(home);
    tick(1 / 60);
    t += 1 / 60;
    if (falls.length) falls[falls.length - 1].tip = Math.max(falls[falls.length - 1].tip, Math.abs(rig.quake));
    if (Math.hypot(one.group.position.x - rig.pos.x, one.group.position.z - rig.pos.z) < 1.2) break;
  }
  if (falls.length < 3) return [`only ${falls.length} footfalls`];
  const span = falls[falls.length - 1].t - falls[0].t;
  lines.push(`${falls.length} footfalls in ${span.toFixed(1)} s: one every ${(span / (falls.length - 1)).toFixed(2)} s (${((falls.length - 1) / span).toFixed(1)} a second), his tread heard ${audio.groups?.tread ?? 0} times, the floor ${audio.thuds ?? 0}`);
  const deg = (r) => (r * 180) / Math.PI;
  for (const at of [10, 8, 6, 4, 3, 2, 1.3]) {
    const f = falls.reduce((a, b) => (Math.abs(b.off - at) < Math.abs(a.off - at) ? b : a));
    lines.push(`  at ${f.off.toFixed(1).padStart(4)} m: the floor gives ${(f.level * 100).toFixed(0).padStart(3)}%, the camera tips ${deg(f.tip).toFixed(2)} degrees (${(Math.tan(f.tip) / Math.tan((window.__sw.camera.fov * Math.PI) / 360) * 540).toFixed(1)} pixels of a 1080-high picture)`);
  }
  const most = Math.max(...falls.map((f) => f.tip));
  lines.push(`the most the camera tipped at any footfall: ${deg(most).toFixed(2)} degrees`);
  return lines;
});
console.log(play.join(NL));
console.log(errors.length ? [...new Set(errors)].join(NL) : 'no page errors');
await browser.close();
server.close();
