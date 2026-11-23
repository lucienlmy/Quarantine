// Where the page holds its main thread while it loads (headless, muted): every stretch over 150 ms in which it
// answered nothing, from asking for the page until the title has been up three seconds, and the functions that took
// the most time themselves over the whole of it. Patch's test fails a page that answers nothing for three seconds.
//   node tools/load-profile.mjs [query]     (DIST=dist-try, built with --minify false, for names that can be read)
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
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.ogg': 'audio/ogg' }[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  // (a beat every 20 ms from the page's first moment: a gap between beats is a stretch it answered nothing in)
  await page.addInitScript(() => {
    window.__gaps = [];
    let last = performance.now();
    setInterval(() => { const now = performance.now(); if (now - last > 150) window.__gaps.push([Math.round(last), Math.round(now - last), document.getElementById('boot')?.innerText?.split(String.fromCharCode(10)).filter(Boolean).slice(-2).join(' / ').slice(0, 60) ?? '']); last = now; }, 20);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${server.address().port}/${process.argv[2] ? `?${process.argv[2]}` : ''}`);
  await page.waitForFunction(() => window.__sw?.ready && window.__sw.menu && window.__sw.menu.state !== 'wait', null, { timeout: 180000 }).catch(() => {});
  const up = Date.now() - t0;
  await page.waitForTimeout(3000);
  const { profile } = await cdp.send('Profiler.stop');
  const gaps = await page.evaluate(() => window.__gaps);
  console.log(`the title was up ${(up / 1000).toFixed(1)} s after asking; stretches it answered nothing in (from, for, what the readout said):`);
  for (const [at, ms, said] of gaps) console.log(`  at ${(at / 1000).toFixed(2)} s for ${ms} ms   ${said}`);
  console.log(`  the longest ${Math.max(0, ...gaps.map((g) => g[1]))} ms; in all ${gaps.reduce((s, g) => s + g[1], 0)} ms`);
  const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
  let total = 0;
  profile.samples.forEach((id, i) => { const n = byId.get(id), d = profile.timeDeltas[i]; if (n.callFrame.functionName === '(idle)') return; total += d; const key = `${n.callFrame.functionName || '(anonymous)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`; self.set(key, (self.get(key) ?? 0) + d); });
  console.log(`busy for ${(total / 1e6).toFixed(1)} s in all; by function:`);
  console.log([...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 26).map(([k, v]) => `  ${(v / 1000).toFixed(0).padStart(5)} ms  ${k}`).join('\n'));
} finally { await browser.close(); server.close(); }
