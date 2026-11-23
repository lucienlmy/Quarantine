// One that runs on its hands and feet, killed as it comes (headless, muted): which fall it takes, and how high its
// hips and its head are every tenth of a second from the round that kills it. Dropping, they only go down; standing up
// to die, they go up first. Writes a strip of pictures.
//   node tools/fours-check.mjs [out folder]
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
const out = resolve(here, process.argv[2] ?? 'shots/fours');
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
await page.goto(`http://127.0.0.1:${server.address().port}/?game&step&dpr=1&shutter=1`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 90000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
for (let run = 0; run < 2; run++) {
  // (it comes until it is five metres off; then three rounds in the body, a tenth of a second apart)
  const killed = await page.evaluate(() => {
    const { vm, rig, game, tick, THREE, camera } = window.__sw;
    window.__sw.again();
    game.pause = 1e6;
    for (let i = 0; i < 5; i++) tick(1 / 60);
    let z = null;
    for (let n = 0; n < 50 && !z; n++) z = vm.zombies.spawn('running crawl');
    if (!z) return null;
    window.__z = z;
    for (let f = 0; f < 60 * 30; f++) {
      game.hurt = 0;
      const p = z.hips.getWorldPosition(new THREE.Vector3());
      rig.yaw = Math.atan2(-(p.x - rig.pos.x), -(p.z - rig.pos.z));
      rig.pitch = -0.25;
      tick(1 / 60);
      if (z.state === 'chase' && p.distanceTo(camera.position) < 5) break;
    }
    const before = { hips: z.hips.getWorldPosition(new THREE.Vector3()).y, head: z.head.getWorldPosition(new THREE.Vector3()).y, speed: z.speed, clip: z.now };
    for (let n = 0; n < 3 && z.state !== 'dead'; n++) {
      const p = z.hips.getWorldPosition(new THREE.Vector3());
      const from = camera.position.clone();
      const dir = p.sub(from).normalize();
      vm.shots.fire(from.clone().addScaledVector(dir, 0.4), dir, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
      if (z.state !== 'dead') for (let i = 0; i < 6; i++) tick(1 / 60);
    }
    return { ...before, state: z.state, fall: z.now };
  });
  if (!killed) { console.log('nowhere to put one'); continue; }
  const rows = [];
  for (let k = 0; k < 14; k++) {
    const r = await page.evaluate(() => {
      const { tick, THREE, renderer } = window.__sw;
      for (let i = 0; i < 6; i++) tick(1 / 60);
      renderer.getContext().finish();
      const z = window.__z;
      return { hips: z.hips.getWorldPosition(new THREE.Vector3()).y, head: z.head.getWorldPosition(new THREE.Vector3()).y };
    });
    rows.push(r);
    await page.screenshot({ path: join(out, `${run}-${String(k).padStart(2, '0')}.png`), clip: { x: 340, y: 150, width: 600, height: 450 } });
  }
  const top = Math.max(...rows.map((r) => r.head));
  console.log(`run ${run + 1}: running at ${killed.speed.toFixed(1)} m/s with its hips ${killed.hips.toFixed(2)} m up and its head ${killed.head.toFixed(2)} m; ${killed.state}, by "${killed.fall}"`);
  console.log(`   head, every tenth of a second after: ${rows.map((r) => r.head.toFixed(2)).join(' ')}`);
  console.log(`   hips: ${rows.map((r) => r.hips.toFixed(2)).join(' ')}`);
  console.log(`   ${top > killed.head + 0.15 ? `IT ROSE: its head got ${(top - killed.head).toFixed(2)} m higher than it was running` : 'it only went down'}`);
}
await browser.close();
server.close();
execFileSync('python', ['-c', `
from PIL import Image
import sys, os, glob
out = sys.argv[1]
files = sorted(glob.glob(os.path.join(out, '[0-9]-[0-9][0-9].png')))
w, h, cols = 400, 300, 7
page = Image.new('RGB', (cols * w, ((len(files) + cols - 1) // cols) * h))
for i, f in enumerate(files):
    page.paste(Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS).point(lambda v: min(255, int(v * 2.0))), ((i % cols) * w, (i // cols) * h))
page.save(os.path.join(out, 'sheet.jpg'), quality=86)
`, out], { stdio: 'inherit' });
console.log(problems.length ? `page errors: ${problems.join('; ')}` : 'no page errors');
