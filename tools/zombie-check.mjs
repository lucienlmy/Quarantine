// The figures' encounter, headless and muted: what each does and when (waking, the scream, the run, the leap, the
// blow), strips of frames a tenth of a second apart through the charge, a round into one mid-run and one put down,
// and the encounter started over.
//   node tools/zombie-check.mjs [out folder] [query, e.g. "night"]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { guard } from './no-pointer-lock.mjs';

guard(chromium);
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(here, process.env.DIST ?? 'dist');
const out = resolve(here, process.argv[2] ?? 'shots/zombie-check');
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
page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 600)));
await page.goto(`http://127.0.0.1:${server.address().port}/?step&dpr=1&zombies&${process.argv[3] ?? ''}`);
await page.waitForFunction(() => window.__sw?.ready, null, { timeout: 60000 });
await page.addStyleTag({ content: '#hint { display: none !important; }' });
const run = (fn, arg) => page.evaluate(fn, arg);
const frames = (n) => run((n) => { for (let i = 0; i < n; i++) window.__sw.tick(1 / 60); window.__sw.renderer.getContext().finish(); }, n);
const state = () => run(() => window.__sw.vm.zombies.all.map((z) => ({ who: z.who, state: z.state, clip: z.now, x: +z.group.position.x.toFixed(2), z: +z.group.position.z.toFixed(2), off: +Math.hypot(z.group.position.x - window.__sw.rig.pos.x, z.group.position.z - window.__sw.rig.pos.z).toFixed(2), speed: +z.speed.toFixed(2), hp: z.hp })));
const line = (s) => s.map((z) => `${z.who} ${z.state}/${z.clip} ${z.off} m off at ${z.speed} m/s`).join('; ');
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
const fire = (i, head) => run(({ i, head }) => {
  const { vm, THREE, camera } = window.__sw;
  const z = vm.zombies.all[i];
  const p = z.hips.getWorldPosition(new THREE.Vector3());
  p.y += head ? 0.6 : 0.25;
  const from = camera.position.clone();
  const dir = p.sub(from).normalize();
  vm.shots.fire(from.addScaledVector(dir, 0.4), dir, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
  const b = vm.shots.lastBody;
  return b ? `met ${b.who} at ${b.distance.toFixed(2)} m${b.head ? ', in the head' : ''}` : 'met no one';
}, { i, head });

// ---- the encounter as it happens to someone standing at the start with the torch down the corridor ----
console.log('at the start:', line(await state()));
await frames(20);
await shot('a-00-before');
const log = [];
let last = '';
let t = 20 / 60;
let strip = 0;
let reached = null;
for (let f = 0; f < 60 * 14 && !reached; f += 6) {
  await frames(6);
  t += 0.1;
  const s = await state();
  const key = s.map((z) => z.state).join(',');
  if (key !== last) { log.push(`${t.toFixed(1)} s: ${line(s)}`); last = key; }
  // a frame every tenth of a second once anything is running, until the blow
  if (s.some((z) => ['chase', 'lunge', 'attack', 'scream', 'rise'].includes(z.state)) && strip < 60) await shot(`a-${String(++strip).padStart(2, '0')}`);
  if (s.some((z) => z.state === 'attack')) reached = t;
}
console.log(log.join('\n'));
console.log(reached ? `the first blow lands ${reached.toFixed(1)} s after the page opens; blows so far ${await run(() => window.__sw.vm.zombies.struck)}` : 'no one reached the camera in fourteen seconds');
await frames(40);
await shot('a-after');

// ---- again, and this time rounds go into the first of them as he runs ----
await run(() => window.__sw.again());
console.log('started over:', line(await state()));
let said = [];
for (let f = 0; f < 60 * 10; f += 3) {
  await frames(3);
  const s = await state();
  if (s[0].state === 'chase' && s[0].off < 6.0 && said.length === 0) { said.push(`at ${s[0].off} m, ${s[0].speed} m/s: ${await fire(0, false)}`); await frames(2); await shot('b-1-struck'); await frames(10); await shot('b-2-staggering'); const a = await state(); said.push(`a fifth of a second on: ${a[0].state}/${a[0].clip} at ${a[0].speed} m/s, hp ${a[0].hp}`); }
  else if (said.length === 2 && s[0].state === 'chase' && s[0].off < 4.2) { said.push(`at ${s[0].off} m: ${await fire(0, true)}`); await frames(6); await shot('b-3-shot-down'); await frames(30); await shot('b-4-falling'); await frames(90); await shot('b-5-down'); const a = await state(); said.push(`then: ${a[0].state}/${a[0].clip}, came to rest ${a[0].off} m off`); break; }
}
console.log(said.join('\n'));
await frames(60 * 4);
console.log('four seconds later:', line(await state()));
await shot('b-6-the-other');
console.log(problems.length ? `page errors:\n${[...new Set(problems)].join('\n')}` : 'no page errors');
await browser.close();
server.close();
