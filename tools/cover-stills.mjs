// Clean frames of the game for its cover (headless, muted): nothing drawn over the picture, 2560x1440, the picture's
// top level and whole photographs. Each is a moment set up by hand: you stood in the corridor with the pistol up and
// the torch on, and one or more of them stood down the corridor, left to notice you and come.
//   node tools/cover-stills.mjs [only]      -> cover/stills/<name>-<metres>.png
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..'), root = join(here, process.env.DIST ?? 'dist'), out = join(here, 'cover', 'stills');
mkdirSync(out, { recursive: true });
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' }[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
// name, where you stand [x, z], aiming, who stands where [who, x, z], the distances (metres) a frame is kept at
const SHOTS = [
  ['empty', [3.0, 0], true, [], [0]],
  ['one', [3.0, 0.1], true, [['pale', 11.0, 0.0]], [5.5, 4.2, 3.2, 2.4, 1.7]],
  ['one-low', [3.0, -0.1], false, [['pale', 11.0, 0.2]], [4.2, 3.0, 2.2, 1.6]],
  ['three', [2.6, 0], true, [['pale', 10.0, -0.4], ['pale', 11.6, 0.5], ['pale', 12.8, -0.2]], [5.0, 3.8, 2.8, 2.0]],
  ['heavy', [3.0, 0], true, [['heavy', 9.5, 0.0]], [5.5, 4.2, 3.2, 2.4]],
];
const only = process.argv[2];
try {
  for (const [name, at, aim, cast, keeps] of SHOTS) {
    if (only && only !== name) continue;
    const page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.log('PAGE ERROR', e.message.slice(0, 200)));
    await page.goto(`http://127.0.0.1:${server.address().port}/?step&q=0&tex=full${aim ? '&aim' : ''}`);
    await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
    await page.addStyleTag({ content: '.overlay, #hint, #hit, #osd, #boot, #tape, #end, #stamp, #unit, #stage, #mates, #score, #prompt { display: none !important; }' });
    const placed = await page.evaluate(({ at, cast }) => {
      const { vm, rig, game, tick } = window.__sw;
      game.pause = 1e6;
      rig.pos.set(at[0], 0, at[1]);
      if (vm.torch && !vm.torch.on) vm.torch.toggle();
      for (let i = 0; i < 30; i++) { game.hurt = 0; tick(1 / 60); }
      const put = cast.map(([who, x, zz]) => !!vm.zombies.stand(x, zz, -Math.PI / 2, who));
      for (let i = 0; i < 20; i++) { game.hurt = 0; tick(1 / 60); }
      return put;
    }, { at, cast });
    console.log(name, 'placed', JSON.stringify(placed));
    for (const keep of keeps) {
      // (stepped until the nearest of them is that close, or four seconds have gone)
      const got = await page.evaluate(({ keep }) => {
        const { vm, rig, game, tick } = window.__sw;
        const near = () => Math.min(99, ...vm.zombies.all.filter((z) => z.state !== 'gone' && z.state !== 'dead').map((z) => Math.hypot(z.group.position.x - rig.pos.x, z.group.position.z - rig.pos.z)));
        let n = 0;
        while (keep > 0 && near() > keep && n < 60 * 9) { game.hurt = 0; game.health = game.full ?? game.health; tick(1 / 60); n++; }
        return { near: near(), n, states: vm.zombies.all.filter((z) => z.state !== 'gone').map((z) => z.state) };
      }, { keep });
      const file = join(out, `${name}-${keep ? got.near.toFixed(1) : '0'}.png`);
      await page.screenshot({ path: file });
      console.log(' ', file.slice(here.length + 1), JSON.stringify(got));
    }
    await page.close();
  }
} finally { await browser.close(); server.close(); }
