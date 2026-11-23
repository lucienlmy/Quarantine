// What tells you a round has landed and what tells you that you are hurt, headless and muted (the game, by night).
//   1. A runner shot in the chest, then in the head: which part the round is said to have gone into, the wounds left on
//      it, what the cross at the middle of the picture showed, blood left on the wall, the sounds made. Pictures.
//   2. One left to reach you: at each blow, the red in the picture (how much, from which side, how much stays), your
//      cry, and your heart. Pictures.
//   3. A crawler left to reach you: how far its hips and its head are from your feet when it bites. A picture, looking
//      down.
//   node tools/feedback-check.mjs [out folder]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/feedback');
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
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 300)));
await page.goto(`http://127.0.0.1:${server.address().port}/?game&step&dpr=1&shutter=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
await page.mouse.click(640, 360);
await page.waitForFunction(() => window.__sw.audio.ready && window.__sw.audio.running, null, { timeout: 30000 });
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
const put = (way, near) => page.evaluate(({ way, near }) => {
  const { vm, rig, game, tick, THREE, camera } = window.__sw;
  window.__sw.again();
  game.pause = 1e6;
  for (let i = 0; i < 5; i++) tick(1 / 60);
  let z = null;
  for (let n = 0; n < 50 && !z; n++) z = vm.zombies.spawn(way);
  window.__z = z;
  if (!z) return false;
  for (let f = 0; f < 60 * 60; f++) {
    game.hurt = 0;
    const p = z.hips.getWorldPosition(new THREE.Vector3());
    rig.yaw = Math.atan2(-(p.x - rig.pos.x), -(p.z - rig.pos.z));
    tick(1 / 60);
    if (near === 'on you' ? z.state === 'attack' : z.state === 'chase' && p.distanceTo(camera.position) < near) break;
  }
  return true;
}, { way, near });

// ---- 1. rounds landing ----
console.log('1. rounds landing on a runner');
await put('zombie run', 3.6);
const fire = (where) => page.evaluate((where) => {
  const { vm, THREE, camera, audio } = window.__sw;
  const z = window.__z;
  const bone = (n) => z.model.getObjectByName(`mixamorig${n}`).getWorldPosition(new THREE.Vector3());
  const at = where === 'head' ? bone('Head').add(new THREE.Vector3(0, 0.07, 0)) : where === 'thigh' ? bone('LeftUpLeg').lerp(bone('LeftLeg'), 0.5) : where === 'forearm' ? bone('RightForeArm').lerp(bone('RightHand'), 0.5) : bone('Hips').lerp(bone('Spine'), 0.6);
  if (where !== 'head') z.hp = 99; // (only the last of these is let kill it)
  else z.hp = 3;
  const from = camera.position.clone();
  const dir = at.sub(from).normalize();
  const before = { ...(audio.groups ?? {}) };
  vm.shots.fire(from.clone().addScaledVector(dir, 0.4), dir, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
  const b = vm.shots.lastBody;
  vm.onHit?.(b);
  const made = Object.fromEntries(Object.entries(audio.groups ?? {}).filter(([k, v]) => v !== (before[k] ?? 0)).map(([k, v]) => [k, v - (before[k] ?? 0)]));
  return { b, marks: z.marks.length, cross: document.getElementById('hit').getAttribute('class'), splats: vm.shots.splats ?? 0, state: z.state, hp: z.hp, made };
}, where);
for (const where of ['thigh', 'forearm', 'belly', 'head']) {
  const r = await fire(where);
  console.log(`  aimed at its ${where}: ${r.b ? `went into its ${r.b.part ?? 'body (no part told)'}${r.b.head ? ', a head shot' : ''}${r.b.killed ? ', killed it' : ''}` : 'MET NOBODY'}; wounds showing on it ${r.marks}; the cross "${r.cross}"; blood left on walls so far ${r.splats}; sounds ${JSON.stringify(r.made)}`);
  await shot(`1-${where}-0`);
  await page.evaluate(() => { for (let i = 0; i < 4; i++) window.__sw.tick(1 / 60); window.__sw.renderer.getContext().finish(); });
  await shot(`1-${where}-1`);
  await page.waitForTimeout(350);
  console.log(`    a third of a second on, the cross is "${await page.evaluate(() => document.getElementById('hit').getAttribute('class'))}"`);
}

// ---- 2. being struck ----
console.log('2. being struck');
{ const quiet = await page.evaluate(async () => { const { audio } = window.__sw; let most = 0, sum = 0, n = 0; const t0 = performance.now(); while (performance.now() - t0 < 1500) { const l = audio.level(); most = Math.max(most, l.peak); sum += l.rms; n++; await new Promise((r) => setTimeout(r, 40)); } return { most, mean: sum / n }; }); console.log(`  unhurt, nothing happening: level ${quiet.mean.toFixed(3)} on average, ${quiet.most.toFixed(2)} at its loudest`); }
await put('zombie run', 'on you');
let was = 0;
for (let f = 0; f < 60 * 12; f += 2) {
  const s = await page.evaluate(() => {
    const { tick, game, lens, audio, renderer } = window.__sw;
    for (let i = 0; i < 2; i++) tick(1 / 60);
    renderer.getContext().finish();
    const u = lens.uniforms.grade;
    return { hurt: game.hurt, dead: game.dead, red: u.uHurt.value, from: [u.uHurtDir.value.x, u.uHurtDir.value.y], stays: u.uWound.value, pain: audio.pains ?? 0, bite: audio.groups?.bite ?? 0, cover: audio.cover, colour: u.uSat.value };
  });
  if (s.hurt !== was) {
    was = s.hurt;
    console.log(`  blow ${s.hurt}${s.dead ? ' (dead)' : ''}: red flash ${s.red.toFixed(2)} from (${s.from.map((v) => v.toFixed(2)).join(', ')}) [x right, y up]; red that stays ${s.stays.toFixed(2)}; you have cried out ${s.pain} time(s); the camera muffled ${s.cover.toFixed(2)}`);
    await shot(`2-blow${s.hurt}-0`);
    await page.evaluate(() => { for (let i = 0; i < 20; i++) window.__sw.tick(1 / 60); window.__sw.renderer.getContext().finish(); });
    const later = await page.evaluate(() => { const u = window.__sw.lens.uniforms.grade; return { red: u.uHurt.value, stays: u.uWound.value }; });
    console.log(`    a third of a second on: flash ${later.red.toFixed(2)}, red that stays ${later.stays.toFixed(2)}`);
    await shot(`2-blow${s.hurt}-1`);
    // (what is heard for the next second and a half, in real time: your heart, once one more blow will kill)
    const loud = await page.evaluate(async () => { const { audio } = window.__sw; let most = 0, sum = 0, n = 0; const t0 = performance.now(); while (performance.now() - t0 < 1500) { const l = audio.level(); most = Math.max(most, l.peak); sum += l.rms; n++; await new Promise((r) => setTimeout(r, 40)); } return { most, mean: sum / n }; });
    console.log(`    heard over the next second and a half: level ${loud.mean.toFixed(3)} on average, ${loud.most.toFixed(2)} at its loudest`);
  }
  if (s.dead) break;
}

// ---- 3. a crawler at your feet ----
console.log('3. a crawler reaching you');
for (const way of ['low crawl', 'zombie crawl']) {
  await put(way, 'on you');
  const c = await page.evaluate(() => {
    const { rig, tick, THREE, renderer } = window.__sw;
    const z = window.__z;
    for (let i = 0; i < 40; i++) tick(1 / 60);
    const hips = z.hips.getWorldPosition(new THREE.Vector3()), head = z.head.getWorldPosition(new THREE.Vector3());
    rig.pitch = -1.15;
    for (let i = 0; i < 25; i++) tick(1 / 60);
    renderer.getContext().finish();
    return { state: z.state, clip: z.now, hips: Math.hypot(hips.x - rig.pos.x, hips.z - rig.pos.z), head: Math.hypot(head.x - rig.pos.x, head.z - rig.pos.z), headUp: head.y };
  });
  console.log(`  ${way}: ${c.state}/${c.clip}; its hips ${c.hips.toFixed(2)} m from your feet, its head ${c.head.toFixed(2)} m (and ${c.headUp.toFixed(2)} m off the floor)`);
  await shot(`3-${way.replace(/\W+/g, '-')}`);
}
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
await browser.close();
server.close();
