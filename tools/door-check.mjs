// The doors, tried (headless, muted): each stops you while shut and is a wall to the creatures' map, opens for its
// price, and the power opens the shutters. Then stills of each, shut and open, by day and by night with the torch.
//   node tools/door-check.mjs [out folder]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/doors');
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
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const problems = [];
const open = async (query) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(`${base}/?step&dpr=1&shutter=1&${query}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
  await page.addStyleTag({ content: '#hint { display: none !important; }' });
  return page;
};

// ---- the rules ----
{
  const page = await open('game');
  const told = await page.evaluate(() => {
    const { rig, vm, tick, game, doors } = window.__sw;
    const nav = vm.zombies.nav;
    game.pause = 1e9; // (nobody comes: this is about the doors)
    const say = [];
    const ok = (what, pass, more = '') => say.push(`${pass ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`);
    ok('doors found', doors.list.length === 8, doors.list.map((d) => `${d.id}(${d.parts.length} parts, ${d.bars.length} boards)`).join(' '));
    const spots = { corridor: [7, 0], roomA: [4.3, 2.0], roomB: [9.5, 3.2], hall: [15.0, -2.3], back: [10, 6.4], passage: [-1.5, 2], ward: [6.3, 8.6], chamber: [11.8, 9.5], link: [14.95, 4.4], yard: [8.5, -3.0] };
    const reach = () => Object.entries(spots).filter(([, [x, z]]) => nav.isOpen(x, z)).map(([n]) => n).join(' ');
    ok('at the start, only the corridor and its two rooms', reach() === 'corridor roomA roomB', reach());
    // walked at, each stops you
    const walk = (x, z, yaw, frames = 150) => {
      rig.pos.set(x, 0, z);
      rig.yaw = (yaw * Math.PI) / 180;
      rig.pitch = 0;
      rig.keys.add('KeyW');
      for (let i = 0; i < frames; i++) tick(1 / 60);
      rig.keys.delete('KeyW');
      return [rig.pos.x, rig.pos.z];
    };
    const tries = { D1: [12.6, 0, -90, (p) => p[0] < 14.0], D3: [10, 3.4, 180, (p) => p[1] < 4.7], S1: [1.4, 0, 90, (p) => p[0] > -0.1], S2: [3.7, 3.6, 180, (p) => p[1] < 5.1] };
    for (const [id, [x, z, yaw, held]] of Object.entries(tries)) {
      const p = walk(x, z, yaw);
      ok(`${id} stops you`, held(p), `ended at ${p.map((v) => v.toFixed(2)).join(', ')}`);
    }
    // the offer, and the price
    rig.pos.set(10, 0, 3.6);
    rig.yaw = Math.PI;
    tick(1 / 60);
    ok('a door in front of you is offered', game.prompt() === 'E · OPEN · 750', game.prompt());
    ok('500 points do not open it', game.use() === false && game.refused > 0 && !doors.byId.D3.open && game.points === 500); // (false: nothing was done, so a controller's button is free to reload)
    game.points = 800;
    tick(1 / 60);
    ok('750 do', game.use() === true && doors.byId.D3.open && game.points === 50);
    for (let i = 0; i < 150; i++) tick(1 / 60);
    ok('the back corridor and the ward are then reached', reach() === 'corridor roomA roomB back passage ward link', reach());
    const p = walk(10, 3.6, 180, 200);
    ok('and walked into', p[1] > 5.4, `ended at ${p.map((v) => v.toFixed(2)).join(', ')}`);
    rig.pos.set(1.4, 0, 0);
    rig.yaw = Math.PI / 2;
    tick(1 / 60);
    ok('a shutter says it has no power', game.prompt() === 'NO POWER', game.prompt());
    // the steel door, then the power
    game.points = 5000;
    rig.pos.set(8.6, 0, 9.55);
    rig.yaw = -Math.PI / 2;
    tick(1 / 60);
    ok('the steel door is offered', game.prompt() === 'E · OPEN · 1250', game.prompt());
    game.use();
    for (let i = 0; i < 120; i++) tick(1 / 60);
    const at = window.__sw.world.meta.power.at;
    rig.pos.set(at[0] - 0.9, 0, at[2]);
    rig.yaw = -Math.PI / 2;
    tick(1 / 60);
    ok('the power is offered', game.prompt() === 'E · POWER', game.prompt());
    game.use();
    for (let i = 0; i < 300; i++) tick(1 / 60);
    ok('and opens both shutters', doors.byId.S1.open && doors.byId.S2.open && game.power);
    ok('every part of the floor is then reached but the hall', reach() === 'corridor roomA roomB back passage ward chamber link', reach());
    // the yard: bought from the corridor, and the hall from the yard
    rig.pos.set(0.95, 0, -0.5);
    rig.yaw = 0;
    tick(1 / 60);
    ok('the yard door is offered', game.prompt() === 'E · OPEN · 1000', game.prompt());
    game.use();
    for (let i = 0; i < 120; i++) tick(1 / 60);
    ok('and the yard is reached', reach().endsWith('yard'), reach());
    const out = walk(0.95, -0.5, 0, 220);
    ok('and walked into', out[1] < -2.0, `ended at ${out.map((v) => v.toFixed(2)).join(', ')}`);
    rig.pos.set(15.0, 0, -4.3);
    rig.yaw = Math.PI;
    tick(1 / 60);
    ok('the hall door is offered from the yard', game.prompt() === 'E · OPEN · 1000', game.prompt());
    game.use();
    for (let i = 0; i < 120; i++) tick(1 / 60);
    ok('and the whole floor is one', reach() === 'corridor roomA roomB hall back passage ward chamber link yard', reach());
    window.__sw.again();
    game.pause = 1e9;
    tick(1 / 60);
    ok('started over, all are shut again', doors.list.every((d) => !d.open) && reach() === 'corridor roomA roomB' && game.points === 500 && doors.byId.S1.power, reach());
    return say;
  });
  console.log(told.join('\n'));
  await page.close();
}

// ---- stills: name, x, z, yaw (0 looks along -z, -90 along +x, 90 along -x, 180 along +z), pitch ----
const VIEWS = [
  ['D1-from-corridor', 11.6, 0.0, -90, -3], ['D1-from-hall', 16.6, 0.0, 90, -3], ['D3-from-room-b', 10.0, 2.9, 180, -3], ['D3-from-back', 10.0, 7.0, 0, -3],
  ['D5-from-hall', 14.95, 1.3, 180, -3], ['D5-from-link', 14.95, 5.0, 0, -3], ['D6-from-ward', 7.6, 9.55, -90, -3], ['D6-from-chamber', 11.6, 9.55, 90, -3],
  ['D2-from-corridor', 0.95, 0.0, 0, -3], ['D2-from-yard', 0.95, -3.3, 180, -3], ['D4-from-yard', 15.0, -5.3, 180, -3], ['D4-from-hall', 15.0, -1.3, 0, -3],
  ['S1-from-corridor', 2.0, 0.0, 90, -3], ['S1-from-passage', -1.9, 0.0, -90, -3], ['S2-from-room-a', 3.7, 3.2, 180, -3], ['S2-from-back', 3.7, 7.0, 0, -3],
];
for (const [light, query] of process.argv.includes("--rules") ? [] : [["day", "x"], ["night", "night"]]) {
  const page = await open(`doors=shut&${query}`);
  for (const state of ['shut', 'open']) {
    for (const [name, x, z, yaw, pitch] of VIEWS) {
      await page.evaluate(({ x, z, yaw, pitch, night, state }) => {
        const { rig, vm, tick, renderer, doors } = window.__sw;
        if (state === 'open' && !doors.list[0].open) doors.reset(true);
        if (night && vm?.torch && !vm.torch.on) vm.torch.on = true;
        rig.pos.set(x, 0, z);
        rig.yaw = (yaw * Math.PI) / 180;
        rig.pitch = (pitch * Math.PI) / 180;
        rig.camYaw = rig.yaw; rig.camPitch = rig.pitch; rig.yawVel = rig.pitchVel = 0;
        for (let i = 0; i < 100; i++) tick(1 / 60);
        renderer.getContext().finish();
      }, { x, z, yaw, pitch, night: light === 'night', state });
      await page.screenshot({ path: join(out, `${light}-${state}-${name}.png`) });
    }
  }
  await page.close();
}
await browser.close();
server.close();
execFileSync('python', ['-I', '-c', `
from PIL import Image
import sys, os, glob
out = sys.argv[1]
for light in ('day', 'night'):
    for state in ('shut', 'open'):
        files = sorted(glob.glob(os.path.join(out, light + '-' + state + '-*.png')))
        w, h, cols = 640, 360, 4
        page = Image.new('RGB', (cols * w, ((len(files) + cols - 1) // cols) * h))
        for i, f in enumerate(files):
            page.paste(Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS), ((i % cols) * w, (i // cols) * h))
        page.save(os.path.join(out, 'sheet-' + light + '-' + state + '.jpg'), quality=88)
        print(light, state, [os.path.basename(f)[len(light) + len(state) + 2:-4] for f in files])
`, out], { stdio: 'inherit' });
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
