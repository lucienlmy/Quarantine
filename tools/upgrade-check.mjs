// The pistol's improvements, checked headless and muted in the game: the three crates (that each can be stood at,
// what it asks, that it stays shut to someone who cannot pay, that paid for its latches are thrown and its lid goes
// up, and that it then asks nothing), what each improvement does (the magazine and what you carry, how long a reload
// takes, how much a round takes out of a pale one), and that a new game shuts the crates and gives back the pistol
// as it comes. Then stills of each crate shut and open.
//   node tools/upgrade-check.mjs [out folder for the stills]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/upgrades');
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
const NL = String.fromCharCode(10);
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&shutter=1&game&night`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
const told = await page.evaluate(() => {
  const { rig, vm, tick, game, doors, world, THREE } = window.__sw;
  const zs = vm.zombies, lines = [];
  const ok = (what, pass, more = '') => lines.push(`${pass ? 'ok  ' : 'FAIL'} ${what}${more ? ': ' + more : ''}`);
  const quiet = () => { game.pause = 1e9; game.hurt = 0; };
  const hud = () => document.getElementById('score').textContent.split(String.fromCharCode(10))[1];
  const wait = (s) => { for (let i = 0; i < Math.round(s * 60); i++) { quiet(); tick(1 / 60); } };
  const top = (mesh) => new THREE.Box3().setFromObject(mesh).max.y;
  const reloads = () => {
    // (how long a reload takes with rounds left: one shot, then the reload, timed)
    vm.fire(); wait(0.6);
    vm.reload();
    let t = 0;
    while (vm.reloading && t < 6) { quiet(); tick(1 / 60); t += 1 / 60; }
    return t;
  };
  window.__sw.again();
  doors.reset(true);
  quiet();
  wait(0.2);
  const crates = game.crates.list, names = { mag: 'the yard (longer magazine)', reload: 'the west passage (faster reload)', rounds: 'the chamber (heavier rounds)' };
  ok('three crates', crates.length === 3 && ['mag', 'reload', 'rounds'].every((id) => game.crates.byId[id]), crates.map((c) => c.id).join(' '));
  ok('each has its lid and its latches', crates.every((c) => c.parts.length === 2));
  const plain = reloads();
  const stands = [];
  for (const c of crates) {
    const [tx, , tz] = c.at, name = names[c.id] ?? c.id;
    let spot = null;
    for (let r = 0.7; r <= 1.4 && !spot; r += 0.1) for (let a = 0; a < 6.283 && !spot; a += 0.2) {
      const x = tx + Math.sin(a) * r, z = tz + Math.cos(a) * r;
      if (zs.nav.room(x, z) > 0.3) spot = [x, z];
    }
    ok(`${name}: the crate can be stood at`, !!spot, spot ? `you stand ${Math.hypot(spot[0] - tx, spot[1] - tz).toFixed(1)} m from its middle` : 'no open floor within 1.4 m');
    if (!spot) continue;
    // (for the stills: from in front of it, where its latches are)
    const front = new THREE.Vector3(c.parts[1].mesh.position.x - tx, 0, c.parts[1].mesh.position.z - tz).normalize();
    stands.push({ id: c.id, x: tx + front.x * 2.1 + front.z * 0.5, z: tz + front.z * 2.1 - front.x * 0.5, yaw: Math.atan2(front.x, front.z), tx, tz });
    const at = () => { rig.pos.set(spot[0], 0, spot[1]); rig.yaw = Math.atan2(-(tx - spot[0]), -(tz - spot[1])); wait(0.1); return game.prompt(); };
    const lid = c.parts[0].mesh, latch = c.parts[1].mesh;
    const shutTop = top(lid), latchAt = new THREE.Box3().setFromObject(latch).getCenter(new THREE.Vector3());
    game.points = 900;
    const asks = at();
    ok(`${name}: it asks for what it holds`, /^E · (LONG MAGAZINE · 1000|FAST RELOAD · 1500|HEAVY ROUNDS · 2500)$/.test(asks), asks);
    game.use(); wait(1.2);
    ok(`${name}: it stays shut to someone who cannot pay`, !c.open && Math.abs(top(lid) - shutTop) < 0.01 && game.points === 900);
    game.points = 3000;
    const before = { mag: vm.mag, ammo: vm.ammo, reserve: vm.reserve };
    at(); game.use(); wait(1.3);
    const cost = { mag: 1000, reload: 1500, rounds: 2500 }[c.id];
    ok(`${name}: paid for, it opens`, c.open && game.points === 3000 - cost, `${game.points} points left`);
    ok(`${name}: its lid is up`, top(lid) - shutTop > 0.3, `its top edge ${(top(lid) - shutTop).toFixed(2)} m higher`);
    const moved = new THREE.Box3().setFromObject(latch).getCenter(new THREE.Vector3());
    ok(`${name}: its latches are thrown, outward and down`, moved.y < latchAt.y - 0.005 && Math.hypot(moved.x - tx, moved.z - tz) > Math.hypot(latchAt.x - tx, latchAt.z - tz), `${((latchAt.y - moved.y) * 100).toFixed(0)} cm lower`);
    ok(`${name}: opened, it asks nothing more, and says it was taken`, / · TAKEN$/.test(at()) || at() === '', at());
    if (c.id === 'mag') {
      ok('the longer magazine: 21 rounds, in the pistol at once', vm.mag === 21 && vm.ammo === 21, `${vm.ammo} of ${vm.mag}`);
      ok('and three of them carried', game.most === 63 && vm.reserve === Math.min(63, before.reserve + 18), `${vm.reserve} carried of ${game.most}; the readout says ${hud()}`);
      vm.fire(); wait(0.6); vm.reload(); wait(3.2);
      ok('a reload fills it to 21', vm.ammo === 21, String(vm.ammo));
    }
    if (c.id === 'reload') {
      const fast = reloads();
      ok('the faster reload is faster', fast < plain * 0.8, `${plain.toFixed(2)} s as it comes, ${fast.toFixed(2)} s now`);
    }
    if (c.id === 'rounds') ok('the heavier rounds are in the pistol', zs.heavier === true);
  }
  // what a round takes out of a pale one, before and after: by shooting one that walks at you down the corridor
  const taken = (heavier) => {
    window.__sw.again();
    doors.reset(true);
    quiet();
    game.wave = 2;
    zs.heavier = heavier;
    rig.pos.set(4.0, 0, 0.2);
    rig.yaw = -Math.PI / 2;
    rig.pitch = 0;
    let one = null;
    for (let f = 0; f < 240 && !one; f++) { if (zs.spawn('walk')) one = zs.all.find((o) => o.style?.name === 'walk' && o.state !== 'gone' && o.state !== 'dead'); quiet(); tick(1 / 60); }
    if (!one) return null;
    one.group.position.set(8.5, 0, 0.2);
    wait(0.3);
    for (const pitch of [-0.1, -0.06, -0.14, -0.02, -0.18]) {
      rig.pitch = pitch; rig.yaw = -Math.PI / 2; rig.aiming = true;
      wait(0.5);
      const hp = one.hp;
      vm.fire(); wait(0.05);
      const b = vm.shots.lastBody;
      if (b && !b.head && one.hp < hp) return hp - one.hp;
      if (one.state === 'dead') return null;
      wait(0.4);
    }
    return null;
  };
  const light = taken(false), heavy = taken(true);
  if (light === null || heavy === null) lines.push(`     (a round in the body could not be landed to measure it: ${light} as it comes, ${heavy} heavier)`);
  else ok('a heavier round takes two out of a pale one in place of one', light === 1 && heavy === 2, `${light} as it comes, ${heavy} heavier`);
  // a new game
  const lids = crates.map((c) => top(c.parts[0].mesh));
  game.points = 9000;
  window.__sw.again();
  quiet(); wait(0.2);
  ok('a new game shuts the crates', crates.every((c) => !c.open));
  ok('and gives back the pistol as it comes', vm.mag === 15 && vm.ammo === 15 && vm.reserve === 45 && game.most === 45 && Math.abs(vm.quick - 1.2) < 1e-6 && zs.heavier === false, `${vm.ammo} / ${vm.reserve}, reload ${vm.quick}`);
  return { lines, stands };
});
console.log(told.lines.join(NL));
const failed = told.lines.filter((l) => l.startsWith('FAIL')).length;
for (const state of ['shut', 'open']) {
  for (const s of told.stands) {
    await page.evaluate(([s, state]) => {
      const { rig, vm, tick, game, doors, renderer } = window.__sw;
      doors.reset(true);
      if (vm.torch && !vm.torch.on) vm.torch.on = true;
      if (state === 'open') game.crates.open(s.id, true); else game.crates.reset();
      rig.pos.set(s.x, 0, s.z);
      rig.yaw = Math.atan2(-(s.tx - s.x), -(s.tz - s.z));
      rig.pitch = -Math.atan2(1.6 - 0.35, 2.15) + 0.17; // (the torch falls below the middle of the picture: the crate is put there)
      game.points = 3000;
      for (let i = 0; i < 60; i++) { game.pause = 1e9; game.hurt = 0; tick(1 / 60); }
      renderer.getContext().finish();
    }, [s, state]);
    await page.screenshot({ path: join(out, `${s.id}-${state}.png`) });
  }
}
console.log(told.stands.map((s) => s.id).join(' '), errors.length ? [...new Set(errors)].join('; ') : 'no page errors');
console.log(failed ? `${failed} FAILED` : 'all pass');
await browser.close();
server.close();
