// Creatures killed in the game and how their bodies fall, headless and muted. One at a time: a sprinter shot as it
// runs, a runner shot in the head, one shot while it is on you, a crawler, and one running on hands and feet. For
// each, from the round that kills it, every tenth of a second for four seconds:
//   how high its hips and its head are, how fast the fastest part of it is going, how far the body has travelled, how
//   far each knee and elbow is folded (0 straight; a knee folds to about 140 degrees and never the other way), and
//   whether any of it has gone under the floor. Then whether it came to rest, and lying down.
// Writes a strip of pictures of each fall.
//   node tools/ragdoll-check.mjs [out folder]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/ragdoll');
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg', '.wasm': 'application/wasm' };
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
page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 300)));
await page.goto(`http://127.0.0.1:${server.address().port}/?game&step&dpr=1&shutter=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
console.log(`the building given to the physics: ${await page.evaluate(() => window.__sw.vm.zombies.dolls?.triangles ?? 'NO RAGDOLLS')} triangles`);
const cases = [
  ['a sprinter, shot in the body as it runs', 'sprint', 'run', false],
  ['a runner, shot in the head as it runs', 'zombie run', 'run', true],
  ['one that is on you, shot in the body', 'zombie running', 'attack', false],
  ['a low crawler, shot as it crawls', 'low crawl', 'run', false],
  ['one running on hands and feet, shot in the head', 'running crawl', 'run', true],
];
for (const [label, way, when, head] of cases) {
  const tag = way.replace(/\W+/g, '-') + (head ? '-head' : '') + (when === 'attack' ? '-on-you' : '');
  const killed = await page.evaluate(({ way, when, head }) => {
    const { vm, rig, game, tick, THREE, camera } = window.__sw;
    window.__sw.again();
    game.pause = 1e6;
    for (let i = 0; i < 5; i++) tick(1 / 60);
    let z = null;
    for (let n = 0; n < 50 && !z; n++) z = vm.zombies.spawn(way);
    if (!z) return null;
    window.__z = z;
    for (let f = 0; f < 60 * 40; f++) {
      game.hurt = 0;
      const p = z.hips.getWorldPosition(new THREE.Vector3());
      rig.yaw = Math.atan2(-(p.x - rig.pos.x), -(p.z - rig.pos.z));
      rig.pitch = Math.atan2(p.y - camera.position.y, Math.max(0.5, Math.hypot(p.x - camera.position.x, p.z - camera.position.z))) / 0.72;
      tick(1 / 60);
      const far = p.distanceTo(camera.position);
      if (when === 'attack' ? z.state === 'attack' : z.state === 'chase' && far < (way.includes('crawl') && way !== 'running crawl' ? 3.2 : 4.8)) break;
    }
    const was = { state: z.state, speed: z.speed, hips: z.hips.getWorldPosition(new THREE.Vector3()).toArray() };
    for (let n = 0; n < 4 && z.state !== 'dead'; n++) {
      const p = (head ? z.head : z.hips).getWorldPosition(new THREE.Vector3());
      const from = camera.position.clone();
      const dir = p.sub(from).normalize();
      z.hp = head ? z.hp : 1; // (the round that kills, whichever round this is)
      vm.shots.fire(from.clone().addScaledVector(dir, 0.4), dir, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
    }
    return { ...was, dead: z.state === 'dead', limp: !!z.doll };
  }, { way, when, head });
  if (!killed) { console.log(`${label}: nowhere to put it`); continue; }
  const rows = [];
  for (let k = 0; k < 40; k++) {
    const r = await page.evaluate(() => {
      const { tick, THREE, renderer, vm } = window.__sw;
      for (let i = 0; i < 6; i++) tick(1 / 60);
      renderer.getContext().finish();
      const z = window.__z;
      const at = (n) => z.model.getObjectByName(`mixamorig${n}`).getWorldPosition(new THREE.Vector3());
      const fold = (a, b, c) => { const u = at(b).sub(at(a)).normalize(), w = at(c).sub(at(b)).normalize(); return Math.acos(Math.max(-1, Math.min(1, u.dot(w)))) * 57.3; };
      const d = z.doll;
      const fastest = d && !d.done ? Math.max(...d.parts.map((p) => { const v = p.body.linvel(); return Math.hypot(v.x, v.y, v.z); })) : 0;
      const lowest = Math.min(...['Hips', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg'].map((n) => at(n).y));
      return { began: d?.began ? Object.fromEntries(Object.entries(d.began()).map(([k, v]) => [k, v.map((x) => Math.round(x * 57.3))])) : {}, most: d ? Object.fromEntries(Object.entries(d.most).map(([k, v]) => [k, v.map((x) => Math.round(x * 57.3))])) : {}, hips: at('Hips').toArray(), head: at('Head').y, fastest, lowest, done: !!d?.done, knees: [fold('LeftUpLeg', 'LeftLeg', 'LeftFoot'), fold('RightUpLeg', 'RightLeg', 'RightFoot')], elbows: [fold('LeftArm', 'LeftForeArm', 'LeftHand'), fold('RightArm', 'RightForeArm', 'RightHand')] };
    });
    rows.push(r);
    if (k < 21 && k % 1 === 0) await page.screenshot({ path: join(out, `${tag}-${String(k).padStart(2, '0')}.png`), clip: { x: 290, y: 110, width: 700, height: 525 } });
  }
  const last = rows[rows.length - 1];
  const went = Math.hypot(last.hips[0] - killed.hips[0], last.hips[2] - killed.hips[2]);
  const rest = rows.findIndex((r) => r.done || r.fastest < 0.05);
  const knees = rows.flatMap((r) => r.knees), elbows = rows.flatMap((r) => r.elbows);
  console.log(`\n${label} (${killed.state}, ${killed.speed.toFixed(1)} m/s; ${killed.dead ? (killed.limp ? 'went limp' : 'DIED BY A RECORDING') : 'NOT KILLED'})`);
  console.log(`  hips  ${rows.filter((_, i) => i % 2 === 0).slice(0, 14).map((r) => r.hips[1].toFixed(2)).join(' ')}`);
  console.log(`  head  ${rows.filter((_, i) => i % 2 === 0).slice(0, 14).map((r) => r.head.toFixed(2)).join(' ')}`);
  console.log(`  the body went ${went.toFixed(1)} m on; ${rest >= 0 ? `at rest after ${((rest + 1) / 10).toFixed(1)} s` : 'STILL MOVING after 4 s'}; it ends with its hips ${last.hips[1].toFixed(2)} m and its head ${last.head.toFixed(2)} m up${last.hips[1] > 0.45 ? ' (NOT LYING DOWN)' : ''}; lowest any part got: ${Math.min(...rows.map((r) => r.lowest)).toFixed(2)} m${Math.min(...rows.map((r) => r.lowest)) < -0.15 ? ' (UNDER THE FLOOR)' : ''}`);
  const most = last.most;
  console.log(`  at death, from the middle of its range / twisted (deg): ${Object.entries(rows[0].began).map(([k, v]) => `${k} ${v.join('/')}`).join(', ')}`);
  console.log(`  furthest from the middle of its range / most twisted (deg): neck ${most.head?.join(' / ')} (may: 46 / 52), waist ${most.chest?.join(' / ')} (43 / 32), shoulders ${Math.max(most.armL?.[0] ?? 0, most.armR?.[0] ?? 0)} / ${Math.max(most.armL?.[1] ?? 0, most.armR?.[1] ?? 0)} (103 / 74), hips ${Math.max(most.thighL?.[0] ?? 0, most.thighR?.[0] ?? 0)} / ${Math.max(most.thighL?.[1] ?? 0, most.thighR?.[1] ?? 0)} (77 / 43)`);
  console.log(`  knees folded between ${Math.min(...knees).toFixed(0)} and ${Math.max(...knees).toFixed(0)} deg, elbows between ${Math.min(...elbows).toFixed(0)} and ${Math.max(...elbows).toFixed(0)} deg; fastest any part went ${Math.max(...rows.map((r) => r.fastest)).toFixed(1)} m/s`);
}
// (and a body stood up again after lying limp: is it whole?)
const again = await page.evaluate(() => {
  const { vm, tick, THREE, game } = window.__sw;
  const z = window.__z;
  const before = z.model.getObjectByName('mixamorigLeftLeg').position.clone();
  window.__sw.again();
  game.pause = 1e6;
  let s = null;
  for (let n = 0; n < 50 && !s; n++) s = vm.zombies.spawn('zombie run');
  for (let i = 0; i < 30; i++) tick(1 / 60);
  const all = vm.zombies.all.filter((o) => o.state !== 'gone');
  const o = all[0];
  const hips = o.hips.getWorldPosition(new THREE.Vector3()).y, head = o.head.getWorldPosition(new THREE.Vector3()).y;
  return { limp: all.some((x) => x.doll), live: vm.zombies.dolls.live.size, hips, head, state: o.state };
});
console.log(`\nstarted over and one put in again: ${again.state}, hips ${again.hips.toFixed(2)} m and head ${again.head.toFixed(2)} m up, ${again.live} limp bodies left in the physics${again.head < 1.2 ? ' (NOT STANDING RIGHT)' : ''}`);
await browser.close();
server.close();
execFileSync('python', ['-I', '-c', `
from PIL import Image
import sys, os, glob
out = sys.argv[1]
tags = sorted(set(os.path.basename(f).rsplit('-', 1)[0] for f in glob.glob(os.path.join(out, '*-[0-9][0-9].png'))))
for tag in tags:
    files = sorted(glob.glob(os.path.join(out, tag + '-[0-9][0-9].png')))[:21]
    w, h, cols = 400, 300, 7
    page = Image.new('RGB', (cols * w, ((len(files) + cols - 1) // cols) * h))
    for i, f in enumerate(files):
        page.paste(Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS).point(lambda v: min(255, int(v * 1.7))), ((i % cols) * w, (i // cols) * h))
    page.save(os.path.join(out, 'sheet-' + tag + '.jpg'), quality=86)
    for f in files: os.remove(f)
print('sheets:', ', '.join(tags))
`, out], { stdio: 'inherit' });
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
