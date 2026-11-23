// A shot fired in different places (headless, muted): what the place round the muzzle was found to be and what the
// shot was made of there. In a side room, in the corridor looking each way, at its end, in the hall, and step by step
// through a doorway, to see that it changes by degrees.
//   node tools/shot-space-check.mjs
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
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 300)));
await page.goto(`http://127.0.0.1:${server.address().port}/?night&step&dpr=0.5&shutter=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
await page.mouse.click(320, 180);
await page.waitForFunction(() => window.__sw.audio.ready && window.__sw.audio.running, null, { timeout: 30000 });
const fire = (x, z, yaw) => page.evaluate(({ x, z, yaw }) => {
  const { rig, audio, tick, vm } = window.__sw;
  rig.pos.set(x, 0, z);
  rig.yaw = (yaw * Math.PI) / 180;
  rig.pitch = 0;
  for (let i = 0; i < 20; i++) tick(1 / 60);
  audio.lastShot = null;
  vm.refill();
  vm.fire();
  return audio.lastShot;
}, { x, z, yaw });
const say = (label, s) => console.log(s
  ? `  ${label}: furthest wall ${s.far.toFixed(1)} m, ceiling ${s.up.toFixed(1)} m, walls on average ${s.mean.toFixed(1)} m off, ${Math.round(s.open * 100)}% open. Shut in ${s.tight.toFixed(2)}, room for a tail ${s.roomy.toFixed(2)}; the walls answer after ${s.walls.map((w) => (w * 1000).toFixed(0)).join(', ')} ms; ${s.slap ? `the far end after ${(s.slap * 1000).toFixed(0)} ms` : 'no far end to answer'}`
  : `  ${label}: NOTHING MEASURED`);
console.log('a shot fired in each place');
say('in side room B', await fire(9.5, 3.2, 0));
say('in side room A', await fire(5.6, 3.0, 0));
say('in the corridor, a third of the way down, looking along it', await fire(4.5, 0.1, -90));
say('the same spot, looking at the wall', await fire(4.5, 0.1, 0));
say('at the far end of the corridor, looking back up it', await fire(12.8, 0, 90));
say('in the hall, at the foot of the stairs', await fire(15.2, -2.0, -90));
say('in the middle of the hall', await fire(16.8, 0.4, 0));
console.log('step by step from the corridor into side room B (a quarter of a metre at a time)');
const walk = [];
for (let z = 0.2; z <= 3.21; z += 0.25) walk.push([z, await fire(9.1, z, 180)]);
console.log('  shut in:        ' + walk.map(([, s]) => s.tight.toFixed(2)).join(' '));
console.log('  room for tail:  ' + walk.map(([, s]) => s.roomy.toFixed(2)).join(' '));
console.log('  far end (ms):   ' + walk.map(([, s]) => (s.slap * 1000).toFixed(0).padStart(4)).join(' '));
const jumps = walk.slice(1).map(([, s], i) => Math.abs(s.tight - walk[i][1].tight));
console.log(`  the biggest change in "shut in" from one step to the next: ${Math.max(...jumps).toFixed(2)}`);
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
await browser.close();
server.close();
