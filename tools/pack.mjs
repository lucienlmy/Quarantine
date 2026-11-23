// Makes what the page loads smaller, after tools/stage.mjs has put it in public/ (run by `npm run build`).
//   shapes     the baked place's model files (scene.glb, scans.glb, targets.glb, by day and by night) are packed with
//              gltfpack: the same shapes, the same names, the same kinds of numbers once unpacked, a third the size.
//              Read from build/ each time, so running it twice changes nothing.
//   bounce     bounce.f16 (the place's baked light, plain numbers) is squeezed as bounce.f16z; the page unsqueezes it.
//   textures   a second set at half the size each way, for machines with little picture memory (src/detail.js):
//              public/tex-half/ beside public/tex/, and scans-half.glb beside scans.glb (the scans carry their
//              photographs inside the model file).
//   node tools/pack.mjs
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
const work = join(tmpdir(), `stairwell-pack-${process.pid}`);
mkdirSync(work, { recursive: true });
const ffmpeg = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
// (floats stay floats, colours stay sixteen bits, names and materials are kept, nothing is thrown away as unused)
const pack = (from, to) => execFileSync(process.execPath, [join(root, 'node_modules/gltfpack/cli.js'), '-i', from, '-o', to, '-cc', '-kn', '-km', '-ke', '-kv', '-vpf', '-vtf', '-vnf', '-vp', '16', '-vt', '16', '-vn', '12', '-vc', '16'], { stdio: ['ignore', 'ignore', 'inherit'] });

/** Half-size copy of a picture file (those under 1024 each way are copied as they are). */
const half = (from, to) => {
  const png = extname(from).toLowerCase() === '.png';
  const dims = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', from]).toString().trim().split(',').map(Number);
  if (Math.max(dims[0], dims[1]) < 1024) return void cpSync(from, to);
  ffmpeg(['-i', from, '-vf', `scale=${Math.round(dims[0] / 2)}:${Math.round(dims[1] / 2)}:flags=lanczos`, ...(png ? [] : ['-q:v', '2']), to]);
};

/** A model file with every picture inside it at half the size (a .glb is a list of parts and one run of bytes). */
const halfPictures = (from, to) => {
  const b = readFileSync(from), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString('utf8')), bin = b.subarray(20 + n + 8, 20 + n + 8 + b.readUInt32LE(20 + n));
  const fresh = new Map();
  for (const [i, image] of (j.images ?? []).entries()) {
    if (image.bufferView === undefined) continue;
    const v = j.bufferViews[image.bufferView], ext = image.mimeType === 'image/png' ? '.png' : '.jpg';
    const a = join(work, `in${i}${ext}`), z = join(work, `out${i}${ext}`);
    writeFileSync(a, bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
    half(a, z);
    fresh.set(image.bufferView, readFileSync(z));
  }
  const parts = [];
  let at = 0;
  for (const [i, v] of j.bufferViews.entries()) {
    const bytes = fresh.get(i) ?? bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    v.byteOffset = at;
    v.byteLength = bytes.length;
    parts.push(bytes);
    at += bytes.length;
    const pad = (4 - (at % 4)) % 4;
    if (pad) parts.push(Buffer.alloc(pad));
    at += pad;
  }
  j.buffers[0].byteLength = at;
  let text = Buffer.from(JSON.stringify(j), 'utf8');
  if (text.length % 4) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 0x20)]);
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + text.length + 8 + at, 8);
  jh.writeUInt32LE(text.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  bh.writeUInt32LE(at, 0); bh.writeUInt32LE(0x004e4942, 4);
  writeFileSync(to, Buffer.concat([head, jh, text, bh, ...parts]));
};

let was = 0, now = 0;
for (const [from, to] of [['build', 'public/scene'], ['build/night', 'public/scene-night']]) {
  if (!existsSync(join(root, from, 'meta.json'))) continue;
  for (const f of ['scene.glb', 'scans.glb', 'targets.glb']) {
    const src = join(root, from, f), out = join(root, to, f);
    if (!existsSync(src)) continue;
    pack(src, out);
    was += statSync(src).size;
    now += statSync(out).size;
    if (f === 'scans.glb') {
      const small = join(work, 'scans-half.glb');
      halfPictures(src, small);
      pack(small, join(root, to, 'scans-half.glb'));
    }
  }
  const bounce = join(root, to, 'bounce.f16');
  if (existsSync(bounce)) {
    const squeezed = gzipSync(readFileSync(bounce), { level: 9 });
    writeFileSync(`${bounce}z`, squeezed);
    was += statSync(bounce).size;
    now += squeezed.length;
    rmSync(bounce);
  }
  console.log(`${to}: packed`);
}
console.log(`shapes and baked light: ${mb(was)} -> ${mb(now)}`);

// the textures at half size
const tex = join(root, 'public/tex'), small = join(root, 'public/tex-half');
rmSync(small, { recursive: true, force: true });
let count = 0, full = 0, halved = 0;
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const f = join(d, e.name), to = join(small, f.slice(tex.length + 1));
    if (e.isDirectory()) { mkdirSync(to, { recursive: true }); walk(f); continue; }
    if (!/\.(jpg|png)$/i.test(e.name)) { cpSync(f, to); continue; }
    mkdirSync(dirname(to), { recursive: true });
    half(f, to);
    count++;
    full += statSync(f).size;
    halved += statSync(to).size;
  }
})(tex);
console.log(`textures at half size: ${count} files, ${mb(full)} -> ${mb(halved)}`);
rmSync(work, { recursive: true, force: true });
