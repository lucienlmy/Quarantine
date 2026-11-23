// Puts what the page loads into public/: the baked scene from build/ and the textures its materials name.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const meta = JSON.parse(readFileSync(join(root, 'build/meta.json'), 'utf8'));
mkdirSync(join(root, 'public/scene'), { recursive: true });
for (const f of ['scene.glb', 'scans.glb', 'targets.glb', 'sun.png', 'bounce.f16', 'meta.json']) if (existsSync(join(root, 'build', f))) cpSync(join(root, 'build', f), join(root, 'public/scene', f));
// the same place at night, if it has been baked (blender ... -P tools/build_scene.py -- --night)
if (existsSync(join(root, 'build/night/meta.json'))) {
  mkdirSync(join(root, 'public/scene-night'), { recursive: true });
  for (const f of ['scene.glb', 'scans.glb', 'targets.glb', 'sun.png', 'bounce.f16', 'meta.json']) if (existsSync(join(root, 'build/night', f))) cpSync(join(root, 'build/night', f), join(root, 'public/scene-night', f));
}
const folders = new Map(Object.values(meta.materials).map((m) => [m.folder, m.stem]));
for (const name of ['flakedGreen', 'brickPlaster', 'rubble', 'moldy']) folders.set(`megascans/${name}`, name); // maps the page names itself: the paint, the bare brick, the rubble, the mouldy plaster
let n = 0;
for (const [folder, stem] of folders) {
  mkdirSync(join(root, 'public/tex', folder), { recursive: true });
  for (const map of ['baseColor', 'normal', 'arm']) {
    const from = join(root, 'assets', folder, `${stem}_${map}.jpg`);
    if (!existsSync(from)) throw new Error(`missing ${from}`);
    cpSync(from, join(root, 'public/tex', folder, `${map}.jpg`));
    n++;
  }
}
for (const f of ['graffitiset001.png', 'leaking001.png', 'leaking003.png', 'leaking006.png', 'leaking010a.png', 'pieces.jpg']) cpSync(join(root, 'assets', f), join(root, 'public/tex', f));
mkdirSync(join(root, 'public/tex/megascans/decals'), { recursive: true });
for (const f of ['leak02', 'leak18', 'leakage', 'crack01', 'plasterPatch']) cpSync(join(root, 'assets/megascans/decals', `${f}.png`), join(root, 'public/tex/megascans/decals', `${f}.png`));
writeFileSync(join(root, 'public/CREDITS.md'), readFileSync(join(root, 'assets/CREDITS.md'), 'utf8') + readFileSync(join(root, 'assets/CREDITS-scans.md'), 'utf8') + readFileSync(join(root, 'assets/CREDITS-sounds.md'), 'utf8'));
cpSync(join(root, 'assets/LICENSES'), join(root, 'public/LICENSES'), { recursive: true });
console.log(`staged the scene and ${n} textures`);
