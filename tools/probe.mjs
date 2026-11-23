// Runs a snippet in the built page, headless and muted, and prints what it returns and what the page complained of.
//   node tools/probe.mjs "<query>" "<js expression using sw = window.__sw>" [picture.png]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', process.env.DIST ?? 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const problems = [];
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(`${m.type()}: ${m.text().slice(0, 1500)}`));
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}\n${e.stack ?? ''}`));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&${process.argv[2] ?? ''}`);
try {
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
  const out = await page.evaluate(`(async () => { const sw = window.__sw; return (${process.argv[3] ?? '1'}); })()`);
  console.log(JSON.stringify(out, null, 1));
  if (process.argv[4]) await page.screenshot({ path: process.argv[4] }); // (a picture of where the snippet left things)
} catch (e) {
  console.log('failed:', e.message);
}
console.log(problems.length ? problems.join('\n') : 'no complaints');
await browser.close();
server.close();
