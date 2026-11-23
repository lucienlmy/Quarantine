// The recordings shown one at a time (keys [ and ]): presses ] through all of them in the running page at night and
// for each says what the line under the stamp read, how far off the figure was put, how far it moved, and pictures it
// part of the way through. Writes show.jpg, a sheet of them all.
//   node tools/show-check.mjs [out folder] [query]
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
const out = resolve(here, process.argv[2] ?? 'shots/show');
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
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&shutter=1&zombies&${process.argv[3] ?? 'night&cast=pale'}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
let first = null, n = 0;
for (; n < 60; n++) {
  await page.keyboard.press('BracketRight');
  const r = await page.evaluate(() => {
    const { vm, rig } = window.__sw;
    const z = vm.zombies.all[0];
    const hips = () => z.hips.getWorldPosition(new window.__sw.THREE.Vector3());
    window.__sw.tick(1 / 60);
    const said = document.getElementById('stage').textContent;
    const from = hips(), off = Math.hypot(z.group.position.x - rig.pos.x, z.group.position.z - rig.pos.z);
    const length = z.shown.a.getClip().duration;
    let moved = 0, low = 9;
    for (let t = 0; t < length * 0.55; t += 1 / 60) { window.__sw.tick(1 / 60); moved = Math.max(moved, hips().distanceTo(from)); low = Math.min(low, hips().y); }
    window.__sw.renderer.getContext().finish();
    return { said, off, length, moved, low, state: z.state, running: z.shown.a.isRunning() };
  });
  if (r.said === first) break;
  first ??= r.said;
  await page.screenshot({ path: join(out, `${String(n + 1).padStart(2, '0')}.png`) });
  console.log(`${r.said}: ${r.length.toFixed(1)} s, put ${r.off.toFixed(1)} m off, its hips went ${r.moved.toFixed(1)} m and as low as ${r.low.toFixed(2)} m${r.state !== 'shown' ? ' NOT SHOWN' : ''}`);
}
await page.keyboard.press('KeyX');
const after = await page.evaluate(() => { for (let i = 0; i < 30; i++) window.__sw.tick(1 / 60); const z = window.__sw.vm.zombies.all[0]; return `${z.state}, "${document.getElementById('stage').textContent}"`; });
console.log(`after X: ${after}`);
await browser.close();
server.close();
execFileSync('python', ['-c', `
from PIL import Image
import sys, os, glob
out = sys.argv[1]
files = sorted(glob.glob(os.path.join(out, '[0-9][0-9].png')))
w, h, cols = 480, 360, 6
page = Image.new('RGB', (cols * w, ((len(files) + cols - 1) // cols) * h))
for i, f in enumerate(files):
    page.paste(Image.open(f).convert('RGB').crop((280, 150, 1000, 690)).resize((w, h), Image.LANCZOS), ((i % cols) * w, (i // cols) * h))
page.save(os.path.join(out, 'show.jpg'), quality=88)
print('show.jpg', page.size, len(files), 'pictures')
`, out], { stdio: 'inherit' });
console.log(problems.length ? `page errors: ${problems.join('; ')}` : 'no page errors');
