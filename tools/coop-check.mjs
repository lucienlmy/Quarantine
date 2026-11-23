// Several of you in one building, each in a browser of their own, through Patch's rooms on this PC: that a room is
// made and found by its link; that the host's START puts everyone into the same run, each in a place of their own;
// that each sees where the others are; that the creatures the host puts in are in everyone's building, the same ones
// in the same places; that a round one of you fires hurts the same creature on every page; that a door one of you
// pays for opens for all; that the third blow puts you down and not out, that one of the others gets you up, and
// that with everyone down it is over for everyone; and that the host can begin again. With stills.
//   node tools/coop-check.mjs [http://localhost:5553/quarantine/] [--size 960x540] [--three]
// Needs `node tools/rig.mjs` running (Patch's game host and the stand-in play page), after a build. Headless and
// muted; every page runs on its own clock, as played. Nobody is signed in here, so players are guests.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(fileURLToPath(import.meta.url), '..', '..'), out = resolve(here, 'shots/coop');
const args = process.argv.slice(2), flag = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const url = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5553/quarantine/', [W, H] = flag('size', '960x540').split('x').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, stills = 0;
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); };
const all = [];
try {
  const open = async (name, at = url) => {
    const p = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage(), problems = [];
    p.on('pageerror', (e) => problems.push(`${name} pageerror: ` + e.message.slice(0, 300) + ' ' + (e.stack ?? '').split(String.fromCharCode(10)).slice(1, 3).join(' | ').slice(0, 300)));
    await p.goto(at + (at.includes('?') ? '&' : '?') + 'dpr=0.6&shutter=1');
    await p.waitForFunction(() => document.querySelector('iframe')?.src);
    const f = p.frames().find((x) => x !== p.mainFrame());
    await f.waitForFunction(() => window.__sw?.ready && window.__sw.menu && window.__sw.menu.state !== 'wait', null, { timeout: 180000 });
    await p.locator('iframe').focus(); // (so that what is pressed goes to the game, as it does once someone has clicked in it)
    const x = { name, p, f, problems };
    all.push(x);
    return x;
  };
  const shot = async (who, label) => { await who.p.screenshot({ path: resolve(out, `${++stills}-${who.name}-${label}.png`) }); console.log(`  still ${stills}: ${who.name}, ${label}`); };
  const until = async (x, fn, arg = null, ms = 20000) => { try { await x.f.waitForFunction(fn, arg, { timeout: ms }); return true; } catch { return false; } };
  const st = (x) => x.f.evaluate(() => {
    const { menu, net, coop, game, rig, vm, doors } = window.__sw;
    const zs = vm.zombies;
    return { state: menu.state, page: menu.page, phase: net.state.phase, code: net.state.code, host: net.state.host, players: net.state.players.length, active: coop.active, unit: coop.unit,
      at: [rig.pos.x, rig.pos.z].map((n) => Math.round(n * 100) / 100), wave: game.wave, down: !!game.down, dead: game.dead, hurt: game.hurt,
      mates: [...coop.mates.values()].map((m) => ({ name: m.name, live: m.live, down: m.down, at: [m.pos.x, m.pos.z].map((n) => Math.round(n * 100) / 100) })),
      z: zs.all.filter((z) => z.state !== 'gone' && z.state !== 'dead').map((z) => ({ i: z.index, hp: z.hp, way: z.style?.name, at: [z.group.position.x, z.group.position.z].map((n) => Math.round(n * 10) / 10), after: z.prey ? z.prey.name : 'me', whom: z.prey ? z.prey.id : net.me })),
      doors: doors.list.filter((d) => d.open).map((d) => d.id), rows: [...document.querySelectorAll('#osd .row')].map((r) => r.textContent.trim()), lines: document.querySelector('#osd .lines')?.innerText ?? '', mateLines: document.getElementById('mates').innerText, endAgain: document.getElementById('end-again').textContent };
  });
  // (a key, given to the game itself: Patch's own layer over a game keeps Esc for itself, and a browser worked from here does not always put its keys into the game's frame)
  const key = (x, code, held = 0) => x.f.evaluate(async ([code, held]) => { document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true })); if (held) await new Promise((r) => setTimeout(r, held)); document.body.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); }, [code, held]);
  const choose = (x, name) => x.f.evaluate((name) => { const rows = [...document.querySelectorAll('#osd .row')]; const r = rows.find((e) => e.textContent.includes(name)); r?.click(); return !!r; }, name);

  // --- a room, and who is in it ---
  const A = await open('A');
  await until(A, () => window.__sw.menu.state === 'title');
  let a = await st(A);
  check('on Patch the title offers playing together', a.rows.some((r) => r.includes('PLAY TOGETHER')), a.rows.join(' / '));
  await choose(A, 'PLAY TOGETHER');
  await sleep(300);
  await shot(A, 'together');
  await choose(A, 'CREATE ROOM');
  check('A has a room of their own', await until(A, () => window.__sw.net.state.phase === 'lobby' && window.__sw.menu.page === 'room'), JSON.stringify((await st(A)).rows));
  const link = await A.f.evaluate(async () => (await window.__sw.net.invite()).link);
  console.log('  the invite link: ' + link);
  const B = await open('B', link);
  const C = args.includes('--three') ? await open('C', link) : null;
  const n = C ? 3 : 2;
  check('whoever opens the link is in the room', await until(B, (n) => window.__sw.net.state.players.length === n && window.__sw.menu.page === 'room', n) && await until(A, (n) => window.__sw.net.state.players.length === n, n), `A sees ${(await st(A)).players}, B sees ${(await st(B)).players}`);
  await sleep(400);
  await shot(A, 'room-host');
  await shot(B, 'room-guest');
  a = await st(A);
  const b0 = await st(B);
  check('only the host can start', a.rows.some((r) => r.includes('START')) && !b0.rows.some((r) => r.includes('START')), `A: ${a.rows.join(' / ')} | B: ${b0.rows.join(' / ')} | ${b0.lines.replace(/\s+/g, ' ')}`);

  // --- a run ---
  await choose(A, 'START');
  const playing = async (x) => until(x, () => window.__sw.menu.state === 'play' && window.__sw.coop.active, null, 30000);
  check('START puts everyone into the run', (await playing(A)) && (await playing(B)) && (!C || await playing(C)));
  // (nobody is hurt by what comes, until this check hurts them itself)
  for (const x of all) await x.f.evaluate(() => { window.__sw.game.safe = 1e9; });
  await sleep(1500);
  a = await st(A);
  let b = await st(B);
  check('each in a place of their own', Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 0.4, `A ${a.at}, B ${b.at}`);
  check('each sees where the other is', a.mates.some((m) => m.live && Math.hypot(m.at[0] - b.at[0], m.at[1] - b.at[1]) < 0.3) && b.mates.some((m) => m.live && Math.hypot(m.at[0] - a.at[0], m.at[1] - a.at[1]) < 0.3), `A has B at ${a.mates[0]?.at}, B has A at ${b.mates[0]?.at}`);
  // B walks: A sees it
  await key(B, 'KeyW', 1500);
  await sleep(500);
  a = await st(A);
  b = await st(B);
  check('one walks, and the other sees them go', Math.hypot(b.at[0] - b0.at[0], b.at[1] - b0.at[1]) > 1, `B now ${b.at}; A has them at ${a.mates.find((m) => m.live)?.at}`);
  check('... to where they are', a.mates.some((m) => Math.hypot(m.at[0] - b.at[0], m.at[1] - b.at[1]) < 0.35), `${JSON.stringify(a.mates.map((m) => m.at))} against ${b.at}`);

  // --- the creatures: the same ones, everywhere ---
  check('the first wave comes, for everyone', await until(A, () => window.__sw.game.wave === 1 && window.__sw.vm.zombies.alive() > 0, null, 20000) && await until(B, () => window.__sw.game.wave === 1 && window.__sw.vm.zombies.alive() > 0, null, 8000));
  await sleep(1200);
  a = await st(A);
  await until(B, (ids) => ids.every((i) => { const z = window.__sw.vm.zombies.all[i]; return z.state !== 'gone' && z.state !== 'dead'; }), a.z.map((z) => z.i), 2000);
  b = await st(B);
  const same = a.z.length > 0 && a.z.every((z) => b.z.some((o) => o.i === z.i && o.way === z.way));
  check('the same ones, coming the same way, on both pages', same, `A ${JSON.stringify(a.z)} | B ${JSON.stringify(b.z)}`);
  const apart = a.z.map((z) => { const o = b.z.find((q) => q.i === z.i); return o ? Math.hypot(o.at[0] - z.at[0], o.at[1] - z.at[1]) : 99; });
  check('in much the same places', apart.length > 0 && Math.max(...apart) < 1.6, apart.map((d) => d.toFixed(1)).join(', ') + ' m apart');
  // (the host may change its mind about whom one is after, and the others hear of it a moment later: looked at a few times)
  let agreed = false;
  for (let k = 0; k < 8 && !agreed; k++) {
    const [x, y] = [await st(A), await st(B)];
    agreed = x.z.length > 0 && x.z.every((z) => { const o = y.z.find((q) => q.i === z.i); return o && z.whom === o.whom; });
    if (!agreed) await sleep(250);
  }
  check('each is after one of you, and both pages agree which', agreed, `A ${a.z.map((z) => z.after)} | B ${b.z.map((z) => z.after)}`);
  await shot(A, 'run');
  await shot(B, 'run');

  // --- a round of B's goes into one of them on A's page too ---
  const target = b.z[0];
  const heardBefore = await A.f.evaluate(() => window.__sw.audio.groups?.shot ?? 0);
  if (target) {
    const fired = await B.f.evaluate((i) => {
      const { vm, THREE } = window.__sw, z = vm.zombies.all[i];
      const p = z.hips.getWorldPosition(new THREE.Vector3());
      const from = p.clone().add(new THREE.Vector3(0.9, 0.1, 0));
      const dir = p.clone().sub(from).normalize();
      const hp = z.hp;
      vm.shots.fire(from, dir, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
      return { hp, now: z.hp, body: !!vm.shots.lastBody };
    }, target.i);
    const told = await until(A, ([i, hp]) => { const z = window.__sw.vm.zombies.all[i]; return z.hp < hp || z.state === 'dead'; }, [target.i, fired.hp], 4000);
    check("a round of B's goes into the same one on A's page", fired.body && fired.now < fired.hp && told, `on B ${fired.hp} -> ${fired.now}; on A ${(await st(A)).z.find((z) => z.i === target.i)?.hp ?? 'down'}`);
    check('and is heard there, from where B is', await until(A, (n) => (window.__sw.audio.groups?.shot ?? 0) > n, heardBefore, 3000));
  } else check('a creature to shoot at', false);

  // --- the menu, with others: over a game that goes on ---
  await key(B, 'Tab');
  await sleep(300);
  b = await st(B);
  const saidThen = await B.f.evaluate(() => window.__sw.net.said);
  await sleep(1000);
  const saidNow = await B.f.evaluate(() => window.__sw.net.said);
  check('Tab brings the menu, and nothing is held', b.state === 'pause' && b.rows.some((r) => r.includes('LEAVE ROOM')) && !b.rows.some((r) => r.includes('START OVER')) && saidNow - saidThen > 10 && !(await B.f.evaluate(() => document.body.classList.contains('paused') || window.__sw.audio.held)), `${b.rows.join(' / ')}; ${saidNow - saidThen} messages in a second`);
  await shot(B, 'menu');
  await key(B, 'Tab');
  await sleep(300);
  b = await st(B);
  check('and Tab again puts it away', b.state === 'play', `${b.state} ${b.page} ${b.rows.join(' / ')} | ${await B.f.evaluate(() => document.getElementById('osd-foot').textContent + ' locked:' + (document.pointerLockElement ? 1 : 0))}`);

  // --- a door one pays for opens for all ---
  const door = await B.f.evaluate(() => { const { doors, game } = window.__sw; const d = doors.list.find((x) => !x.open && !x.power); if (!d) return null; doors.open(d.id); game.coop.tell(['d', d.id]); return d.id; });
  check('a door one of you opens is open for the other', !!door && await until(A, (id) => window.__sw.doors.list.find((d) => d.id === id)?.open, door, 4000), String(door));

  // --- down, and got up ---
  const hurt = (x) => x.f.evaluate(() => { const { vm, game } = window.__sw; game.safe = 0; for (let i = 0; i < 3; i++) vm.zombies.onBlow(null); return { down: !!game.down, dead: game.dead }; });
  const hb = await hurt(B);
  check('three blows put B down, not out', hb.down && !hb.dead, JSON.stringify(hb));
  check('and A is told', await until(A, () => [...window.__sw.coop.mates.values()].some((m) => m.down), null, 4000), (await st(A)).mateLines.replace(/\s+/g, ' '));
  await sleep(700);
  await shot(B, 'down');
  await shot(A, 'mate-down');
  // A goes to B and gets them up
  await A.f.evaluate(() => { const { rig, coop, game } = window.__sw; const m = [...coop.mates.values()].find((x) => x.down); rig.pos.set(m.pos.x - 0.9, 0, m.pos.z); rig.yaw = -Math.PI / 2; game.safe = 99; });
  await sleep(400);
  a = await st(A);
  const offer = await A.f.evaluate(() => window.__sw.game.prompt());
  check('standing over them, A is offered to get them up', /GET .* UP/.test(offer), offer);
  await A.f.evaluate(() => window.__sw.game.use());
  await sleep(1200);
  const going = await A.f.evaluate(() => window.__sw.game.prompt());
  check('which takes a few seconds, and says how far along', /GETTING/.test(going), going);
  check('and B is on their feet again', await until(B, () => !window.__sw.game.down && !window.__sw.rig.dead, null, 6000), JSON.stringify(await hurt.call ? {} : {}));
  check('as A sees', await until(A, () => ![...window.__sw.coop.mates.values()].some((m) => m.down), null, 4000));

  // --- everyone down: over, for everyone ---
  await B.f.evaluate(() => { window.__sw.game.safe = 0; });
  await hurt(B);
  await until(A, () => [...window.__sw.coop.mates.values()].some((m) => m.down), null, 4000);
  if (C) { await hurt(C); await sleep(600); }
  const seenByA = JSON.stringify((await st(A)).mates.map((m) => [m.name, m.live, m.down]));
  const ha = await hurt(A);
  check('the last of you down is the end', ha.dead, JSON.stringify(ha) + ' having seen ' + seenByA);
  check('for everyone', await until(B, () => window.__sw.game.dead, null, 4000));
  await sleep(3200);
  await shot(B, 'over');
  a = await st(A);
  b = await st(B);
  const team = await B.f.evaluate(() => document.getElementById('end-team').textContent);
  check('and each sees how many each of you put down', /YOU\s+\d+/.test(team) && team.split(String.fromCharCode(10)).length === n, team.replace(/\s+/g, ' '));
  check('the host is offered another go, the rest wait for them', /AGAIN/.test(a.endAgain) && /WAITING/.test(b.endAgain), `A: ${a.endAgain} | B: ${b.endAgain}`);
  await key(A, 'KeyX');
  await sleep(300);
  check('the host begins again, and everyone is in the new run', await until(A, () => !window.__sw.game.dead && window.__sw.game.wave === 0, null, 6000) && await until(B, () => !window.__sw.game.dead && !window.__sw.game.down && window.__sw.game.wave === 0, null, 6000));

  // --- leaving ---
  for (const x of all) await x.f.evaluate(() => { window.__sw.game.safe = 1e9; });
  await B.f.evaluate(() => window.__sw.net.leave());
  check('one leaves: back at their title, and gone from the other page', await until(B, () => window.__sw.menu.state === 'title' && !window.__sw.coop.active, null, 6000) && await until(A, (n) => window.__sw.coop.mates.size === n - 2, n, 6000), `B ${(await st(B)).state}, A has ${(await st(A)).mates.length} with them`);
  // --- coming late: into the run as it stands ---
  await until(A, () => window.__sw.game.wave >= 1 && window.__sw.vm.zombies.alive() > 0, null, 25000);
  const doorA = await A.f.evaluate(() => { const { doors, game } = window.__sw; const d = doors.list.find((x) => !x.open && !x.power); if (d) { doors.open(d.id); game.coop.tell(['d', d.id]); } return d?.id ?? null; });
  const D = await open('D', link);
  check('someone who comes while a run is on is put into it', await until(D, () => window.__sw.menu.state === 'play' && window.__sw.coop.active, null, 40000), (await st(D)).state);
  check('and finds it as it stands: the wave, the doors, the creatures', await until(D, (id) => window.__sw.game.wave >= 1 && window.__sw.vm.zombies.alive() > 0 && (!id || window.__sw.doors.list.find((d) => d.id === id)?.open), doorA, 8000), JSON.stringify({ wave: (await st(D)).wave, doors: (await st(D)).doors, z: (await st(D)).z.length }));
  check('the host sees them', await until(A, () => [...window.__sw.coop.mates.values()].some((m) => m.live), null, 6000));
  await sleep(600);
  await shot(D, 'late');
  // --- the host goes: whoever is left carries on ---
  const before = await st(D);
  await A.f.evaluate(() => window.__sw.net.leave());
  // (whoever has been in the room longest is host next: the third of you where there is one, or the one who came late)
  const next = C ?? D;
  check('the host leaves, and one of those left is host', await until(next, (n) => window.__sw.net.isHost && window.__sw.coop.mates.size === n, C ? 1 : 0, 12000), JSON.stringify({ host: (await st(next)).host, mates: (await st(next)).mates.length }));
  await next.f.evaluate(() => { const { vm, game, THREE } = window.__sw; game.safe = 1e9; for (const z of vm.zombies.all) if (z.state !== 'gone' && z.state !== 'dead') { z.hp = 0; vm.zombies.hit({ z, head: false, point: z.hips.getWorldPosition(new THREE.Vector3()), dir: null, heavier: false }); } game.left = 0; game.pause = 1; });
  check('and the waves go on from there', await until(next, (w) => window.__sw.game.wave > w && window.__sw.vm.zombies.alive() > 0, before.wave, 25000), `wave ${before.wave} -> ${(await st(next)).wave}`);
  if (C) check('for the others too', await until(D, (w) => window.__sw.game.wave > w, before.wave, 8000), `D at wave ${(await st(D)).wave}`);
  // --- a quick match: whoever else is looking ---
  const E = await open('E');
  await until(E, () => window.__sw.menu.state === 'title');
  await E.f.evaluate(() => window.__sw.net.quick());
  check('a quick match with nobody about waits in a room', await until(E, () => window.__sw.net.state.phase === 'lobby' && window.__sw.net.state.quick && window.__sw.menu.page === 'room', null, 8000), (await st(E)).lines.replace(/\s+/g, ' '));
  const G = await open('G');
  await until(G, () => window.__sw.menu.state === 'title');
  await G.f.evaluate(() => window.__sw.net.quick());
  check('a second one looking lands in the same room', await until(G, (code) => window.__sw.net.state.code === code, (await st(E)).code, 8000), `${(await st(E)).code} and ${(await st(G)).code}`);
  check('and it begins by itself', (await until(E, () => window.__sw.menu.state === 'play' && window.__sw.coop.active, null, 20000)) && (await until(G, () => window.__sw.menu.state === 'play' && window.__sw.coop.active, null, 8000)));
  for (const x of all) for (const p of x.problems) { fails++; console.log('FAIL ' + p); }
} finally {
  await browser.close();
}
console.log(fails ? `${fails} FAILED` : 'all pass', '-', out);
