// The camera's own noises and how the creatures are heard, headless and muted (the sound still runs, unheard).
//   1. In the place by night, in real time: the wind over the microphone standing still, swinging the camera left and
//      right, and running; the knocks in the microphone walking and running; and what a blow does (muffled, clearing).
//   2. In the game: one put in out of sight. How its noise reaches you while it is hidden (round by which way, how far,
//      how dulled, from which side against where it really is), and once it is in plain sight.
//   node tools/camera-sound-check.mjs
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
const problems = [];
const open = async (query) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 300)));
  await page.goto(`http://127.0.0.1:${server.address().port}/?${query}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
  await page.mouse.click(320, 180);
  return page;
};

// ---- 1. the camera's own noises ----
let page = await open('night&dpr=0.5&shutter=1');
await page.waitForFunction(() => window.__sw.audio.ready && window.__sw.audio.running, null, { timeout: 30000 });
const during = (label, secs, each) => page.evaluate(async ({ secs, each }) => {
  const { audio, rig } = window.__sw;
  const fn = new Function('rig', 'dt', each);
  const got = { wind: [], side: [], rms: [], cover: [] };
  const bumps0 = audio.bumps ?? 0;
  const t0 = performance.now();
  let last = t0;
  await new Promise((done) => {
    const step = () => {
      const now = performance.now();
      fn(rig, (now - last) / 1000);
      last = now;
      got.wind.push(audio.wind.amount); got.side.push(audio.wind.side); got.rms.push(audio.level().rms); got.cover.push(audio.cover ?? 0);
      if (now - t0 > secs * 1000) return done();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  return { wind: mean(got.wind), most: Math.max(...got.wind), side: mean(got.side), rms: mean(got.rms), bumps: (audio.bumps ?? 0) - bumps0, cover: got.cover[got.cover.length - 1] };
}, { secs, each }).then((r) => console.log(`  ${label}: wind ${r.wind.toFixed(2)} on average, ${r.most.toFixed(2)} at most, on the ${r.side < -0.15 ? 'left' : r.side > 0.15 ? 'right' : 'neither side'} (${r.side.toFixed(2)}); level ${r.rms.toFixed(4)}; knocks in the microphone ${r.bumps}`));
console.log('1. the camera\'s own noises (in the corridor, by night)');
await during('standing still', 2, '');
await during('swinging the camera to the left, fast', 1.2, 'rig.yaw += 5 * dt;');
await during('standing still again', 1.2, '');
await during('swinging it to the right, fast', 1.2, 'rig.yaw -= 5 * dt;');
await during('turning slowly (as when looking about)', 1.5, 'rig.yaw += 0.6 * dt;');
await page.evaluate(() => { window.__sw.rig.yaw = -Math.PI / 2; });
await during('walking down the corridor', 3, 'rig.keys.add("KeyW");');
await during('running down it', 2.5, 'rig.keys.add("KeyW"); rig.keys.add("ShiftLeft");');
await page.evaluate(() => window.__sw.rig.keys.clear());
const blow = await page.evaluate(async () => {
  const { audio } = window.__sw;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const before = audio.cover ?? 0;
  audio.knock(1);
  await wait(120);
  const at = audio.cover;
  await wait(500);
  const half = audio.cover;
  await wait(900);
  return { before, at, half, after: audio.cover };
});
console.log(`  a blow: covered ${blow.before.toFixed(2)} before, ${blow.at.toFixed(2)} just after (the top of the sound cut to ${(6400 * 0.1 ** blow.at).toFixed(0)} Hz from 6400), ${blow.half.toFixed(2)} half a second on, ${blow.after.toFixed(2)} a second and a half on`);
await page.close();

// ---- 2. how one of them is heard ----
console.log('2. how one of them is heard (the game, you at the start of the corridor)');
page = await open('game&step&dpr=0.5&shutter=1');
for (const way of ['zombie run', 'low crawl', 'sprint']) {
  const r = await page.evaluate((way) => {
    const { vm, rig, game, tick, audio } = window.__sw;
    window.__sw.again();
    game.pause = 1e6;
    for (let i = 0; i < 5; i++) tick(1 / 60);
    let z = null;
    for (let n = 0; n < 50 && !z; n++) z = vm.zombies.spawn(way);
    if (!z) return null;
    const deg = (x, zz) => (Math.atan2(x - rig.pos.x, zz - rig.pos.z) * 57.3);
    const rows = [];
    let was = 'none', dulled0 = audio.dulled ?? 0, heard0 = audio.heard ?? 0;
    for (let f = 0; f < 60 * 30 && z.state !== 'attack'; f++) {
      game.hurt = 0;
      tick(1 / 60);
      z.hearAt = undefined;
      const h = vm.zombies.hear(z);
      const p = z.group.position;
      const straight = Math.hypot(p.x - rig.pos.x, p.z - rig.pos.z);
      const key = h ? `hidden-${h.corners}-${h.wall}` : 'seen';
      if (key !== was) {
        was = key;
        rows.push(h
          ? `${(f / 60).toFixed(1)} s: hidden, ${straight.toFixed(1)} m off in a straight line. Heard round ${h.corners} corner${h.corners > 1 ? 's' : ''}, ${h.by.toFixed(1)} m by that way, its top cut at ${h.dull} Hz, from ${Math.abs(deg(h.x, h.z) - deg(p.x, p.z)).toFixed(0)} deg round from where it really is${h.wall ? '; and through the wall, dull, from where it is' : ''}`
          : `${(f / 60).toFixed(1)} s: in plain sight at ${straight.toFixed(1)} m: heard straight, as it is`);
      }
    }
    return { rows, dulled: (audio.dulled ?? 0) - dulled0, heard: (audio.heard ?? 0) - heard0 };
  }, way);
  if (!r) { console.log(`  ${way}: nowhere to put it`); continue; }
  console.log(`  ${way}:`);
  for (const row of r.rows.slice(0, 7)) console.log(`    ${row}`);
  console.log(`    of ${r.heard} noises it made on its way, ${r.dulled} came dulled (round a corner or through a wall)`);
}
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
await browser.close();
server.close();
