// The game's controls, tried: the keyboard (E uses, F is the torch and nothing else, Z and C lean, X only once a
// game is over) and a made-up controller, as a PlayStation one and as an Xbox one (Square / X uses or reloads, D-pad
// up is the torch, nothing else puts it out, nothing restarts a game by accident), and what each is told its
// controls are called.   node tools/controls-check.mjs   (DIST=dist-try for a trial build)
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const root = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), process.env.DIST ?? 'dist');
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
let bad = 0;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`); if (!ok) bad++; };
const open = async (padId) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('pageerror', (e) => { console.log('PAGE ERROR', e.message.slice(0, 300)); bad++; });
  if (padId) await page.addInitScript((id) => {
    window.__gp = { id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
    window.__gp.vibrationActuator = { playEffect: () => Promise.resolve() };
    navigator.getGamepads = () => [window.__gp];
  }, padId);
  await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.5&ss=1&game`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 120000 });
  // (nobody comes; plenty to spend; stood at the ammunition in the stair hall, short of rounds, turned toward it)
  await page.evaluate(() => {
    const { game, rig, vm, world, tick } = window.__sw;
    game.pause = 1e9;
    game.points = 5000;
    const t = world.meta.ammo[0].at;
    rig.pos.set(t[0] - 0.9, 0, t[2]);
    rig.yaw = -Math.PI / 2;
    vm.reserve = 10;
    for (let i = 0; i < 20; i++) tick(1 / 60);
  });
  return page;
};
const frames = (page, n = 6) => page.evaluate((n) => { for (let i = 0; i < n; i++) window.__sw.tick(1 / 60); }, n);
const state = (page) => page.evaluate(() => { const { game, vm, rig, input, pad } = window.__sw; return { prompt: game.prompt(), torch: vm.torch.on, reserve: vm.reserve, ammo: vm.ammo, reloading: vm.reloading, points: game.points, lean: input.held || pad.lean, wave: game.wave, again: document.getElementById('end-again').textContent, muted: window.__sw.audio.muted ?? null }; });
const press = async (page, i, n = 4) => {
  await page.evaluate((i) => { const b = window.__gp.buttons[i]; b.pressed = true; b.value = 1; }, i);
  await frames(page, n);
  await page.evaluate((i) => { const b = window.__gp.buttons[i]; b.pressed = false; b.value = 0; }, i);
  await frames(page, 3);
};
const away = (page) => page.evaluate(() => { const { rig, tick } = window.__sw; rig.pos.set(16.5, 0, -1.5); rig.yaw = Math.PI / 2; for (let i = 0; i < 10; i++) tick(1 / 60); });
try {
  // ---- the keyboard ----
  console.log('the keyboard');
  let page = await open(null), a = await state(page), b;
  check('what is in front of you is offered on E', /^E /.test(a.prompt), a.prompt);
  await page.keyboard.press('KeyF'); await frames(page); b = await state(page);
  check('F puts the torch out, and buys nothing', b.torch !== a.torch && b.reserve === a.reserve && b.points === a.points, `torch ${a.torch} -> ${b.torch}, rounds carried ${a.reserve} -> ${b.reserve}`);
  await page.keyboard.press('KeyF'); await frames(page); a = await state(page);
  await page.keyboard.press('KeyE'); await frames(page); b = await state(page);
  check('E buys, and leaves the torch alone', b.reserve > a.reserve && b.points < a.points && b.torch === a.torch, `rounds carried ${a.reserve} -> ${b.reserve}, points ${a.points} -> ${b.points}`);
  await page.keyboard.down('KeyZ'); await frames(page, 20); const z = await state(page); await page.keyboard.up('KeyZ');
  await page.waitForTimeout(260); await page.keyboard.down('KeyC'); await frames(page, 20); const c = await state(page); await page.keyboard.up('KeyC');
  check('Z leans left and C right', z.lean === -1 && c.lean === 1, `${z.lean}, ${c.lean}`);
  await page.keyboard.down('KeyQ'); await frames(page, 10); const q = await state(page); await page.keyboard.up('KeyQ');
  check('Q no longer leans', q.lean !== -1, String(q.lean));
  a = await state(page);
  await page.keyboard.press('KeyX'); await frames(page); b = await state(page);
  check('X in the middle of a game does not begin it again', b.points === a.points, `points ${a.points} -> ${b.points}`);
  check('at its end the keyboard is told X', /^X /.test(b.again), b.again);
  await page.close();

  // ---- a controller, as each make ----
  for (const [make, id, use, again] of [['a PlayStation controller', 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', '□', '✕'], ['an Xbox controller', 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'X', 'A']]) {
    console.log(make);
    page = await open(id);
    await press(page, 4); // (a shoulder button: it is now what is in use)
    a = await state(page);
    check(`what is in front of you is offered on ${use}`, a.prompt.startsWith(`${use} `), a.prompt);
    check(`and beginning again on ${again}`, a.again.startsWith(`${again} `), a.again);
    await press(page, 3); b = await state(page);
    check('Triangle / Y does nothing: the torch stays on', b.torch === a.torch && b.reserve === a.reserve, `torch ${b.torch}`);
    await press(page, 12); b = await state(page);
    check('D-pad up is the torch', b.torch !== a.torch, `torch ${a.torch} -> ${b.torch}`);
    await press(page, 12); a = await state(page);
    await press(page, 2); b = await state(page);
    check(`${use} buys what is in front of you, and does not reload`, b.reserve > a.reserve && !b.reloading && b.torch === a.torch, `rounds carried ${a.reserve} -> ${b.reserve}`);
    // (a round gone from the pistol, so that there is something to load)
    await page.evaluate(() => { window.__sw.vm.ammo -= 3; });
    a = await state(page);
    await press(page, 2); b = await state(page);
    check(`${use} again, with all the rounds you can carry: nothing to buy, so it reloads`, b.reloading && b.points === a.points, `prompt ${a.prompt}; reloading ${b.reloading}`);
    await page.evaluate(() => { const { vm } = window.__sw; vm.refill(); vm.ammo -= 3; });
    await away(page);
    await press(page, 2); b = await state(page);
    check(`${use} with nothing in front of you reloads`, b.reloading && b.prompt === '', `reloading ${b.reloading}`);
    a = await state(page);
    await press(page, 13); await press(page, 0); b = await state(page);
    check('D-pad down and Cross / A do not begin a game again while it is played', b.points === a.points && b.ammo === a.ammo, `points ${a.points} -> ${b.points}`);
    const url = page.url();
    await press(page, 8);
    check('Share / View does not leave the game', page.url() === url);
    await page.close();
  }
  console.log(bad ? `${bad} failed` : 'all pass');
} finally {
  await browser.close();
  server.close();
}
process.exitCode = bad ? 1 : 0;
