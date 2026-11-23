// Stairwell additions (the designer, 2026-11-17: "we can use whatever, sonniss etc, we dont need to redistribute these"): what the
// doors of the wave game sound like (2026-11-21). Old wooden doors pushed open, a steel door, boards torn off, a
// roller shutter going up, a breaker lever thrown, the power coming on.
//   node fetch-stairwell-doors.mjs --dry   lists every file and the total size (writes files-stairwell-doors.json)
//   node fetch-stairwell-doors.mjs         downloads (skips files already complete), 4 at a time
// The mirror holds only a few files of each library (the ones in tracklist-<year>.csv), so most are taken whole.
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
// (everything here was measured for stairwell/tools/door-sounds.py, which says which recordings it cut from; the rest
// were fetched to be measured and are not in the game)
const PICKS = [
  // wooden doors opening, creaks
  [2017, /SoundBits - Open & Close$/, /Door/],
  [2017, /Unsettling Creaks and Squeaks$/],
  [2017, /Unsettling Creaks and Squeaks . Extension I/, /Door/],
  [2017, /Squeaks and Creaks Two/, /Wood Door/],
  [2016, /Doors, Locks and Drawers/, /door/],
  [2017, /The Sound Keeper - Normal Doors/, /creaks|industrial/],
  [2018, /The Creepy Door/],
  [2019, /HAUNTED DOORS/],
  [2020, /Wav Junction.* - Doors$/],
  [2020, /344 Audio - Practical Doors/],
  [2017, /ASSORTED FOLEY ELEMENTS/, /DOORS/],
  [2017, /SoundMorph - Portals/, /Medieval/],
  [2019, /Household Doors HD/, /Hinge/],
  [2018, /GainWalkers - Old Stuff/, /Doorknob/],
  // steel doors, latches, bolts
  [2017, /Latchlocker/],
  [2018, /Vaeyan IV/, /deadbolt/],
  [2020, /Resonant Rusty Door/],
  // boards
  [2017, /Double Trouble Audio - Wood Impacts and Debris/],
  [2017, /Double Trouble Audio - Tools and Wood/, /Tearing/],
  [2019, /Matt Script - You Me & Debris/],
  [2018, /Gibson and Ansell - Got Wood/],
  [2019, /InspectorJ - Wooden Fence Destruction/],
  // a shutter
  [2018, /Outward Inversion/, /garagedoor/],
  // a lever
  [2017, /SoundMorph - MECHANISM/, /Lever/],
  [2018, /The Cabin Audio Playset/, /Switch/],
  [2018, /Messerschmitt/, /lever/],
  [2016, /3maze.*Buttons and Switches/, /switch/],
  // the power
  [2017, /SoundMorph - Spaces/, /Generator/],
  [2017, /RedSonic - Hums Light Machines/, /electric_hum/],
  [2016, /ShapingWaves.*CIRCUITS/, /Noisy/],
  [2020, /Sound Sower - Electric Field/, /Switch/],
  [2020, /Electro Magnetic/, /Hums/],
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
  writeFileSync(join(ROOT, 'files-stairwell-doors.json'), JSON.stringify(audio.map(f => ({ ...f, local: local(f.rel).replace(/\\/g, '/') })), null, 1));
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
