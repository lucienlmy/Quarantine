// The loading screen, the title and the menus, checked headless and muted with the clock driven from here: that the
// page opens on its title with nobody in the building and nothing counted; that the menu is worked by the keys and
// keeps what is set; that somebody comes to stand down the corridor and goes again without ever coming at the camera;
// that START RECORDING picks the camera up and the game begins; that it can be held and resumed; and that END
// RECORDING is the title again. Then stills of each screen.
//   node tools/title-check.mjs [out folder for the stills] [more of the query]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/title');
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg', '.md': 'text/plain' };
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const NL = String.fromCharCode(10);
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const lines = [];
const ok = (what, pass, more = '') => lines.push(`${pass ? 'ok  ' : 'FAIL'} ${what}${more ? ': ' + more : ''}`);
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
await page.addInitScript(() => { try { localStorage.removeItem('stairwell.settings'); } catch {} });
const url = `http://127.0.0.1:${server.address().port}/?step&menu&dpr=1&shutter=1&game&night&figure=3${process.argv[3] ? '&' + process.argv[3] : ''}`;
page.goto(url).catch(() => {});
// the camera coming on: looked at a few times while the place is made
let boots = 0;
for (let i = 0; i < 60; i++) {
  await page.waitForTimeout(350);
  const text = await page.evaluate(() => document.getElementById('boot-text')?.textContent ?? '').catch(() => '');
  const rows = text.split(String.fromCharCode(10)).filter((l) => /\.\.\. \S/.test(l)).length;
  if (rows >= 2 && boots === 0) { await shot('1-boot'); boots = rows; }
  if (await page.evaluate(() => !!window.__sw?.menu).catch(() => false)) break;
}
ok('the camera is seen coming on while the place is made', boots >= 2, `${boots} lines done when it was looked at`);
await page.waitForFunction(() => window.__sw?.ready && window.__sw.menu, null, { timeout: 180000 });
const run = (s) => page.evaluate((s) => { for (let i = 0; i < Math.round(s * 60); i++) window.__sw.frame(1 / 60); window.__sw.renderer.getContext().finish(); }, s);
const state = () => page.evaluate(() => {
  const { menu, rig, vm, game, audio } = window.__sw;
  const zs = vm.zombies;
  return { state: menu.state, page: menu.page, sel: menu.sel, mix: rig.set?.mix ?? null, laid: !!vm.laid, lower: vm.lower, hold: !!game.hold, wave: game.wave, alive: zs.alive(), fig: menu.fig.z ? { x: menu.fig.z.group.position.x, z: menu.fig.z.group.position.z, state: menu.fig.z.state } : null,
    shown: document.getElementById('osd').classList.contains('shown'), menuClass: document.body.classList.contains('menu'), paused: document.body.classList.contains('paused'), unit: document.getElementById('unit').textContent, stage: document.getElementById('stage').textContent,
    rows: [...document.querySelectorAll('#osd .row')].map((r) => r.textContent.trim()), on: document.querySelector('#osd .row.on')?.textContent.trim() ?? '', name: document.getElementById('osd-name').textContent,
    uis: audio.uis ?? 0, music: audio.music.level, piece: audio.music.playing?.name ?? null, held: audio.held, torch: vm.torch.on, set: localStorage.getItem('stairwell.settings'), boot: document.getElementById('boot')?.className ?? null, cam: window.__sw.camera.position.toArray().map((n) => Math.round(n * 100) / 100), clock: document.getElementById('stamp').textContent };
  });
