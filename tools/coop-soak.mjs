// Two (or more) of you playing for a few minutes, each page worked by a simple hand of its own (it walks the corridor
// up and down and shoots the nearest of them it can see, four times a second; it cannot be hurt), to see how the
// game with others holds up as played: whether the pages' copies of the creatures stay in step (how far apart the
// same one is on two pages, looked at together every two seconds; any that one page has and another lacks), how many
// frames a second each page draws, how much each says to the room and whether the room ever refused any of it, how
// far the waves got, and any errors.
//   node tools/coop-soak.mjs [seconds, 120] [pages, 2] [--size 960x540]
// Needs `node tools/rig.mjs` running, after a build. Headless and muted, every page on its own clock.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const args = process.argv.slice(2), flag = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const nums = args.filter((a) => /^\d+$/.test(a)).map(Number);
const SECONDS = nums[0] ?? 120, PAGES = nums[1] ?? 2, [W, H] = flag('size', '960x540').split('x').map(Number);
const url = 'http://localhost:5553/quarantine/';
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const open = async (name, at) => {
  const p = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message.slice(0, 300)} ${(e.stack ?? '').split(String.fromCharCode(10)).slice(1, 3).join(' | ').slice(0, 240)}`));
  await p.goto(at + (at.includes('?') ? '&' : '?') + 'dpr=0.75' + (process.env.QUERY ? '&' + process.env.QUERY : ''));
  await p.waitForFunction(() => document.querySelector('iframe')?.src);
  const f = p.frames().find((x) => x !== p.mainFrame());
  await f.waitForFunction(() => window.__sw?.ready && window.__sw.menu && window.__sw.menu.state !== 'wait', null, { timeout: 180000 });
  return { name, p, f };
};
try {
  const pages = [await open('A', url)];
  await pages[0].f.waitForFunction(() => window.__sw.menu.state === 'title');
  await pages[0].f.evaluate(() => window.__sw.net.friend());
  await pages[0].f.waitForFunction(() => window.__sw.net.state.phase === 'lobby');
  const link = await pages[0].f.evaluate(async () => (await window.__sw.net.invite()).link);
  for (let i = 1; i < PAGES; i++) pages.push(await open('BCDE'[i - 1], link));
  await pages[0].f.waitForFunction((n) => window.__sw.net.state.players.length === n, PAGES);
  await pages[0].f.evaluate(() => window.__sw.net.start());
  for (const x of pages) await x.f.waitForFunction(() => window.__sw.menu.state === 'play' && window.__sw.coop.active, null, { timeout: 30000 });
  // a hand for each page
  for (const [i, x] of pages.entries()) {
    await x.f.evaluate((i) => {
      const { rig, vm, game, world, camera, THREE } = window.__sw;
      const zs = vm.zombies, ray = new THREE.Raycaster();
      const soak = (window.__soak = { frames: 0, shots: 0, t0: performance.now() });
      const count = () => { soak.frames++; requestAnimationFrame(count); };
      requestAnimationFrame(count);
      let dir = i % 2 ? 1 : -1, n = 0;
      setInterval(() => {
        game.safe = 1e9;
        vm.reserve = 45;
        vm.ammo = vm.mag;
        // walking the corridor up and down, a metre and a half a second
        if (rig.pos.x > 11.5) dir = -1;
        if (rig.pos.x < 2 + i * 0.6) dir = 1;
        const at = zs.nav.nearest(rig.pos.x + dir * 0.15, -0.3 + i * 0.35) ?? [rig.pos.x + dir * 0.15, rig.pos.z];
        rig.pos.x = at[0];
        rig.pos.z = at[1];
        rig.yaw = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        if (++n % 3) return;
        const from = camera.position.clone();
        let best = null;
        for (const z of zs.all) {
          if (z.state === 'gone' || z.state === 'dead') continue;
          const p = z.hips.getWorldPosition(new THREE.Vector3()), off = p.distanceTo(from);
          if (off > 9) continue;
          ray.set(from, p.clone().sub(from).normalize());
          ray.far = off;
          if (ray.intersectObjects(world.solid, false).length) continue;
          if (!best || off < best.off) best = { p, off };
        }
        if (!best) return;
        best.p.y += 0.2;
        const d = best.p.sub(from).normalize();
        vm.shots.fire(from.clone().addScaledVector(d, 0.4), d, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
        game.scored(vm.shots.lastBody);
        soak.shots++;
      }, 100);
    }, i);
  }
  const look = (x) => x.f.evaluate(() => {
    const { vm, game, net, coop } = window.__sw, zs = vm.zombies, s = window.__soak;
    return { t: performance.now(), wave: game.wave, killed: game.killed, points: game.points, frames: s.frames, said: net.said, errors: net.state.errors ?? 0, lastError: net.state.lastError ?? null, host: net.isHost,
      z: zs.all.filter((z) => z.state !== 'gone' && z.state !== 'dead').map((z) => [z.index, z.group.position.x, z.group.position.z, z.hp, z.state]), mates: [...coop.mates.values()].map((m) => [m.pos.x, m.pos.z]), me: [window.__sw.rig.pos.x, window.__sw.rig.pos.z] };
  });
  const apart = [], lacking = [], mateOff = [];
  let was = await Promise.all(pages.map(look));
  const first = was;
  for (let t = 0; t < SECONDS; t += 2) {
    await sleep(2000);
    const now = await Promise.all(pages.map(look));
    const a = now[0];
    for (const b of now.slice(1)) {
      for (const [i, x, z] of a.z) {
        const o = b.z.find((q) => q[0] === i);
        if (o) apart.push(Math.hypot(o[1] - x, o[2] - z));
      }
      lacking.push(a.z.filter(([i]) => !b.z.some((q) => q[0] === i)).length + b.z.filter(([i]) => !a.z.some((q) => q[0] === i)).length);
      // (where the host has this page's player, against where they are)
    }
    if (now[1] && a.mates[0]) mateOff.push(Math.hypot(a.mates[0][0] - now[1].me[0], a.mates[0][1] - now[1].me[1]));
    was = now;
  }
  const pct = (list, p) => { const s = [...list].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };
  const N = String.fromCharCode(10);
  console.log(`${PAGES} pages, ${SECONDS} s`);
  for (const [i, x] of pages.entries()) {
    const span = (was[i].t - first[i].t) / 1000;
    console.log(`  ${x.name}${was[i].host ? ' (host)' : ''}: ${((was[i].frames - first[i].frames) / span).toFixed(0)} frames a second, ${((was[i].said - first[i].said) / span).toFixed(1)} messages a second, the room refused ${was[i].errors}${was[i].lastError ? ' (' + was[i].lastError + ')' : ''}, wave ${was[i].wave}, ${was[i].killed} seen put down, ${was[i].points} points`);
  }
  console.log(`  the same creature on two pages: ${apart.length} looks; half within ${pct(apart, 0.5).toFixed(2)} m, nine in ten within ${pct(apart, 0.9).toFixed(2)} m, the worst ${Math.max(0, ...apart).toFixed(2)} m`);
  console.log(`  creatures one page had and another lacked: at ${lacking.filter((n) => n > 0).length} of ${lacking.length} looks (${lacking.reduce((a, b) => a + b, 0)} in all)`);
  console.log(`  where the host has the second player, against where they are: half within ${pct(mateOff, 0.5).toFixed(2)} m, the worst ${Math.max(0, ...mateOff).toFixed(2)} m`);
  console.log(errors.length ? [...new Set(errors)].join(N) : 'no page errors');
} finally {
  await browser.close();
}
