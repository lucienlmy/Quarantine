// The pistol in one of the others' hands, looked at closely: two browsers in a room on this PC, a run begun with
// nobody else in the building, and one of you looked at by the other's camera from a pace away, from four sides, as
// they stand, walk and run. It says where the pistol is against the hand that holds it (how far its middle is from
// the palm and from the other hand, how long it is, and how far its barrel is off where they are pointing), and takes
// stills.
//   node tools/coop-grip.mjs [more of the query for both pages, e.g. mategun=0.05,0.045,-0.03]
// Needs `node tools/rig.mjs` running, after a build. Stills go to shots/coop/grip-*.png.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(fileURLToPath(import.meta.url), '..', '..'), out = resolve(here, 'shots/coop');
mkdirSync(out, { recursive: true });
const url = 'http://localhost:5553/quarantine/', more = process.argv[2] ? '&' + process.argv[2] : '';
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const open = async (name, at, size) => {
  const p = await (await browser.newContext({ viewport: size })).newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message.slice(0, 300)}`));
  await p.goto(at);
  await p.waitForFunction(() => document.querySelector('iframe')?.src);
  const f = p.frames().find((x) => x !== p.mainFrame());
  await f.waitForFunction(() => window.__sw?.ready && window.__sw.menu && window.__sw.menu.state !== 'wait', null, { timeout: 180000 });
  return { name, p, f };
};
try {
  const A = await open('A', `${url}?dpr=1&shutter=1${more}`, { width: 1280, height: 720 });
  await A.f.waitForFunction(() => window.__sw.menu.state === 'title');
  await A.f.evaluate(() => window.__sw.net.friend());
  await A.f.waitForFunction(() => window.__sw.net.state.phase === 'lobby');
  const link = await A.f.evaluate(async () => (await window.__sw.net.invite()).link);
  const B = await open('B', `${link}&dpr=0.5&shutter=1${more}`, { width: 640, height: 360 });
  await A.f.waitForFunction(() => window.__sw.net.state.players.length === 2);
  await A.f.evaluate(() => window.__sw.net.start());
  for (const x of [A, B]) await x.f.waitForFunction(() => window.__sw.menu.state === 'play' && window.__sw.coop.active, null, { timeout: 30000 });
  for (const x of [A, B]) await x.f.evaluate(() => { const { game } = window.__sw; game.pause = 1e9; game.safe = 1e9; });
  await sleep(1600);
  // B stands in the corridor looking down it, their torch off (it would be all that A's camera saw of them)
  const BX = 6.0, BZ = 0.1;
  await B.f.evaluate(([x, z]) => { const { rig, vm } = window.__sw; rig.pos.set(x, 0, z); rig.yaw = -Math.PI / 2; rig.pitch = 0; vm.torch.on = false; }, [BX, BZ]);
  // A's camera is put where it is told to be, their own hands out of the picture
  // (from there, looking at the pistol. Their own torch is off as well, and the camera is let open as far as it takes
  // to see by what light the place has: a grainy picture, but one that shows where things are)
  await A.f.evaluate(() => { const { vm, lens } = window.__sw; vm.torch.on = false; lens.maxExposure = 6000; lens.protect = 0; });
  const view = (x, y, z) => A.f.evaluate(([x, y, z]) => { const { rig, vm, coop } = window.__sw; const t = [...coop.mates.values()][0].figure.gun.position; rig.pos.set(2, 0, 0); const dx = t.x - x, dy = t.y - y, dz = t.z - z; rig.view = { x, y, z, yaw: (Math.atan2(-dx, -dz) * 180) / Math.PI, pitch: (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI }; vm.lower = 3; }, [x, y, z]);
  const measure = () => A.f.evaluate(() => {
    const { coop, THREE } = window.__sw, m = [...coop.mates.values()][0], fig = m.figure, g = fig.group;
    const at = (name) => g.getObjectByName(name)?.getWorldPosition(new THREE.Vector3()) ?? null;
    const wrist = at('mixamorigRightHand'), knuckle = at('mixamorigRightHandMiddle1'), left = at('mixamorigLeftHand'), leftK = at('mixamorigLeftHandMiddle1');
    const palm = wrist.clone().lerp(knuckle, 0.5), other = left.clone().lerp(leftK, 0.5);
    const gun = fig.gun, box = new THREE.Box3();
    gun.updateMatrixWorld(true);
    gun.traverse((o) => { if (o.isMesh && o.visible) { if (o.isSkinnedMesh) { o.computeBoundingBox(); box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); } else box.expandByObject(o); } });
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const barrel = new THREE.Vector3(0, 0, -1).applyQuaternion(gun.quaternion);
    const cm = (n) => Math.round(n * 1000) / 10;
    return { 'the pistol is long (cm)': cm(Math.max(size.x, size.y, size.z)), 'its middle from the right palm (cm)': cm(mid.distanceTo(palm)), 'from the left palm (cm)': cm(mid.distanceTo(other)), 'where it is put from its own middle (cm)': cm(mid.distanceTo(gun.position)), 'its barrel off where they point (degrees)': Math.round((Math.acos(Math.min(1, barrel.dot(fig.aim))) * 180) / Math.PI), 'hand height (m)': Math.round(palm.y * 100) / 100 };
  });
  const shots = async (label) => {
    // from a pace off their left, their right, in front and a little above, and behind over their shoulder
    const views = { left: [BX + 0.45, 1.45, BZ - 0.7], right: [BX + 0.45, 1.45, BZ + 0.7], front: [BX + 1.2, 1.5, BZ - 0.12], behind: [BX - 0.4, 1.66, BZ + 0.2] };
    for (const [name, v] of Object.entries(views)) {
      await view(...v);
      await sleep(name === 'left' ? 3000 : 700);
      await A.p.screenshot({ path: resolve(out, `grip-${label}-${name}.png`), clip: { x: 340, y: 110, width: 600, height: 500 } });
    }
    console.log(`  stills: grip-${label}-left, right, front, behind`);
  };
  await sleep(900);
  console.log('standing:', JSON.stringify(await measure()));
  await shots('stand');
  await B.f.evaluate(() => { window.__sw.rig.pitch = 0.5; });
  await sleep(700);
  console.log('looking up:', JSON.stringify(await measure()));
  await view(BX + 0.45, 1.6, BZ - 0.75);
  await sleep(500);
  await A.p.screenshot({ path: resolve(out, 'grip-up-left.png'), clip: { x: 340, y: 110, width: 600, height: 500 } });
  await B.f.evaluate(() => { window.__sw.rig.pitch = 0; });
  // walking and running on the spot is not to be had: they are walked down the corridor, and measured as they go
  for (const [what, key] of [['walking', ['KeyW']], ['running', ['KeyW', 'ShiftLeft']], ['backing', ['KeyS']], ['sideways', ['KeyD']]]) {
    await B.f.evaluate(([x, z]) => { window.__sw.rig.pos.set(x - 2.5, 0, z); }, [BX, BZ]);
    await B.f.evaluate((keys) => { for (const k of keys) window.__sw.rig.keys.add(k); }, key);
    await sleep(900);
    const got = await measure();
    const at = await A.f.evaluate(() => { const m = [...window.__sw.coop.mates.values()][0]; return [m.pos.x, m.pos.z]; });
    await view(at[0] + 0.6, 1.45, at[1] - 0.75);
    await sleep(60);
    await A.p.screenshot({ path: resolve(out, `grip-${what}.png`), clip: { x: 340, y: 110, width: 600, height: 500 } });
    await B.f.evaluate((keys) => { for (const k of keys) window.__sw.rig.keys.delete(k); }, key);
    console.log(`${what}:`, JSON.stringify(got));
    await sleep(400);
  }
  // a round of theirs, and a reload: what their figure does about it on the other's page
  await B.f.evaluate(([x, z]) => { const { rig } = window.__sw; rig.pos.set(x, 0, z); rig.pitch = 0; }, [BX, BZ]);
  await sleep(600);
  const watch = (ms) => A.f.evaluate(async (ms) => {
    const { coop, THREE } = window.__sw, m = [...coop.mates.values()][0], fig = m.figure, g = fig.group;
    const left = g.getObjectByName('mixamorigLeftHand'), v = new THREE.Vector3();
    const got = { 'barrel off their aim, most (degrees)': 0, 'left hand from the pistol, most (cm)': 0, 'and at the end (cm)': 0, 'magazine out for (ms)': 0, 'one seen in the hand for (ms)': 0 };
    const mag = fig.gun.getObjectByName('mag'), t0 = performance.now();
    let last = t0;
    while (performance.now() - t0 < ms) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now(), dt = now - last;
      last = now;
      got['barrel off their aim, most (degrees)'] = Math.max(got['barrel off their aim, most (degrees)'], Math.round((Math.acos(Math.min(1, fig.hold.forward.dot(fig.aim))) * 1800) / Math.PI) / 10);
      const d = Math.round(left.getWorldPosition(v).distanceTo(fig.gun.position) * 1000) / 10;
      got['left hand from the pistol, most (cm)'] = Math.max(got['left hand from the pistol, most (cm)'], d);
      got['and at the end (cm)'] = d;
      if (mag && !mag.visible) got['magazine out for (ms)'] += Math.round(dt);
      if (fig.spare?.visible) got['one seen in the hand for (ms)'] += Math.round(dt);
    }
    return got;
  }, ms);
  console.log('standing, nothing happening:', JSON.stringify(await watch(500)));
  const shot = watch(600);
  await sleep(100);
  await B.f.evaluate(() => { const { vm } = window.__sw; vm.fire(); });
  console.log('a round:', JSON.stringify(await shot));
  await B.f.evaluate(() => { const { vm } = window.__sw; vm.fire(); });
  await sleep(400);
  const load = watch(2800);
  await sleep(100);
  console.log('reload asked for:', await B.f.evaluate(() => window.__sw.vm.reload()));
  await sleep(900);
  await view(BX + 0.9, 1.5, BZ - 0.5);
  await sleep(120);
  await A.p.screenshot({ path: resolve(out, 'grip-reload.png'), clip: { x: 340, y: 110, width: 600, height: 500 } });
  console.log('a reload:', JSON.stringify(await load));
  console.log(errors.length ? [...new Set(errors)].join(String.fromCharCode(10)) : 'no page errors');
} finally {
  await browser.close();
}
