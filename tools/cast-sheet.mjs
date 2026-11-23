// A line-up of the subjects as the game shows them: each stood a few metres down the corridor facing you, in the
// torch at night, in the game's own camera. One picture each and one sheet of all of them.
//   node tools/cast-sheet.mjs [out folder] [names, comma separated] [query]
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
const out = resolve(here, process.argv[2] ?? 'shots/cast');
const names = (process.argv[3] ?? 'pale,grey,tall,brute,heavy').split(',');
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
const problems = [];
for (const name of names) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&night&zombies&shutter=1&cast=${name}&${process.argv[4] ?? ''}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
  await page.addStyleTag({ content: '#hint { display: none !important; }' });
  for (const [k, far] of [['near', 2.3], ['far', 4.6]]) {
    const tall = await page.evaluate((far) => {
      const { vm, rig } = window.__sw;
      const z = vm.zombies.all[0];
      vm.zombies.reset();
      z.state = 'shown'; // (no state the page knows: it stands where it is put)
      z.group.position.set(rig.pos.x + far, 0, rig.pos.z);
      z.group.rotation.y = -Math.PI / 2; // facing back up the corridor, at you
      for (let i = 0; i < 40; i++) window.__sw.tick(1 / 60);
      window.__sw.renderer.getContext().finish();
      return z.tall;
    }, far);
    await page.screenshot({ path: join(out, `${name}-${k}.png`) });
    if (k === 'near') console.log(name, `${tall} m tall`);
  }
  await page.close();
}
await browser.close();
server.close();
// one sheet: near views above, far views below
execFileSync('python', ['-c', `
from PIL import Image, ImageDraw
import sys, os
out, names = sys.argv[1], sys.argv[2].split(',')
w, h = 640, 360
page = Image.new('RGB', (w * len(names), h * 2))
for i, n in enumerate(names):
    for j, k in enumerate(('near', 'far')):
        f = os.path.join(out, f'{n}-{k}.png')
        if os.path.exists(f): page.paste(Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS), (i * w, j * h))
    ImageDraw.Draw(page).text((i * w + 10, 8), n, fill=(255, 220, 60))
page.save(os.path.join(out, 'cast.jpg'), quality=90)
print('cast.jpg', page.size)
`, out, names.join(',')], { stdio: 'inherit' });
console.log(problems.length ? `page errors: ${problems.join('; ')}` : 'no page errors');
