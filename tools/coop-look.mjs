// Stills of one of you as another sees them: two browsers in a room on this PC, a run begun with nobody else in the
// building, and one put where the other is looking: standing with their back to you, facing you, walking, looking
// up, down on the floor, and getting somebody up.
//   node tools/coop-look.mjs [more of the query for both pages]
// Needs `node tools/rig.mjs` running, after a build. Stills go to shots/coop/look-*.png.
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
  p.on('console', (m) => { if (m.type() === 'error' && /shader|program|WebGL|GLSL/i.test(m.text())) errors.push(`${name}: ${m.text().slice(0, 600)}`); });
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
  // (nobody else in the building, and nobody hurt)
  const quiet = (x) => x.f.evaluate(() => { const { game } = window.__sw; game.pause = 1e9; game.safe = 1e9; });
  await quiet(A);
  await quiet(B);
  const put = (x, px, pz, yaw, pitch = 0) => x.f.evaluate(([px, pz, yaw, pitch]) => { const { rig } = window.__sw; rig.pos.set(px, 0, pz); rig.yaw = (yaw * Math.PI) / 180; rig.pitch = (pitch * Math.PI) / 180; rig.vel.set(0, 0, 0); }, [px, pz, yaw, pitch]);
  const shot = async (label, wait = 900) => { await sleep(wait); await A.p.screenshot({ path: resolve(out, `look-${label}.png`) }); console.log('  still: look-' + label); };
  // A stands in the corridor looking down it (+x); B is put ahead of them
  await put(A, 3.0, 0.0, -90);
  await put(B, 6.2, 0.25, -90);
  await shot('1-back', 1600);
  await put(B, 6.2, 0.25, 90);
  await shot('2-facing');
  await put(B, 6.0, -0.2, 0);
  await shot('3-side');
  await put(B, 5.5, 0.2, -90, 35);
  await shot('4-looking-up');
  // close to: the pistol in their hands
  await put(A, 4.5, 0.1, -90, -3);
  await put(B, 6.0, 0.1, 0);
  await shot('4b-close-side', 900);
  await put(B, 5.9, -0.2, 90);
  await A.f.evaluate(() => { window.__sw.vm.torch.on = false; });
  await B.f.evaluate(() => { window.__sw.vm.torch.on = false; });
  await A.f.evaluate(() => { window.__sw.vm.torch.on = true; });
  await shot('4c-close-front-their-torch-off', 900);
  await B.f.evaluate(() => { window.__sw.vm.torch.on = true; });
  // one of them, after the other of you: seen from the side as it gets to them
  await put(A, 3.0, 0.0, -90);
  await put(B, 6.2, 0.2, -90);
  await A.f.evaluate(() => { const { vm, coop } = window.__sw; const m = [...coop.mates.values()][0]; const z = vm.zombies.spawn('walk', { prey: m }); if (z) { z.group.position.set(8.6, 0, 0.2); z.route = null; } });
  await shot('4d-one-after-them', 2400);
  await shot('4e-one-on-them', 2200);
  await A.f.evaluate(() => { const { vm, THREE } = window.__sw; for (const z of vm.zombies.all) if (z.state !== 'gone' && z.state !== 'dead') { z.hp = 0; vm.zombies.hit({ z, head: false, point: z.hips.getWorldPosition(new THREE.Vector3()), dir: null, heavier: false }); } });
  await B.f.evaluate(() => { const { vm, THREE } = window.__sw; for (const z of vm.zombies.all) if (z.state !== 'gone' && z.state !== 'dead') { z.hp = 0; vm.zombies.hit({ z, head: false, point: z.hips.getWorldPosition(new THREE.Vector3()), dir: null, heavier: false }); } });
  // walking away
  await put(B, 4.6, 0.2, -90);
  await B.p.keyboard.down('KeyW');
  await shot('5-walking', 700);
  await B.p.keyboard.up('KeyW');
  // A's torch off: only theirs
  await put(B, 6.5, 0.1, -90);
  await A.f.evaluate(() => { window.__sw.vm.torch.on = false; });
  await shot('6-their-torch-only', 1200);
  await put(B, 6.5, 0.1, 100);
  await shot('7-their-torch-at-you', 900);
  await A.f.evaluate(() => { window.__sw.vm.torch.on = true; });
  // down, and being got up
  await put(B, 5.6, 0.1, -90);
  await sleep(300);
  await B.f.evaluate(() => { const { vm, game } = window.__sw; game.safe = 0; for (let i = 0; i < 3; i++) vm.zombies.onBlow(null); });
  await put(A, 2.2, 0.0, -90, -18);
  await shot('8-down', 3600);
  console.log('  down:', JSON.stringify(await A.f.evaluate(() => { const { coop, THREE } = window.__sw; const m = [...coop.mates.values()][0]; const g = m.figure.group; const hips = g.getObjectByName('mixamorigHips'); const box = new THREE.Box3().setFromObject(g); return { down: m.down, quiet: m.quiet, visible: g.visible, at: g.position.toArray().map((n) => +n.toFixed(2)), hips: hips.getWorldPosition(new THREE.Vector3()).toArray().map((n) => +n.toFixed(2)), box: [box.min.toArray().map((n) => +n.toFixed(2)), box.max.toArray().map((n) => +n.toFixed(2))], flags: m.flags }; })));
  await put(A, 3.6, 0.0, -90, -30);
  await shot('9-down-near', 700);
  console.log(errors.length ? [...new Set(errors)].join(String.fromCharCode(10)) : 'no page errors');
} finally {
  await browser.close();
}
