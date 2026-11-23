// Puts the built game (dist/) on Patch as a version that is uploaded and checked but not released, and prints its
// test link: the play page for that version, with sign-in, rooms and direct links, for whoever is given the link.
// It stops there: nothing is tested on this PC, nothing is submitted, and players of the game never get it.
//   node tools/patch-test-link.mjs <owner/slug> [--version x.y.z to carry on one already uploaded]
// It talks to Patch through `pch mcp` (Patch's own tools, signed in as pch is), so no key is read or shown here.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(fileURLToPath(import.meta.url), '..', '..'), dist = resolve(here, 'dist');
const args = process.argv.slice(2), project = args.find((a) => a.includes('/')), at = args.indexOf('--version');
if (!project) throw new Error('Which project? owner/slug');
const files = [];
// (left out: the place by day, which the game, always at night, never asks for; and a working page of recordings to
// choose from, which is nobody's but ours)
const LEFT_OUT = new Set(['scene', 'picks']);
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.') || (d === dist && LEFT_OUT.has(e.name))) continue; const f = join(d, e.name); if (e.isDirectory()) walk(f); else { const b = readFileSync(f); files.push({ path: relative(dist, f).split(sep).join('/'), sha256: createHash('sha256').update(b).digest('hex'), size: b.length }); } } })(dist);

// --- Patch's tools, over pch ---
const pch = spawn('pch', ['mcp'], { stdio: ['pipe', 'pipe', 'inherit'], shell: process.platform === 'win32' });
let buffer = '', next = 1;
const waiting = new Map();
pch.stdout.on('data', (d) => { buffer += d; let i; while ((i = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, i).trim(); buffer = buffer.slice(i + 1); if (!line) continue; let m; try { m = JSON.parse(line); } catch { continue; } if (m.id !== undefined && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } } });
const ask = (method, params) => new Promise((done) => { const id = next++; waiting.set(id, done); pch.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
const tool = async (name, input) => {
  const r = await ask('tools/call', { name, arguments: input });
  if (r.error) throw new Error(`${name}: ${r.error.message}`);
  const text = r.result.content?.find((c) => c.type === 'text')?.text ?? '';
  try { return JSON.parse(text); } catch { return { text }; }
};
// (a big file's connection is sometimes dropped part way: the same command again, a few times, before giving up)
const send = (cmd) => {
  for (let tries = 1; ; tries++) {
    try { return void execFileSync('bash', ['-c', cmd], { cwd: dist, stdio: ['ignore', 'ignore', 'inherit'] }); } catch (e) { if (tries >= 4) throw e; console.log(`  sent again (try ${tries + 1})`); }
  }
};
try {
  await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test-link', version: '1' } });
  pch.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  let version = at >= 0 ? args[at + 1] : null, answer;
  if (!version) {
    // (what the page says it saw of itself while Patch tests it: src/selftest.js. And what is new, for players.)
    const notes = resolve(here, 'CHANGES.txt');
    answer = await tool('publish', { project, files, root: dist, recipe: { test: { checks: ['run-begins', 'creature-comes', 'shot-fired', 'creature-down'] } }, ...(existsSync(notes) ? { changelog: readFileSync(notes, 'utf8').trim() } : {}) });
    mkdirSync(resolve(here, '.rig'), { recursive: true });
    writeFileSync(resolve(here, '.rig/publish-answer.json'), JSON.stringify(answer, null, 1));
    version = answer.version ?? answer.release?.version;
    const uploads = answer.uploads ?? answer.files ?? [];
    console.log(`version ${version}: stage ${answer.stage}; ${files.length} files, ${uploads.length} to upload; keys of the answer: ${Object.keys(answer).join(', ')}`);
    if (answer.line) console.log(answer.line);
    // (each file Patch needs comes with the command that sends it)
    let sent = 0;
    for (const u of uploads) {
      const cmd = u.curl ?? u.command;
      if (!cmd) { console.log(`no command for ${u.path}: keys ${Object.keys(u).join(', ')}`); continue; }
      send(cmd);
      sent++;
    }
    console.log(`sent ${sent}`);
  }
  // (carried on: its files are checked, and it stops at its test, with a link to try it by)
  for (let i = 0; i < 8; i++) {
    answer = await tool('publish', { project, version });
    // (carried on after a stop part way: whatever Patch still lacks comes with new commands)
    const still = answer.uploads ?? [];
    if (still.length) {
      console.log(`${still.length} still to upload`);
      for (const u of still) if (u.curl ?? u.command) send(u.curl ?? u.command);
      continue;
    }
    console.log(`stage ${answer.stage}${answer.line ? `: ${answer.line}` : ''}`);
    if (answer.test_link || answer.stage === 'testing' || answer.stage === 'stopped' || answer.stage === 'ready') break;
  }
  writeFileSync(resolve(here, '.rig/publish-answer.json'), JSON.stringify(answer, null, 1));
  if (answer.test_link) console.log(`test link: ${answer.test_link}`);
  else console.log(`no test link in the answer: keys ${Object.keys(answer).join(', ')}; next: ${answer.next ?? ''}`);
  if (answer.stage === 'stopped') console.log(`stopped: ${answer.code} ${JSON.stringify(answer.findings ?? []).slice(0, 1500)}`);
} finally { pch.kill(); }
