// Where the processor's time in a frame goes (headless, muted, a tiny picture so the card's share is nothing): the
// functions that took the most time themselves over ten seconds of a full wave with the torch on, and the pictures the
// page holds on the card, by size.   node tools/perf-profile.mjs [query]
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
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' }[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=0.2&ss=1${process.argv[2] ? `&${process.argv[2]}` : ''}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
  const pictures = await page.evaluate(() => {
    const { world, vm } = window.__sw, seen = new Map();
    const take = (t, from) => { if (!t?.isTexture || seen.has(t.uuid)) return; const i = t.image, w = i?.width ?? 0, h = i?.height ?? 0, per = t.type === 1016 ? 8 : t.type === 1015 ? 16 : 4; seen.set(t.uuid, [Math.round((w * h * per * (t.generateMipmaps ? 1.333 : 1)) / 1048576), `${w}x${h}`, from, (i?.src ?? i?.currentSrc ?? '').split('/').slice(-2).join('/')]); };
    world.scene.traverse((o) => { for (const m of [].concat(o.material ?? [])) { for (const k in m.uniforms ?? {}) take(m.uniforms[k].value, `${o.name}.${k}`); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) take(m[k], `${o.name}.${k}`); } });
    return [...seen.values()].sort((a, b) => b[0] - a[0]);
  });
  const sum = pictures.reduce((s, p) => s + p[0], 0);
  console.log(`pictures on the card: ${sum} MB in ${pictures.length}`);
  const bySize = {};
  for (const p of pictures) { bySize[p[1]] ??= [0, 0]; bySize[p[1]][0]++; bySize[p[1]][1] += p[0]; }
  console.log(Object.entries(bySize).sort((a, b) => b[1][1] - a[1][1]).slice(0, 12).map(([k, v]) => `  ${k}: ${v[0]} of them, ${v[1]} MB`).join('\n'));
  console.log(pictures.slice(0, 40).map((p) => `  ${p[0]} MB ${p[1]} ${p[2]} ${p[3]}`).join('\n'));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await page.evaluate(() => {
    const { vm, rig, game, tick } = window.__sw;
    game.pause = 1e6; rig.pos.set(7.0, 0, 0);
    if (vm.torch && !vm.torch.on) vm.torch.toggle();
    for (let i = 0; i < 5; i++) tick(1 / 60);
    for (const way of ['sprint', 'zombie run', 'zombie running', 'running crawl', 'low crawl']) for (let n = 0; n < 30; n++) if (vm.zombies.spawn(way)) break;
    for (let i = 0; i < 40; i++) { game.hurt = 0; tick(1 / 60); }
  });
  await cdp.send('Profiler.start');
  const frames = await page.evaluate(() => { const { game, tick } = window.__sw; const t0 = performance.now(); let n = 0; while (performance.now() - t0 < 10000) { game.hurt = 0; tick(1 / 60); n++; } return n; });
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map(), total = profile.timeDeltas.reduce((s, d) => s + d, 0), byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => { const n = byId.get(id), key = `${n.callFrame.functionName || '(anonymous)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`; self.set(key, (self.get(key) ?? 0) + profile.timeDeltas[i]); });
  console.log(`${frames} frames in ten seconds (${(10000 / frames).toFixed(1)} ms each); where the time went, by function:`);
  console.log([...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 34).map(([k, v]) => `  ${((v / total) * 100).toFixed(1)}%  ${k}`).join('\n'));
} finally { await browser.close(); server.close(); }
