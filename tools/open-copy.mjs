// Makes the copy of this project that may be public: everything that may be shared, and nothing that may not.
//   node tools/open-copy.mjs <folder to make it in>
// What is left out is what MISSING_ASSETS.md lists (Megascans and everything baked with them, the figures' files,
// which carry Mixamo's motion, every Sonniss sound), plus what is only ours to work with (downloads, references,
// stills, the working page of recordings, the day bake, which is out of date). The folder is emptied first, except
// its .git. Text in src/ and tools/ has the names of who said what taken out on the way.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), out = resolve(process.argv[2] ?? '');
if (!process.argv[2] || out === root || out.startsWith(root + sep)) throw new Error('Where to? A folder outside this one.');
mkdirSync(out, { recursive: true });
for (const e of readdirSync(out)) if (e !== '.git') rmSync(join(out, e), { recursive: true, force: true });

// what goes: [path, a test of each file under it (its path from the project's root, with forward slashes)]
const any = () => true;
const TAKE = [
  ['README.md', any], ['MISSING_ASSETS.md', any], ['LICENSE', any], ['LICENSE-ART', any], ['index.html', any],
  ['package.json', any], ['package-lock.json', any], ['vite.config.mjs', any], ['LICENSES', any],
  ['src', any],
  ['tools', (p) => !/__pycache__|\.pyc$/.test(p)],
  ['assets', (p) => !p.startsWith('assets/megascans/')],
  ['public/CREDITS.md', any], ['public/LICENSES', any],
  ['public/rig', any],
  ['public/tex', (p) => !p.startsWith('public/tex/megascans/')],
  ['public/tex-half', (p) => !p.startsWith('public/tex-half/megascans/')],
  ['public/people', (p) => /\.json$|-rough\.jpg$/.test(p)],
  ['public/scene-night', (p) => /\/(scene\.glb|targets\.glb|sun\.png|bounce\.f16z|meta\.json)$/.test(p)],
  ['concepts/models', (p) => /^concepts\/models\/[a-z]+\/rig\/rigged_character_glb\.glb$/.test(p)],
];
// (never, whatever the list above says)
const NEVER = /(^|\/)(megascans|audio|picks|refs|shots|dist|dist-try|node_modules|\.rig|cover|build)\//;
const TEXT = /\.(js|mjs|py|html|md|json|txt)$/;
const said = (s) => s.replace(/\bblendi's\b/g, "the designer's").replace(/\bblendi\b/g, 'the designer').replace(//g, '');
let files = 0, bytes = 0;
const put = (from, rel) => {
  const to = join(out, rel);
  mkdirSync(dirname(to), { recursive: true });
  if (/^(src|tools)\//.test(rel) && TEXT.test(rel) || rel === 'index.html') writeFileSync(to, said(readFileSync(from, 'utf8')));
  else cpSync(from, to);
  files++;
  bytes += statSync(to).size;
};
for (const [path, ok] of TAKE) {
  const start = join(root, path);
  if (!existsSync(start)) { console.log(`not here: ${path}`); continue; }
  (function walk(f) {
    const rel = relative(root, f).split(sep).join('/');
    if (statSync(f).isDirectory()) { for (const e of readdirSync(f)) walk(join(f, e)); return; }
    if (NEVER.test(rel) || !ok(rel)) return;
    if (/\.glb$/.test(rel) && /^public\/people\//.test(rel)) throw new Error(`a figure's file would have gone: ${rel}`);
    put(f, rel);
  })(start);
}
cpSync(join(root, 'public/CREDITS.md'), join(out, 'CREDITS.md'));
writeFileSync(join(out, '.gitignore'), readFileSync(join(root, 'tools/open-gitignore.txt'), 'utf8'));
writeFileSync(join(out, '.gitattributes'), readFileSync(join(root, 'tools/open-gitattributes.txt'), 'utf8'));
console.log(`${files} files, ${(bytes / 1048576).toFixed(1)} MB, in ${out}`);
