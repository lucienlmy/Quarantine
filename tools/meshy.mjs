// Makes the building's subjects with Meshy's own API (api.meshy.ai), from a clean front view to a rigged figure with
// motions: one command a step, each remembered so that nothing is ever paid for twice.
//
//   node tools/meshy.mjs balance
//   node tools/meshy.mjs library [words]                    the preset motions (saved whole to concepts/meshy-library.json)
//   node tools/meshy.mjs model <name> <front view> [--recipe detail|game] [--faces N]
//   node tools/meshy.mjs rig <name> [--height 1.95] [--no-fingers] [--skeleton mixamo]
//   node tools/meshy.mjs animate <name> <set> <action id,id,...>         up to ten preset motions in one file
//   node tools/meshy.mjs motion <name> <set> "<what it does>" <seconds> [--swift]   a motion made from words, put on the figure
//   add --again to any step to make it afresh (pays again)
//
// Everything lands in concepts/models/<name>/<step>/ and the task ids in concepts/models/<name>/meshy.json. A step
// whose task was started but not finished is waited for, never started again: a task is charged when it is created,
// and only refunded if it fails. Files are kept by Meshy for three days: this downloads them at once.
//
// The two recipes (Meshy's docs, Models, "Choose by project"):
//   detail  meshy-7.1 geometry, the mesh brought down to --faces (60,000) triangles, Meshy 7 textures at 4K with relief,
//           roughness and metal maps. The closest to the picture. 30 credits.
//   game    meshy-t2.5 "smart topology": a clean mesh built at --faces (30,000 at most), made to bend well at the
//           joints; the same Meshy 7 textures. 15 credits.
// Rigging is 5 credits, a preset motion 3, a motion from words 10 (3 with --swift).
// Meshy screens pictures only when asked (`moderation`, off by default): it is left off, which is why a figure that
// another route to this same model refuses goes through here.
// The key is MESHY_API_KEY, from the environment or ~/.patch/keys.env. It is never printed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.meshy.ai/openapi';
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const has = (n) => { const i = argv.indexOf(`--${n}`); if (i < 0) return false; argv.splice(i, 1); return true; };
const again = has('again');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function key() {
  if (process.env.MESHY_API_KEY) return process.env.MESHY_API_KEY;
  const p = join(homedir(), '.patch', 'keys.env');
  if (existsSync(p)) for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?MESHY_API_KEY\s*=\s*(.*?)\s*$/);
    if (m) return m[1].replace(/^["']|["']$/g, '');
  }
  throw new Error('MESHY_API_KEY is not set and not in ~/.patch/keys.env');
}
async function call(method, path, body) {
  for (let i = 0; ; i++) {
    let res;
    try {
      res = await fetch(API + path, { method, headers: { Authorization: `Bearer ${key()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      // (a create that may have reached Meshy is never sent twice: its task would be charged twice)
      if (method !== 'GET' || i > 8) throw e;
      await sleep(5000);
      continue;
    }
    if (method === 'GET' && (res.status === 429 || res.status >= 500) && i < 40) { await sleep(1000 * (Number(res.headers.get('retry-after')) || 5)); continue; }
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 400) }; }
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${json.message ?? JSON.stringify(json).slice(0, 400)}`);
    return { json, wait: Number(res.headers.get('retry-after')) || 5 };
  }
}
async function finish(path, id, what) {
  const until = Date.now() + 60 * 60 * 1000;
  let said = -1;
  while (Date.now() < until) {
    const { json: t, wait } = await call('GET', `${path}/${id}`);
    if (t.status === 'SUCCEEDED') { log(what, 'done,', t.consumed_credits ?? '?', 'credits'); return t; }
    if (t.status === 'FAILED' || t.status === 'CANCELED') throw new Error(`${what} ${t.status}: ${t.task_error?.message ?? ''} (credits are refunded for a failed task)`);
    const p = Math.floor((t.progress ?? 0) / 20);
    if (p !== said) { said = p; log(what, t.status, `${t.progress ?? 0}%`); }
    await sleep(wait * 1000);
  }
  throw new Error(`${what} is still running after an hour: run the same command again to go on waiting for task ${id}`);
}
// every file a finished task points at, saved under names made from where the link sat in the task
async function fetchAll(task, dir) {
  mkdirSync(dir, { recursive: true });
  const got = {};
  const walk = async (v, path) => {
    if (typeof v === 'string' && /^https?:\/\//.test(v)) {
      const ext = extname(new URL(v).pathname) || '.bin';
      const name = path.join('_').replace(/_url(s)?(?=_|$)/g, '').replace(/^(result|model|texture)_/, (m) => (m === 'texture_' ? 'texture_' : '')).replace(/[^a-z0-9_]+/gi, '_') + ext;
      const res = await fetch(v);
      if (!res.ok) { log('  could not fetch', name, res.status); return; }
      const buf = Buffer.from(await res.arrayBuffer());
      writeFileSync(join(dir, name), buf);
      got[name] = buf.length;
      log('  saved', name, `${(buf.length / 1048576).toFixed(1)} MB`);
    } else if (Array.isArray(v)) for (const [i, x] of v.entries()) await walk(x, [...path, String(i)]);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) await walk(x, [...path, k]);
  };
  for (const k of ['model_urls', 'texture_urls', 'thumbnail_url', 'thumbnail_urls', 'result']) if (task[k]) await walk(task[k], [k]);
  writeFileSync(join(dir, 'task.json'), JSON.stringify(task, null, 1));
  return got;
}
const folder = (name) => join(ROOT, 'concepts', 'models', name);
const notes = (name) => { const p = join(folder(name), 'meshy.json'); return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {}; };
const keep = (name, n) => { mkdirSync(folder(name), { recursive: true }); writeFileSync(join(folder(name), 'meshy.json'), JSON.stringify(n, null, 1)); };
// one step of one figure: started once, waited for however many times it takes, its files fetched once
async function step(name, slot, path, make) {
  const n = notes(name);
  let s = again ? null : n[slot];
  if (s?.files) { log(`${name}: ${slot} is already here (${Object.keys(s.files).length} files; --again to make it afresh)`); return s; }
  if (!s?.task) {
    const body = await make(n);
    const { json } = await call('POST', path, body);
    s = { task: json.result, asked: JSON.parse(JSON.stringify(body, (k, v) => (typeof v === 'string' && v.startsWith('data:') ? `<${Math.round(v.length / 1370)} KB picture>` : v))), at: new Date().toISOString() };
    const m = notes(name); m[slot] = s; keep(name, m); // (read again: another step of this figure may have been noted meanwhile)
    log(`${name}: ${slot} started, task ${s.task}`);
  } else log(`${name}: ${slot} was started before (task ${s.task}); waiting for it`);
  const task = await finish(path, s.task, `${name} ${slot}`);
  s.files = await fetchAll(task, join(folder(name), slot));
  s.credits = task.consumed_credits;
  const m = notes(name); m[slot] = s; keep(name, m);
  return s;
}
const picture = (p) => {
  const file = resolve(p); const buf = readFileSync(file);
  const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(file).toLowerCase()];
  if (!type) throw new Error('the front view must be a png, jpg or webp');
  return `data:${type};base64,${buf.toString('base64')}`;
};

const [cmd, name, ...rest] = argv.filter((a, i) => !(a.startsWith('--')));
try {
  if (cmd === 'balance') {
    log('credits left:', (await call('GET', '/v1/balance')).json.balance);
  } else if (cmd === 'library') {
    const { json } = await call('GET', '/v1/animations/library');
    const list = Array.isArray(json) ? json : json.result ?? json.animations ?? json.data ?? [];
    writeFileSync(join(ROOT, 'concepts', 'meshy-library.json'), JSON.stringify(json, null, 1));
    const words = [name, ...rest].filter(Boolean).map((w) => w.toLowerCase());
    const hit = list.filter((a) => !words.length || words.some((w) => JSON.stringify(a).toLowerCase().includes(w)));
    log(list.length, 'motions in the library;', hit.length, 'shown');
    for (const a of hit) console.log(String(a.action_id ?? a.id).padStart(4), (a.rig_type ?? '').padEnd(9), `${a.category ?? ''} / ${a.subcategory ?? ''}`.padEnd(34), a.name ?? a.title ?? '');
  } else if (cmd === 'model') {
    const recipe = flag('recipe', 'detail');
    const faces = Number(flag('faces', recipe === 'game' ? 30000 : 60000));
    const image = rest[0];
    await step(name, recipe === 'detail' ? 'model' : `model-${recipe}`, '/v1/image-to-3d', () => ({
      image_url: picture(image),
      ...(recipe === 'game'
        ? { model_type: 'smart-topology', ai_model: 'meshy-t2.5', target_polycount: faces }
        : { model_type: 'standard', ai_model: 'meshy-7.1', should_remesh: true, topology: 'triangle', target_polycount: faces }),
      should_texture: true, texture_model: 'meshy-7', enable_pbr: true, texture_resolution: '4k',
      pose_mode: 'a-pose', target_formats: ['glb'], multi_view_thumbnails: true,
    }));
  } else if (cmd === 'rig') {
    const height = Number(flag('height', 1.95)); const skeleton = flag('skeleton', 'mixamo'); const fingers = !has('no-fingers'); const from = flag('from', 'model');
    await step(name, 'rig', '/v1/rigging', (n) => {
      if (!n[from]?.task) throw new Error(`${name} has no ${from} yet`);
      return { input_task_id: n[from].task, height_meters: height, skeleton_template: skeleton, include_fingers: fingers };
    });
  } else if (cmd === 'animate') {
    const [set, ids] = rest;
    const list = ids.split(',').map(Number);
    await step(name, `motion-${set}`, '/v1/animations', (n) => {
      if (!n.rig?.task) throw new Error(`${name} is not rigged yet`);
      return { rig_task_id: n.rig.task, ...(list.length === 1 ? { action_id: list[0] } : { action_ids: list }) };
    });
  } else if (cmd === 'motion') {
    const swift = has('swift'); const [set, prompt, seconds] = rest;
    const made = await step(name, `words-${set}`, '/v1/text-to-motion', () => ({ prompt, mode: swift ? 'swift' : 'prime', duration: Number(seconds) }));
    await step(name, `motion-${set}`, '/v1/animations', (n) => {
      if (!n.rig?.task) throw new Error(`${name} is not rigged yet`);
      return { rig_task_id: n.rig.task, motion_task_id: made.task };
    });
  } else {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 12).join('\n'));
  }
} catch (e) {
  console.error('MESHY', e.message);
  process.exit(1);
}
