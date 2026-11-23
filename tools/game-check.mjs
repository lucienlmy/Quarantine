// The wave game (?game), headless and muted.
//   1. Standing at the start and doing nothing: who is put in, where and coming how, when the blows land, when you die,
//      and what the page shows then.
//   2. Started over with someone who shoots (a round at the nearest one in sight, four a second, body or head): how the
//      waves go by, what each round does (stagger, fall), strips of a stagger and of a fall a tenth of a second apart.
//   3. The stairs: walked at for three seconds.
//   4. What a frame costs with a wave on you, at the shutter the page really uses.
//   node tools/game-check.mjs [out folder]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/game');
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
const problems = [];
const open = async (query) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 600)));
  await page.goto(`http://127.0.0.1:${server.address().port}/?game&step&dpr=1&${query}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
  await page.addStyleTag({ content: '#hint { display: none !important; }' });
  await page.mouse.click(640, 360); // (sound starts at a press)
  return page;
};
let page = await open('shutter=1');
console.log('address:', await page.evaluate(() => location.search));
const frames = (n) => page.evaluate((n) => { for (let i = 0; i < n; i++) window.__sw.tick(1 / 60); window.__sw.renderer.getContext().finish(); }, n);
const look = () => page.evaluate(() => {
  const { vm, rig, game, audio } = window.__sw;
  return {
    wave: game.wave, left: game.left, hurt: game.hurt, dead: game.dead, killed: game.killed, line: document.getElementById('stage').textContent,
    end: document.getElementById('end').classList.contains('shown') ? document.getElementById('end').innerText.replace(/\s+/g, ' ') : '',
    cam: +window.__sw.camera.position.y.toFixed(2), sounds: { ...(audio.groups ?? {}) },
    them: vm.zombies.all.filter((z) => z.state !== 'gone').map((z) => ({ i: z.index, state: z.state, clip: z.now, way: z.style?.name, x: +z.group.position.x.toFixed(1), z: +z.group.position.z.toFixed(1), off: +Math.hypot(z.group.position.x - rig.pos.x, z.group.position.z - rig.pos.z).toFixed(1), speed: +z.speed.toFixed(1), hp: z.hp })),
  };
});
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
console.log('what the travelling recordings carry it by:', JSON.stringify(await page.evaluate(() => window.__sw.vm.zombies.lifted())));

// ---- 1. doing nothing ----
console.log('\n1. standing at the start, doing nothing');
let seen = new Set(), t = 0, last = '', shots = 0;
for (let f = 0; f < 60 * 90; f += 6) {
  await frames(6);
  t += 0.1;
  const s = await look();
  for (const z of s.them) if (!seen.has(`${s.wave}-${z.i}`) && z.state !== 'dead') { seen.add(`${s.wave}-${z.i}`); console.log(`  ${t.toFixed(1)} s  wave ${s.wave}: one put in at (${z.x}, ${z.z}), ${z.off} m off in a straight line, coming by ${z.way} (${z.state})`); }
  const key = `${s.hurt}${s.dead}${s.end}`;
  if (key !== last) { console.log(`  ${t.toFixed(1)} s  hurt ${s.hurt}${s.dead ? ', dead' : ''}${s.end ? `, the page says "${s.end}"` : ''}; camera ${s.cam} m up; line "${s.line}"; ${s.them.map((z) => `${z.way} ${z.state}/${z.clip} ${z.off} m`).join('; ')}`); last = key; if (shots < 8) await shot(`1-${String(++shots).padStart(2, '0')}-hurt${s.hurt}${s.dead ? '-dead' : ''}${s.end ? '-end' : ''}`); }
  if (s.them.some((z) => z.state === 'chase' && z.off < 5) && !seen.has('near')) { seen.add('near'); await shot('1-00-coming'); }
  if (s.end) { await frames(150); await shot('1-99-end'); console.log(`  sounds heard so far: ${JSON.stringify((await look()).sounds)}`); break; }
}

// ---- 2. someone who shoots ----
console.log('\n2. started over, shooting');
await page.evaluate(() => window.__sw.again()); // (X begins again only once a game is over)
await frames(3);
let s = await look();
console.log(`  after X: wave ${s.wave}, hurt ${s.hurt}, dead ${s.dead}, end shown "${s.end}", ${s.them.length} of them about, camera ${s.cam} m up`);
const fire = (head) => page.evaluate((head) => {
  const { vm, THREE, camera, rig, world } = window.__sw;
  const from = camera.position.clone();
  const ray = (window.__ray ??= new THREE.Raycaster());
  let best = null;
  for (const z of vm.zombies.all) {
    if (z.state === 'gone' || z.state === 'dead') continue;
    const p = z.hips.getWorldPosition(new THREE.Vector3());
    const off = p.distanceTo(from);
    if (off > 7) continue;
    // (only one that can be seen)
    ray.set(from, p.clone().sub(from).normalize());
    ray.far = off;
    if (ray.intersectObjects(world.solid, false).length) continue;
    if (!best || off < best.off) best = { z, p, off };
  }
  if (!best) return null;
  const { z, p } = best;
  // (turn to it, as someone would)
  rig.yaw = Math.atan2(-(p.x - rig.pos.x), -(p.z - rig.pos.z));
  const was = { state: z.state, clip: z.now, hp: z.hp, speed: z.speed };
  p.y += head ? 0.55 : 0.2;
  const dir = p.clone().sub(from).normalize();
  vm.shots.fire(from.clone().addScaledVector(dir, 0.4), dir, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
  const b = vm.shots.lastBody;
  return { i: z.index, way: z.style?.name, off: +best.off.toFixed(1), met: !!b, head: !!b?.head, was, now: { state: z.state, clip: z.now, hp: z.hp } };
}, head);
t = 0;
let rounds = 0, strips = { stagger: 0, fall: 0, floor: 0 }, waveWas = 0;
const told = new Set();
for (let f = 0; f < 60 * 150; f += 15) {
  await frames(15);
  t += 0.25;
  s = await look();
  if (s.wave !== waveWas) { waveWas = s.wave; console.log(`  ${t.toFixed(1)} s  wave ${s.wave} begins (${s.killed} killed so far, hurt ${s.hurt})`); }
  if (s.dead) { console.log(`  ${t.toFixed(1)} s  dead in wave ${s.wave} with ${s.killed} killed`); break; }
  if (s.wave >= 6) { console.log(`  ${t.toFixed(1)} s  reached wave 6 with ${s.killed} killed, hurt ${s.hurt}: enough`); break; }
  const r = await fire(rounds % 5 === 4);
  if (!r) continue;
  rounds++;
  const what = `${r.way}: ${r.was.state}/${r.was.clip} at ${r.was.speed.toFixed(1)} m/s -> ${r.now.state}/${r.now.clip}${r.head ? ' (head)' : ''}`;
  const kind = r.now.state === 'dead' ? (r.now.clip?.includes('p1') ? 'floor' : 'fall') : r.now.state === 'stagger' ? (r.now.clip?.includes('p2') ? 'floor' : 'stagger') : null;
  if (!told.has(what)) { told.add(what); console.log(`  ${t.toFixed(1)} s  round ${rounds} at ${r.off} m ${r.met ? 'met' : 'MISSED'} ${what}`); }
  if (kind && strips[kind] < 2 && r.met) {
    const n = ++strips[kind];
    for (let k = 0; k < 14; k++) { await frames(6); await page.screenshot({ path: join(out, `2-${kind}${n}-${String(k).padStart(2, '0')}.png`), clip: { x: 340, y: 150, width: 600, height: 450 } }); }
    t += 1.4;
  }
}
s = await look();
console.log(`  at the end: wave ${s.wave}, ${s.killed} killed, ${rounds} rounds, hurt ${s.hurt}; sounds ${JSON.stringify(s.sounds)}`);
await shot('2-end');

// ---- 3. the stairs ----
console.log('\n3. the stairs');
await page.evaluate(() => window.__sw.again()); // (X begins again only once a game is over)
const stairs = await page.evaluate(() => {
  const { rig, tick, game } = window.__sw;
  game.pause = 1e6; // (nobody comes while this is tried)
  const tries = [];
  // (from the foot of the stairs, walking every way for three seconds: how high the feet got. The flight goes up toward +x: 270)
  for (const yaw of [270, 250, 290, 315, 225, 0, 90, 180]) {
    rig.pos.set(15.0, 0, -2.3);
    rig.yaw = (yaw * Math.PI) / 180;
    rig.keys.add('KeyW');
    let top = 0;
    for (let i = 0; i < 180; i++) { tick(1 / 60); top = Math.max(top, rig.pos.y); }
    rig.keys.delete('KeyW');
    tries.push(`${yaw}: up to ${top.toFixed(2)} m, ended at (${rig.pos.x.toFixed(1)}, ${rig.pos.z.toFixed(1)})`);
  }
  return tries;
});
console.log('  ' + stairs.join('\n  '));
await page.close();

// ---- 4. what a frame costs ----
console.log('\n4. what a frame costs (the page\'s own shutter)');
page = await open('');
const cost = await page.evaluate(() => {
  const { tick, renderer, vm, rig, game } = window.__sw;
  const gl = renderer.getContext();
  const time = (n) => { const a = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); tick(1 / 60); gl.finish(); a.push(performance.now() - t0); } a.sort((x, y) => x - y); return { median: +a[n >> 1].toFixed(1), worst: +a[n - 1].toFixed(1) }; };
  const empty = time(60);
  let put = 0;
  for (const name of ['sprint', 'zombie run', 'zombie running', 'running crawl', 'low crawl']) if (vm.zombies.spawn(name)) put++;
  game.wave = 9; game.left = 0; // (nothing more put in while this is timed)
  const coming = time(90);
  const near = vm.zombies.all.filter((z) => z.state !== 'gone').map((z) => Math.hypot(z.group.position.x - rig.pos.x, z.group.position.z - rig.pos.z).toFixed(1));
  const onYou = time(120);
  return { empty, put, coming, near, onYou, triangles: renderer.info.render.triangles };
});
console.log(`  nobody about: ${cost.empty.median} ms a frame (worst ${cost.empty.worst}); ${cost.put} put in and coming (${cost.near.join(', ')} m off after 1.5 s): ${cost.coming.median} ms (worst ${cost.coming.worst}); then: ${cost.onYou.median} ms (worst ${cost.onYou.worst})`);
await page.screenshot({ path: join(out, '4-five.png') });
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
await browser.close();
server.close();
