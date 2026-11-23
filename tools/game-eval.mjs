// Runs a piece of JavaScript in the game's page (headless and muted) and prints what it gives back: for measuring
// things in the place, and for stills of it.
//   node tools/game-eval.mjs <file.js> [query, default "night"]
// The file's text is the body of an async function: `S` is window.__sw, and `await shot('name')` takes a still to
// shots/<SHOTS or "fix">/name.png. The page is the one `node tools/serve.mjs dist 5512` serves; or, with DIST set
// (DIST=dist-try), that folder, served from here.
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';
guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let base = `http://localhost:${process.env.PORT ?? 5512}`, server = null;
if (process.env.DIST) {
  const root = join(here, process.env.DIST);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg' };
  server = createServer((req, res) => {
    let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
}
const out = resolve(here, 'shots', process.env.SHOTS ?? 'fix');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message.slice(0, 400)));
  await page.exposeFunction('shot', async (name) => { await page.screenshot({ path: resolve(out, `${name}.png`) }); return true; });
  await page.goto(`${base}/?step&dpr=1&shutter=1&${process.argv[3] ?? 'night'}`);
  await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 120000 });
  await page.addStyleTag({ content: '#hint { display: none !important; }' });
  const got = await page.evaluate(`(async () => { const S = window.__sw; const shot = window.shot; ${readFileSync(process.argv[2], 'utf8')} })()`);
  console.log(typeof got === 'string' ? got : JSON.stringify(got, null, 1));
} finally {
  await browser.close();
  server?.close();
}
