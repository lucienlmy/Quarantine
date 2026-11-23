// Stairwell additions (the designer, 2026-11-22: a loading screen, a title and menus): a bed of drones for the title, and
// the clicks and beeps of a camera's buttons.
//   node fetch-stairwell-title.mjs --dry   lists every file and the total size (writes files-stairwell-title.json)
//   node fetch-stairwell-title.mjs         downloads (skips files already complete), 4 at a time
// Licence: https://sonniss.com/gdc-bundle-license/ - in-game use only, never redistributed as files,
// never used with AI tools. See README.md in this folder.
import { createWriteStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ROOT = process.env.SONNISS_DIR ?? new URL('../../../seeds/_sonniss', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const BASE = 'https://ftpmirror.your.org/pub/misc/';
const DIR = { 2015: 'sonniss', 2016: 'sonniss2016', 2017: 'sonniss2017', 2018: 'sonniss2018', 2019: 'sonniss2019', 2020: 'sonniss2020' };
// [year, library (exact name, or a RegExp for names with broken characters), optional file filter]
const PICKS = [
  // the bed under the title: drones and held tension
  [2016, /The Drone Collection/], [2016, /SoundMorph.*TENSION|TENSION/, /Tension/], [2016, /Cinematic Drones/], [2016, /Cinematic Tension/, /ambience/],
  [2017, /Subtext Drone/], [2018, /Light and Dark Drones/], [2018, /3D Moving Drones/, /stereo/],
  [2019, /DRONEA/], [2019, /Baxter Audio - DRONE/], [2019, /Industrial Drones/], [2019, /Endless Drones/],
  [2020, /Dystopia/, /AMBIENCE/], [2020, /Effective Trailer Drones/], [2020, /Household Drones/], [2020, /Digital Horror/, /AMB/], [2020, /ANGST/, /_ST_/],
  // the camera's buttons and its beeps
  [2020, /Clicks & Switches|Clicks .* Switches/], [2020, /Switch And Button/], [2018, /Beeps and Buzzers/], [2019, /Hollywood Cameras/, /Beep/],
  [2020, /VHS .* Betamax/], [2020, /Controller Buttons/], [2020, /Studer A80/], [2019, /Developer Toolkit/, /Button/], [2017, /PRESS - INTERFACE/],
];

const dry = process.argv.includes('--dry');
const dec = s => { try { return decodeURIComponent(s); } catch { return unescape(s); } };

async function list(url) {
  const html = await (await fetch(url)).text();
  const out = [];
  for (const m of html.matchAll(/<a href="([^"?][^"]*)"[^>]*>/g)) {
    const href = m[1];
    if (href === '../' || href.startsWith('/')) continue;
    out.push(href);
  }
  return out;
}

async function crawl(url, rel, files) {
  for (const href of await list(url)) {
    const name = dec(href);
    if (href.endsWith('/')) await crawl(url + href, rel + name, files);
    else files.push({ url: url + href, rel: rel + name });
  }
}

const files = [];
const index = {};
for (const [year, lib, only] of PICKS) {
  index[year] ??= await (await fetch(`${BASE}${DIR[year]}/individual/`)).text();
  const folders = [...index[year].matchAll(/href="([^"?][^"]*\/)"/g)].map(m => m[1]).filter(h => h !== '../');
  const href = folders.find(h => { const n = dec(h).replace(/\/$/, '').trim(); return lib instanceof RegExp ? lib.test(n) : n === lib.trim(); });
  if (!href) { console.log('NOT FOUND', year, String(lib)); continue; }
  const name = dec(href).replace(/\/$/, '').trim();
  const got = [];
  await crawl(`${BASE}${DIR[year]}/individual/${href}`, `${year}/${name}/`, got);
  files.push(...got.filter(f => !only || only.test(f.rel.split('/').pop())));
}
const audio = files.filter(f => /\.(wav|flac|aif|aiff|mp3|ogg)$/i.test(f.rel));
console.log(`files: ${audio.length} audio of ${files.length}`);
const local = rel => join(ROOT, rel.replace(/[?:*"<>|]/g, '-'));

if (dry) {
  let total = 0;
  for (let i = 0; i < audio.length; i += 16) {
    await Promise.all(audio.slice(i, i + 16).map(async f => { const r = await fetch(f.url, { method: 'HEAD' }); f.size = +r.headers.get('content-length') || 0; total += f.size; }));
  }
  const byLib = {};
  for (const f of audio) { const k = f.rel.split('/').slice(0, 2).join('/'); byLib[k] = (byLib[k] || 0) + f.size; }
  for (const [k, v] of Object.entries(byLib)) console.log((v / 1048576).toFixed(1).padStart(7), 'MB', k);
  console.log('TOTAL', (total / 1073741824).toFixed(2), 'GB');
  writeFileSync(join(ROOT, 'files-stairwell-title.json'), JSON.stringify(audio.map(f => ({ ...f, local: local(f.rel).replace(/\\/g, '/') })), null, 1));
  process.exit(0);
}

let done = 0, bytes = 0;
const queue = [...audio];
async function worker() {
  while (queue.length) {
    const f = queue.shift();
    const dest = local(f.rel);
    mkdirSync(dirname(dest), { recursive: true });
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const head = await fetch(f.url, { method: 'HEAD' });
        const size = +head.headers.get('content-length');
        if (existsSync(dest) && statSync(dest).size === size) break;
        const r = await fetch(f.url);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        await pipeline(Readable.fromWeb(r.body), createWriteStream(dest));
        bytes += size;
        break;
      } catch (e) { if (attempt === 4) console.log('FAILED', f.rel, String(e.message || e)); }
    }
    if (++done % 25 === 0) console.log(`progress ${done}/${audio.length}, ${(bytes / 1073741824).toFixed(2)} GB`);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
console.log(`DONE ${done}/${audio.length}, ${(bytes / 1073741824).toFixed(2)} GB downloaded`);
