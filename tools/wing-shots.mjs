// Stills of the back wing from fixed spots, by day and by night with the torch (headless, muted), laid out on two
// sheets: for looking at what was built before anyone walks it.
//   node tools/wing-shots.mjs [out folder]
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
const out = resolve(here, process.argv[2] ?? 'shots/wing');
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
// name, x, z, yaw (0 looks along -z, -90 along +x, 90 along -x, 180 along +z), pitch
const VIEWS = [
  ['back-corridor-east', -1.4, 6.4, -90, -4], ['back-corridor-west', 18.6, 6.4, 90, -4], ['back-corridor-mid', 9.0, 6.4, -90, -4],
  ['west-passage', -1.5, -0.6, 180, -5], ['shutter-from-corridor', 3.2, 0.0, 90, -3], ['ward', 2.7, 8.4, -135, -6], ['ward-back', 8.8, 10.7, 55, -6],
  ['chamber', 10.3, 9.5, -90, -6], ['chamber-window', 11.7, 5.75, 180, -3], ['breach-from-a', 4.4, 3.1, -90, -6], ['breach-from-b', 8.6, 3.1, 90, -6],
  ['link-from-hall', 15.0, 1.6, 180, -4], ['room-a-back-door', 3.7, 2.4, 180, -5], ['room-b-back-door', 9.6, 2.2, 190, -5], ['link-from-back', 14.95, 6.6, 0, -3], ['old-corridor', 1.0, 0.1, -90, -4],
];
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const problems = [];
for (const [light, query] of [['day', 'x'], ['night', 'night']]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&shutter=1&${query}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 120000 });
  await page.addStyleTag({ content: '#hint { display: none !important; }' });
  for (const [name, x, z, yaw, pitch] of VIEWS) {
    await page.evaluate(({ x, z, yaw, pitch, night }) => {
      const { rig, vm, tick, renderer } = window.__sw;
      if (night && vm?.torch && !vm.torch.on) vm.torch.on = true;
      rig.pos.set(x, 0, z);
      rig.yaw = (yaw * Math.PI) / 180;
      rig.pitch = (pitch * Math.PI) / 180;
      rig.camYaw = rig.yaw; rig.camPitch = rig.pitch; rig.yawVel = rig.pitchVel = 0;
      for (let i = 0; i < 100; i++) tick(1 / 60);
      renderer.getContext().finish();
    }, { x, z, yaw, pitch, night: light === 'night' });
    await page.screenshot({ path: join(out, `${light}-${name}.png`) });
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
    files = sorted(glob.glob(os.path.join(out, light + '-*.png')))
    w, h, cols = 640, 360, 4
    page = Image.new('RGB', (cols * w, ((len(files) + cols - 1) // cols) * h))
    for i, f in enumerate(files):
        page.paste(Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS), ((i % cols) * w, (i // cols) * h))
    page.save(os.path.join(out, 'sheet-' + light + '.jpg'), quality=88)
    print(light, [os.path.basename(f)[len(light) + 1:-4] for f in files])
`, out], { stdio: 'inherit' });
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
