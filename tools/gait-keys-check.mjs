// The number keys that change how the subjects come at you: presses each in turn in the running page (as a player
// would, mid-encounter), sets you walking so the encounter starts, and says what the line under the stamp read, what
// the first subject did and whether anything went wrong.
//   node tools/gait-keys-check.mjs [query, e.g. "night&cast=pale"]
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
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&zombies&${process.argv[2] ?? 'night&cast=pale'}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
let bad = 0;
for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '0', '0', '0', '3']) {
  await page.keyboard.press(`Digit${key}`);
  const r = await page.evaluate(() => {
    const { vm, rig } = window.__sw;
    const z = vm.zombies.all[0];
    window.__sw.tick(1 / 60);
    const said = document.getElementById('stage').textContent;
    const began = [z.group.position.x, z.group.position.z].map((v) => v.toFixed(1)).join(', ');
    rig.pos.x += 1.4; // you set off
    let top = 0, t = 0;
    let crept = 0;
    for (; t < 60 && z.state !== 'attack'; t += 1 / 60) { window.__sw.tick(1 / 60); top = Math.max(top, z.speed); if (z.state === 'creep') crept += 1 / 60; }
    return { said, state: z.state, t, top, from: began, legs: z.style.legs, floats: z.float, name: z.style.name, crept };
  });
  const ok = r.state === 'attack';
  if (!ok) bad++;
  console.log(`key ${key}: "${r.said}" -> ${r.name} (legs ${r.legs}), waiting at (${r.from}); ${ok ? `on you in ${r.t.toFixed(1)} s` : `NOT on you after ${r.t.toFixed(1)} s (${r.state})`}, top speed ${r.top.toFixed(1)} m/s${r.crept ? `, ${r.crept.toFixed(1)} s of it coming slowly` : ''}, let down ${(r.floats * 100).toFixed(0)} cm`);
}
console.log(bad ? `${bad} key(s) went wrong` : 'every key changed the run and it reached you');
console.log(problems.length ? `page errors: ${problems.join('; ')}` : 'no page errors');
await browser.close();
server.close();
