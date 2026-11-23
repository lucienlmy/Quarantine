// A creature stood in the torch three metres off and a metre and a half off, with its skin's shine and without
// (headless, muted): four pictures side by side, and how bright the brightest of its skin is in each.
//   node tools/skin-check.mjs [out folder] [cast, e.g. pale]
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
const out = resolve(here, process.argv[2] ?? 'shots/skin');
const who = process.argv[3] ?? 'pale';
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
for (const shine of [0, 1]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 300)));
  await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&shutter=1&night&zombies&cast=${who}&shine=${shine}${process.argv[4] ? `&${process.argv[4]}` : ""}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
  await page.addStyleTag({ content: '#hint { display: none !important; }' });
  await page.keyboard.press('BracketRight'); // (the first recording: standing as it waits, three metres in front of you)
  for (const far of [3, 1.5]) {
    await page.evaluate((far) => {
      const { vm, rig, tick, renderer } = window.__sw;
      const z = vm.zombies.all[0];
      const dx = z.group.position.x - rig.pos.x, dz = z.group.position.z - rig.pos.z, d = Math.hypot(dx, dz);
      rig.pos.x = z.group.position.x - (dx / d) * far;
      rig.pos.z = z.group.position.z - (dz / d) * far;
      rig.yaw = Math.atan2(-dx, -dz);
      rig.pitch = far < 2 ? 0.1 : 0;
      for (let i = 0; i < 50; i++) tick(1 / 60);
      renderer.getContext().finish();
    }, far);
    await page.screenshot({ path: join(out, `${who}-${far}-shine${shine}.png`), clip: { x: 340, y: 60, width: 600, height: 600 } });
  }
  await page.close();
}
await browser.close();
server.close();
execFileSync('python', ['-I', '-c', `
from PIL import Image
import numpy as np, sys, os
out, who = sys.argv[1], sys.argv[2]
names = [f'{who}-{far}-shine{s}.png' for far in ('3', '1.5') for s in (0, 1)]
ims = [Image.open(os.path.join(out, n)).convert('RGB') for n in names]
page = Image.new('RGB', (2400, 600))
for i, im in enumerate(ims): page.paste(im, (i * 600, 0))
page.save(os.path.join(out, f'{who}-sheet.jpg'), quality=90)
for n, im in zip(names, ims):
    a = np.asarray(im.convert('L'), dtype=np.float32)
    print(f'  {n}: mean {a.mean():.1f}, brightest hundredth {np.percentile(a, 99):.0f}, share blown out (over 250) {100 * (a > 250).mean():.2f}%')
`, out, who], { stdio: 'inherit' });
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
