// What the game asks of a stranger's connection and machine (headless, muted, on this PC's own graphics card):
//   1. the download: every file the page asks for from a cold start until it is ready, and after;
//   2. what a frame costs with a full wave after you and the torch on, at the game's own settings and at lighter ones
//      (the time to hand the frame over, which is the processor's share, and the time until the card has drawn it),
//      and the same with the processor held to a quarter of its speed;
//   3. how much picture memory the card is asked to hold.
//   node tools/perf.mjs [1920x1080]     (DIST=dist-try for a trial build)
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const [W, H] = (process.argv[2] ?? '1920x1080').split('x').map(Number);
const root = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), process.env.DIST ?? 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg', '.wasm': 'application/wasm' };
let served = [];
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  served.push([file.slice(root.length + 1).split('\\').join('/'), statSync(file).size]);
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const at = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const mb = (n) => (n / 1048576).toFixed(1);
const problems = [];
const open = async (query) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => problems.push(e.message.slice(0, 200)));
  const t0 = Date.now();
  await page.goto(`${at}?step&dpr=1${query ? `&${query}` : ''}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 180000 });
  return { page, took: Date.now() - t0 };
};
try {
  for (const [which, query] of process.argv[3] === 'share' ? [] : [['whole pictures', 'tex=full'], ['half-size pictures', 'tex=half']]) {
  // ---- 1. the download ----
  console.log(`== ${which}`);
  served = [];
  const first = await open(query);
  await first.page.waitForTimeout(4000);
  const total = served.reduce((s, f) => s + f[1], 0);
  const kinds = {};
  for (const [name, size] of served) { const k = name.split('/')[0].includes('.') ? 'page' : name.split('/')[0]; kinds[k] = (kinds[k] ?? 0) + size; }
  console.log(`the download, from nothing to ready: ${mb(total)} MB in ${served.length} files (ready ${(first.took / 1000).toFixed(1)} s after asking, from this PC's own disk)`);
  console.log('  ' + Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${mb(v)}`).join(' · '));
  console.log('  the largest: ' + served.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, s]) => `${n} ${mb(s)}`).join(' · '));
  for (const mbps of [20, 50, 100]) console.log(`  at ${mbps} Mbit/s that is ${Math.round((total * 8) / (mbps * 1e6))} s of downloading`);
  // ---- 3. picture memory ----
  const mem = await first.page.evaluate(() => {
    const { world, renderer } = window.__sw, seen = new Set();
    let bytes = 0, big = [];
    const take = (t) => {
      if (!t?.isTexture || seen.has(t.uuid)) return;
      seen.add(t.uuid);
      const i = t.image, w = i?.width ?? 0, h = i?.height ?? 0;
      const per = (t.type === 1016 ? 8 : t.type === 1015 ? 16 : 4) * (t.format === 1028 ? 0.25 : 1); // half floats, floats, bytes; one number a point where that is all there is
      const b = w * h * per * (t.generateMipmaps ? 1.333 : 1);
      bytes += b;
      big.push([Math.round(b / 1048576), `${w}x${h}`, t.name || '']);
    };
    world.scene.traverse((o) => { for (const m of [].concat(o.material ?? [])) { for (const k in m.uniforms ?? {}) take(m.uniforms[k].value); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) take(m[k]); } });
    return { bytes, count: seen.size, info: { ...renderer.info.memory }, big: big.sort((a, b) => b[0] - a[0]).slice(0, 6) };
  });
  console.log(`picture memory on the card: about ${mb(mem.bytes)} MB in ${mem.count} pictures the place and its things show (the page holds ${mem.info.textures} pictures and ${mem.info.geometries} shapes in all); the largest: ${mem.big.map((b) => `${b[1]} ${b[0]} MB`).join(', ')}`);
  console.log(`  and the picture being drawn: ${Math.round(W * 1.6)}x${Math.round(H * 1.6)} with four samples a point, about ${mb(W * 1.6 * H * 1.6 * 8 * 5 + W * 1.6 * H * 1.6 * 4 * 4)} MB`);
  await first.page.close();
  }
  if (process.argv[3] === 'load') process.exit(0);

  // ---- 2. what a frame costs ----
  const cost = async (label, query, slow = 1) => {
    const { page } = await open(query);
    if (slow > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slow });
    const r = await page.evaluate(() => {
      const { vm, rig, game, tick, renderer, world } = window.__sw;
      game.pause = 1e6;
      rig.pos.set(7.0, 0, 0);
      if (vm.torch && !vm.torch.on) vm.torch.toggle();
      for (let i = 0; i < 5; i++) tick(1 / 60);
      let put = 0;
      if (!location.search.includes('empty')) for (const way of ['sprint', 'zombie run', 'zombie running', 'running crawl', 'low crawl']) for (let n = 0; n < 30; n++) if (vm.zombies.spawn(way)) { put++; break; }
      const gl = renderer.getContext(), hand = [], whole = [];
      for (let i = 0; i < 40; i++) { game.hurt = 0; tick(1 / 60); }
      gl.finish();
      renderer.info.autoReset = false;
      for (let i = 0; i < 180; i++) {
        game.hurt = 0;
        if (i % 20 === 5) vm.fire?.();
        renderer.info.reset();
        const t0 = performance.now();
        tick(1 / 60);
        const t1 = performance.now();
        gl.finish();
        hand.push(t1 - t0);
        whole.push(performance.now() - t0);
      }
      const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1], high = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
      return { put, hand: mid(hand), whole: mid(whole), high: high(whole), calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
    });
    console.log(`${label.padEnd(54)} ${r.whole.toFixed(1).padStart(6)} ms a frame (${r.high.toFixed(1)} at worst of twenty), ${r.hand.toFixed(1)} of it the processor's; ${r.calls} draws, ${(r.tris / 1e6).toFixed(2)} M triangles; ${r.put} after you`);
    await page.close();
    return r;
  };
  if (process.argv[3] === 'share') {
    // (a picture so small that drawing it is nothing: what is left is the processor's share)
    await cost('four exposures, a tiny picture', 'dpr=0.2&ss=1&shutter=4');
    await cost('one exposure, a tiny picture', 'shutter=1&dpr=0.2&ss=1');
    await cost('one exposure, a tiny picture, nobody after you', 'shutter=1&dpr=0.2&ss=1&empty');
    process.exit(0);
  }
  console.log(`what a frame costs at ${W}x${H}, a full wave after you, torch on (this PC's card):`);
  for (const [k, name] of ['HIGH', 'MEDIUM', 'LOW', 'LOWEST'].entries()) await cost(name, `q=${k}&later`);
  await cost('HIGH, the meter read at once (as a test reads it)', 'q=0');
  console.log('and with the processor at a quarter of its speed:');
  for (const [k, name] of ['HIGH', 'MEDIUM', 'LOW', 'LOWEST'].entries()) await cost(name, `q=${k}&later`, 4);
  console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
} finally {
  await browser.close();
  server.close();
}
