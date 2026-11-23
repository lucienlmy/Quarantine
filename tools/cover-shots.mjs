// Real frames of the game for its cover, set up on purpose (headless, muted, the top quality level, nothing drawn over
// the picture): one sharp exposure, so what comes at you is caught and not smeared; more of the moonlight and of the
// torch's spill than a run has, so the corridor reads at card size; the pistol held ready, low, so it does not hide
// them; and them coming at you down the beam, a little to one side of the pistol. Each moment is kept at a few
// distances.   node tools/cover-shots.mjs [only]      -> cover/real/<name>-<metres>.png
//   TALL=1   shot at 2:3 (1200x1800) for the tall cover, as tall-<name>-<metres>.png
//   LIGHT=game|lit|brighter (default brighter)
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..'), root = join(here, process.env.DIST ?? 'dist'), out = join(here, 'cover', 'real');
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
// name, which way of coming (the pale one's gaits, from 0: 0 sprint, 1 on all fours, 2 low crawl, 3 zombie crawl,
// 5 zombie run, 6 zombie running; null as cast), where you stand [x, z], the look turned off the corridor and tipped
// down (radians), who stands where [who, x, z], distances kept
const SHOTS = [
  ['charge', 0, [3.0, -0.15], [0.07, -0.02], [['pale', 12.5, 0.3]], [3.2, 2.4, 1.8]],
  ['running', 6, [3.0, 0.15], [-0.07, -0.02], [['pale', 12.5, -0.3]], [3.2, 2.4, 1.8]],
  ['fours', 1, [3.0, -0.1], [0.06, -0.12], [['pale', 11.5, 0.25]], [3.0, 2.2, 1.7]],
  ['crawl', 2, [3.0, -0.1], [0.05, -0.16], [['pale', 8.5, 0.2]], [3.0, 2.2, 1.6]],
  ['pack', 0, [2.6, 0], [0.03, -0.02], [['pale', 11.0, -0.45], ['pale', 12.2, 0.45], ['pale', 13.4, 0.0]], [4.0, 3.0, 2.3]],
  ['heavy', null, [3.0, -0.15], [0.06, 0.0], [['heavy', 10.5, 0.3]], [3.4, 2.6]],
];
const LIGHTS = { game: '', lit: '&moon=0.55&spill=0.02', brighter: '&moon=0.9&spill=0.035&gain=120' };
const light = process.env.LIGHT ?? 'brighter';
const TALL = !!process.env.TALL, [VW, VH] = TALL ? [1200, 1800] : [2560, 1440];
const only = process.argv[2];
try {
  for (const [name, gait, at, look, cast, keeps] of SHOTS) {
    if (only && only !== name) continue;
    // (a tall frame shows less to each side: they are put nearer the middle of it)
    const turn = look[0] * (TALL ? 1.6 : 1), tip = look[1];
    const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.log('PAGE ERROR', e.message.slice(0, 200)));
    await page.goto(`http://127.0.0.1:${server.address().port}/?step&q=0&tex=full&shutter=1&dpr=1${LIGHTS[light]}`);
    await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
    await page.addStyleTag({ content: '.overlay, #hint, #hit, #osd, #boot, #tape, #end, #stamp, #unit, #stage, #mates, #score, #prompt { display: none !important; }' });
    const told = await page.evaluate(({ gait, at, turn, tip, cast }) => {
      const { vm, rig, game, tick } = window.__sw;
      game.pause = 1e6;
      const way = gait === null ? null : vm.zombies.gait(gait);
      rig.pos.set(at[0], 0, at[1]);
      rig.yaw = -Math.PI / 2 + turn;
      rig.pitch = tip;
      if (vm.torch && !vm.torch.on) vm.torch.toggle();
      for (let i = 0; i < 30; i++) { game.hurt = 0; tick(1 / 60); }
      const put = cast.map(([who, x, zz]) => !!vm.zombies.stand(x, zz, -Math.PI / 2, who));
      // (the crawlers lie still until something wakes them: a round fired into the ceiling, and a moment for its flash to go)
      if (gait === 1 || gait === 2 || gait === 3) { rig.pitch = 0.9; tick(1 / 60); vm.fire(); for (let i = 0; i < 6; i++) tick(1 / 60); rig.pitch = tip; }
      for (let i = 0; i < 20; i++) { game.hurt = 0; tick(1 / 60); }
      return { way, put };
    }, { gait, at, turn, tip, cast });
    console.log(name, JSON.stringify(told));
    for (const keep of keeps) {
      const got = await page.evaluate(({ keep, turn, tip }) => {
        const { vm, rig, game, tick } = window.__sw;
        const near = () => Math.min(99, ...vm.zombies.all.filter((z) => z.state !== 'gone' && z.state !== 'dead').map((z) => Math.hypot(z.group.position.x - rig.pos.x, z.group.position.z - rig.pos.z)));
        let n = 0;
        while (near() > keep && n < 60 * 20) { game.hurt = 0; game.safe = 1e9; rig.yaw = -Math.PI / 2 + turn; rig.pitch = tip; tick(1 / 60); n++; }
        return { near: near(), seconds: n / 60, states: vm.zombies.all.filter((z) => z.state !== 'gone').map((z) => z.state) };
      }, { keep, turn, tip });
      const file = join(out, `${TALL ? 'tall-' : ''}${name}-${got.near.toFixed(1)}.png`);
      await page.screenshot({ path: file });
      console.log(' ', file.slice(here.length + 1), JSON.stringify(got));
    }
    await page.close();
  }
} finally { await browser.close(); server.close(); }
