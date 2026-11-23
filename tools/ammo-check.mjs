// Ammunition, checked headless and muted in the game: what you carry and how a reload draws on it, what the readout
// says, each tin (that it can be stood at, what it offers full, short and broke, what a buy does), the tin a dead one
// leaves (that it lies, is taken by walking over it, is left alone by someone who is full, and goes after a while),
// and that a new game starts you full again. Then how the tins the bake lit compare with the light on the floor,
// which is what the left tin is lit by (LIT in src/game.js), and stills of each tin and of one left on the floor.
//   node tools/ammo-check.mjs [out folder for the stills]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/ammo');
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
let failed = 0;
for (const light of ['night']) {      // (the game is always by night)
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&shutter=1&game&drops=1${light === 'night' ? '&night' : ''}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
  await page.addStyleTag({ content: '#hint { display: none !important; }' });
  const told = await page.evaluate((rules) => {
    const { rig, vm, tick, game, doors, world, THREE } = window.__sw;
    const zs = vm.zombies, lines = [];
    const ok = (what, pass, more = '') => lines.push(`${pass ? 'ok  ' : 'FAIL'} ${what}${more ? ': ' + more : ''}`);
    const quiet = () => { game.pause = 1e9; game.hurt = 0; };
    const hud = () => document.getElementById('score').textContent.split(String.fromCharCode(10))[1];
    const tone = () => document.querySelector('#score span')?.className ?? '';
    const wait = (s) => { for (let i = 0; i < Math.round(s * 60); i++) { quiet(); tick(1 / 60); } };
    const empty = () => { for (let i = 0; i < 400 && vm.ammo > 0; i++) { vm.fire(); wait(0.15); } wait(0.5); };
    const stands = [];
    if (rules) {
      window.__sw.again();
      doors.reset(true);
      quiet();
      wait(0.2);
      ok('you begin with a full magazine and three more', vm.ammo === 15 && vm.reserve === 45, `${vm.ammo} / ${vm.reserve}; the readout says ${hud()}`);
      ok('the readout is rounds in the pistol / rounds carried', hud() === '15 / 45');
      empty();
      ok('fifteen shots empty it', vm.ammo === 0 && vm.reserve === 45, `${vm.ammo} / ${vm.reserve}`);
      vm.reload();
      wait(3.2);
      ok('a reload takes a magazine from what you carry', vm.ammo === 15 && vm.reserve === 30, `${vm.ammo} / ${vm.reserve}`);
      vm.fire();
      wait(0.6);
      vm.reload();
      wait(3.2);
      ok('topping up takes only what was fired', vm.ammo === 15 && vm.reserve === 29, `${vm.ammo} / ${vm.reserve}`);
      vm.reserve = 7;
      empty();
      vm.reload();
      wait(3.2);
      ok('the last of it is a short magazine', vm.ammo === 7 && vm.reserve === 0, `${vm.ammo} / ${vm.reserve}`);
      ok('carrying none, the readout is amber', tone() === 'low', tone());
      empty();
      const did = vm.reload();
      wait(0.1);
      ok('with nothing to load there is no reload', did === false && vm.ammo === 0 && !vm.reloading);
      ok('and the readout is red', tone() === 'out', `${hud()} ${tone()}`);
    }
    // each tin: somewhere to stand at it, and what it says
    const tins = world.meta.ammo ?? [];
    ok('three tins', tins.length === 3, String(tins.length));
    const src = world.scene.getObjectByName('scan_ammo');
    ok('the tin the bake lit is found by name', !!src?.isMesh);
    tins.forEach((t, k) => {
      const [tx, ty, tz] = t.at;
      let spot = null;
      for (let r = 0.6; r <= 1.3 && !spot; r += 0.1) for (let a = 0; a < 6.283 && !spot; a += 0.2) {
        const x = tx + Math.sin(a) * r, z = tz + Math.cos(a) * r;
        if (zs.nav.room(x, z) > 0.3) spot = [x, z];
      }
      const name = ['the hall', 'the ward', 'the yard'][k] ?? `tin ${k}`;
      ok(`${name}: the tin can be stood at`, !!spot, spot ? `it is ${ty.toFixed(2)} m up; you stand ${Math.hypot(spot[0] - tx, spot[1] - tz).toFixed(1)} m from it` : 'no open floor within 1.3 m');
      if (!spot) return;
      stands.push({ name, x: spot[0], z: spot[1], yaw: Math.atan2(-(tx - spot[0]), -(tz - spot[1])), pitch: -Math.atan2(1.6 - ty, Math.hypot(spot[0] - tx, spot[1] - tz) + 0.45) + 0.3 });      // (the torch falls below the middle of the picture: the tin is put there)
      if (!rules) return;
      const at = () => { rig.pos.set(spot[0], 0, spot[1]); rig.yaw = stands.at(-1).yaw; wait(0.1); return game.prompt(); };
      vm.reserve = 45; game.points = 500;
      ok(`${name}: full, it says so`, at() === 'AMMO · FULL', at());
      vm.reserve = 0;
      ok(`${name}: short of all of it, it asks 250`, at() === 'E · AMMO · 250', at());
      game.use(); wait(0.1);
      ok(`${name}: and sells it`, vm.reserve === 45 && game.points === 250, `${vm.reserve} carried, ${game.points} points`);
      vm.reserve = 0; game.points = 100;
      const said = at();
      game.use(); wait(0.1);
      ok(`${name}: with 100 points it sells 18 rounds for them`, said === 'E · AMMO · 100' && vm.reserve === 18 && game.points === 0, `${said}; ${vm.reserve} carried, ${game.points} points`);
      vm.reserve = 0; game.points = 0;
      const broke = at();
      game.use(); wait(0.05);
      ok(`${name}: with none it sells nothing`, vm.reserve === 0 && game.refused > 0, broke);
      rig.yaw += Math.PI; wait(0.1);
      ok(`${name}: with your back to it there is no offer`, game.prompt() === '', game.prompt());
    });
    let lay = null;
    if (rules) {
      // the tin a dead one leaves (?drops=1: every one does)
      window.__sw.again();
      doors.reset(true);
      quiet();
      game.wave = 2;
      rig.pos.set(6.0, 0, 0.2);
      let one = null;
      for (let f = 0; f < 240 && !one; f++) { if (zs.spawn('walk')) one = zs.all.find((o) => o.style?.name === 'walk' && o.state !== 'gone' && o.state !== 'dead'); quiet(); tick(1 / 60); }
      if (one) {
        one.group.position.set(9.0, 0, 0.3);
        vm.reserve = 10;
        zs.onDeath(one);
        wait(1.2);
        const d = game.drop;
        if (!d.mesh) { ok('there is a tin to leave', false); return { lines, stands, lay }; }
        ok('one that dies leaves a tin on the floor', d.live && d.mesh.visible, `at ${d.at.x.toFixed(1)}, ${d.at.z.toFixed(1)}`);
        lay = { x: d.at.x, z: d.at.z };
        const u = d.mesh.material.uniforms.uOver.value;
        lines.push(`     it is lit by ${u.x.toExponential(2)}, ${u.y.toExponential(2)}, ${u.z.toExponential(2)}`);
        vm.reserve = 45;
        rig.pos.set(d.at.x, 0, d.at.z); wait(0.2);
        ok('someone who is full walks over it and it stays', d.live);
        vm.reserve = 10; wait(0.1);
        ok('someone short of rounds takes it, and is full', !d.live && !d.mesh.visible && vm.reserve === 45, `${vm.reserve} carried`);
        zs.onDeath(one);
        wait(1.2);
        rig.pos.set(2.0, 0, 0.2);
        ok('another lies', d.live);
        wait(31);
        ok('and is gone after half a minute', !d.live && !d.mesh.visible);
        one.group.position.set(9.0, 0, 0.3);
        rig.pos.set(4.0, 0, 0.2);
        zs.onDeath(one);
        wait(1.2);
        lay = { x: d.at.x, z: d.at.z };
        one.group.position.set(1.0, 0, 0.2); // (out of the picture of it)
      } else ok('one could be put in for the tin it leaves', false);
      // how the bake lit things on the floor beside the light on that floor (what LIT should be)
      const ratios = [];
      world.scene.traverse((o) => {
        if (!o.isMesh || !/^scan_chunk/.test(o.name) || !o.geometry.attributes.color) return;
        const c = o.geometry.attributes.color, p = o.geometry.attributes.position, n = o.geometry.attributes.normal, s = o.material.uniforms.uVertScale.value;
        let sum = 0, count = 0, cx = 0, cz = 0, lo = 9;
        for (let i = 0; i < p.count; i += 3) {
          if (n && n.getY(i) < 0.6) continue;
          sum += (c.getX(i) ** 2 + c.getY(i) ** 2 + c.getZ(i) ** 2) / 3 * s; count++; cx += p.getX(i); cz += p.getZ(i); lo = Math.min(lo, p.getY(i));
        }
        if (!count) return;
        // (the floor a little way off it, four ways: under it the floor is in its shadow)
        const f = new THREE.Vector3();
        let fl = 0;
        for (const [ax, az] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) { vm.fallsOn(cx / count + ax, 0.05, cz / count + az, f); fl += (f.x + f.y + f.z) / 3 / 4; }
        if (fl > 0) ratios.push(sum / count / fl);
      });
      ratios.sort((a, b) => a - b);
      lines.push(`     lumps on the floor, as the bake lit their tops, over the light on the floor by them: median ${ratios.length ? ratios[Math.floor(ratios.length / 2)].toFixed(2) : '-'} (from ${ratios[0]?.toFixed(2)} to ${ratios.at(-1)?.toFixed(2)}, ${ratios.length} lumps)`);
    }
    return { lines, stands, lay };
  }, light === 'night');
  if (light === 'night') {
    console.log(told.lines.join(NL));
    failed += told.lines.filter((l) => l.startsWith('FAIL')).length;
  }
  // stills: each tin from where you would stand at it, and the one left on the floor
  const shots = [...told.stands.map((s) => ({ ...s, file: s.name.replace(/^the /, '') })), ...(told.lay ? [{ name: 'left', file: 'left', x: told.lay.x - 1.5, z: told.lay.z, yaw: -Math.PI / 2, pitch: -Math.atan2(1.6, 1.95) + 0.3 }] : [])];
  for (const s of shots) {
    await page.evaluate((s) => {
      const { rig, vm, tick, game, renderer } = window.__sw;
      if (vm.torch && !vm.torch.on && new URLSearchParams(location.search).has('night')) vm.torch.on = true;
      // (a step back from where you would stand, to see what it stands on)
      rig.pos.set(s.x - Math.sin(s.yaw) * -0.45, 0, s.z - Math.cos(s.yaw) * -0.45);
      rig.yaw = s.yaw;
      rig.pitch = s.pitch;
      vm.reserve = 12;
      game.points = 1310;
      for (let i = 0; i < 60; i++) { game.pause = 1e9; game.hurt = 0; tick(1 / 60); }
      renderer.getContext().finish();
    }, s);
    await page.screenshot({ path: join(out, `${light}-${s.file}.png`) });
  }
  console.log(light, shots.map((s) => s.file).join(' '), errors.length ? [...new Set(errors)].join('; ') : 'no page errors');
  await page.close();
}
console.log(failed ? `${failed} FAILED` : 'all pass');
await browser.close();
server.close();