await page.waitForTimeout(400);
let s = await state();
ok('it opens by itself where sound may start by itself', s.state === 'reveal' || s.state === 'title', s.state);
await run(2.6);
await page.waitForTimeout(1700); // (the dark lifts off it in real time)
s = await state();
ok('then it is the title', s.state === 'title' && s.shown && s.menuClass, `${s.name}, ${s.rows.join(' / ')}`);
ok('four things to choose, the first of them chosen', s.rows.length === 4 && /START RECORDING/.test(s.on), s.on);
ok('the camera is on the floor and the pistol lies by itself', s.mix === 1 && s.laid && s.cam[1] < 0.3, `camera ${s.cam.join(', ')}`);
ok('it is on standby, nobody in the building, nothing counted', s.hold && s.wave === 0 && s.alive === 0 && /STANDBY/.test(s.stage) && /○/.test(s.unit), `${s.unit} / ${s.stage}`);
ok('the music is asked for', s.music === 1, `piece ${s.piece ?? 'not yet playing'}`);
await shot('2-title');
// somebody comes to stand down the corridor (three seconds in, for this check), and stays where they are
await run(3.3);
s = await state();
ok('the torch falters and somebody is standing down the corridor', !!s.fig && s.fig.state === 'wait', s.fig ? `${(s.fig.x - s.cam[0]).toFixed(1)} m off` : 'nobody');
const stood = s.fig ?? { x: 0, z: 0 };
await run(2.5);
s = await state();
ok('they stay where they stand', !!s.fig && Math.hypot(s.fig.x - stood.x, s.fig.z - stood.z) < 0.05 && s.fig.state === 'wait' && s.torch);
await shot('3-title-figure');
await run(8.0);
s = await state();
ok('and are gone again', !s.fig && s.alive === 0);
// nearer each time: the third is turned toward you
await page.evaluate(() => { window.__sw.menu.fig.n = 3; window.__sw.menu.fig.wait = 0.2; });
await run(1.4);
s = await state();
ok('nearer the fourth time', !!s.fig && s.fig.x - s.cam[0] < 5, s.fig ? `${(s.fig.x - s.cam[0]).toFixed(1)} m off` : 'nobody');
await shot('4-title-figure-near');
await page.evaluate(() => { const { menu, vm } = window.__sw; vm.zombies.away(menu.fig.z); menu.fig.z = null; menu.fig.wait = 60; menu.fig.flick = null; vm.torch.on = true; });
await run(0.5);
// the menu
const before = s.uis;
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
s = await state();
ok('the arrows move the line chosen', /SETTINGS/.test(s.on), s.on);
ok('and are heard', s.uis >= before + 2, `${s.uis - before} sounds`);
await page.keyboard.press('Enter');
s = await state();
ok('SETTINGS opens', s.page === 'settings' && s.rows.length === 11 && s.rows.some((r) => r.startsWith('QUALITY')), s.rows.map((r) => r.split(/\s{2,}|◀/)[0]).join(', '));
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(500);
s = await state();
const kept = JSON.parse(s.set ?? '{}');
ok('what is set is kept', Math.abs(kept.sound - 0.8) < 1e-6 && kept.piece === 1, s.set);
ok('and the piece changes', s.piece === 'music_01' || s.piece === 'music_00', String(s.piece));
ok('the sound is as loud as it was set', Math.abs((await page.evaluate(() => window.__sw.audio.volume)) - 0.8) < 1e-6);
await run(0.2);
await shot('5-settings');
await page.keyboard.press('Escape');
await page.keyboard.press('ArrowUp');
await page.keyboard.press('Enter');
s = await state();
ok('CONTROLS opens', s.page === 'controls', s.rows.join(' / '));
await run(0.2);
await shot('6-controls');
await page.keyboard.press('Escape');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
s = await state();
ok('CREDITS opens', s.page === 'credits');
await run(0.2);
await shot('7-credits');
await page.keyboard.press('Escape');
await page.keyboard.press('ArrowUp');
await page.keyboard.press('ArrowUp');
await page.keyboard.press('ArrowUp');
s = await state();
ok('back at the first line', /START RECORDING/.test(s.on) && s.page === 'main', s.on);
// the game begins
await page.keyboard.press('Enter');
await page.waitForTimeout(100);
s = await state();
ok('START RECORDING: the camera is being picked up', s.state === 'start' && !s.menuClass && /●/.test(s.unit) && s.music === 0, `${s.state}, ${s.unit}`);
await run(0.45);
await shot('8-picked-up');
await run(1.2);
s = await state();
ok('and is worn, the pistol in your hands', s.state === 'play' && s.mix === null && !s.laid && s.lower === 0 && s.cam[1] > 1.2 && !s.hold, `camera ${s.cam.join(', ')}`);
await run(7);
s = await state();
ok('the first wave comes', s.wave === 1 && s.alive >= 1, `wave ${s.wave}, ${s.alive} of them`);
await shot('9-play');
// held, and gone on with
const clockBefore = s.clock;
await page.keyboard.press('Escape');
s = await state();
ok('Esc holds it', s.state === 'pause' && s.paused && s.held && /❚/.test(s.unit) && s.rows.length === 6, s.rows.join(' / '));
await run(1.5);
s = await state();
ok('nothing moves while it is held', s.clock === clockBefore, s.clock);
await page.waitForTimeout(400);
await shot('10-pause');
await page.keyboard.press('Enter');
await page.waitForTimeout(100);
s = await state();
ok('RESUME goes on', s.state === 'play' && !s.paused && !s.held);
await run(0.5);
await page.keyboard.press('Escape');
for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
s = await state();
ok('the last line is END RECORDING', /END RECORDING/.test(s.on), s.on);
await page.keyboard.press('Enter');
await run(0.5);
s = await state();
ok('which is the title again, nobody in the building', s.state === 'title' && s.hold && s.alive === 0 && s.wave === 0 && s.mix === 1 && s.laid && !s.held && s.music === 1, `${s.state}, ${s.alive} of them`);
await run(0.6);
await shot('11-title-again');
console.log(lines.join(NL));
const failed = lines.filter((l) => l.startsWith('FAIL')).length;
console.log(errors.length ? [...new Set(errors)].join(NL) : 'no page errors');
console.log(failed ? `${failed} FAILED` : 'all pass', '-', out);
await browser.close();
server.close();
