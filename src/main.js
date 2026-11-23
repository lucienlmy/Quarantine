// A walk through one derelict corridor and its stairwell, seen through a camera worn on the chest.
import * as THREE from 'three';
import { createAudio } from './audio.js';
import { createCoop } from './coop.js';
import { createNet } from './net.js';
import { boot } from './boot.js';
import { createDoors } from './doors.js';
import { createGame } from './game.js';
import { createLens } from './lens.js';
import { createMateLights } from './matelight.js';
import { createMates } from './mates.js';
import { createMenu } from './menu.js';
import { createPad } from './pad.js';
import { device, label } from './device.js';
import { createRig } from './rig.js';
import { SET } from './settings.js';
import { createQuality } from './quality.js';
import { warm } from './warm.js';
import { selfTest } from './selftest.js';
import { createSpace } from './space.js';
import { createNav } from './nav.js';
import { createViewmodel } from './viewmodel.js';
import { loadWorld } from './world.js';

const params = new URLSearchParams(location.search);
const stepped = params.has('step'); // a test drives the clock
const $ = (id) => document.getElementById(id);
const canvas = $('view');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: stepped });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the grade writes display values itself
renderer.setPixelRatio(params.has('dpr') ? Number(params.get('dpr')) : Math.min(window.devicePixelRatio || 1, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight, false);

// (what is made ready is told on the camera's own readout as it comes on: boot.js)
const world = await loadWorld(renderer, (p) => {
  if (p >= 0.5) boot.done('sensor');
  boot.part(p < 0.5 ? p / 0.5 : (p - 0.5) / 0.5);
});
boot.done('sensor');
boot.done('lens');
let menu = null; // (the title and the menus, where the game has them: menu.js)
let net = null, coop = null; // (playing with others, where Patch gives the page rooms: net.js, coop.js)
const camera = new THREE.PerspectiveCamera(100, 16 / 9, 0.05, 400);
const lens = createLens(renderer, { supersample: params.has('ss') ? Number(params.get('ss')) : 1.6 });
if (params.has('noise')) lens.uniforms.grade.uNoise.value = Number(params.get('noise'));
if (params.has('key')) lens.key = Number(params.get('key'));
for (const [k, u] of [['sharp', 'uSharp'], ['white', 'uWhite'], ['sat', 'uSat'], ['glow', 'uGlow']]) if (params.has(k)) lens.uniforms.grade[u].value = Number(params.get(k));
if (params.has('smear')) lens.uniforms.lens.uSmear.value = Number(params.get('smear'));
// What stands in the place that is not the building itself (the chair and mattress, the piles, the radiators): you are
// held off it as the creatures are (nav.js). The building's own walls and stairs stop you as they always did (rig.js).
world.things = createNav({ roots: world.roots, bounds: world.solid, leave: world.solid, floor: world.ground, start: [world.meta.start[0], world.meta.start[2]], low: 0.2 });
const rig = createRig(camera, world.solid, { start: world.meta.start, yaw: world.meta.startYaw, things: params.get('things') === '0' ? null : world.things });

const audio = createAudio(rig, camera);
// (a gunshot is shaped by the place round it, felt for at each shot: space.js)
const space = createSpace(world.solid);
audio.measure = () => space.measure(camera);
// the arms and pistol (?gun=0 to walk without; ?aim to hold it raised, for stills)
// the doors, hung before anything keeps a copy of the place's shapes (doors.js)
const doors = createDoors({ world, audio });
// (the place is put on the graphics card a little at a time, before anything draws it: warm.js)
await warm(renderer, world.scene, camera, (p) => boot.part(p));
boot.done('storage');
const vm = params.get('gun') === '0' ? null : await createViewmodel(renderer, world, rig, camera, audio, (made) => boot.done(made === 'pistol' ? 'torch' : 'link'));
boot.done('torch');
// (and the pistol and the figures, made since)
await warm(renderer, world.scene, camera, (p) => boot.part(p));
boot.done('link');
doors.nav = vm?.zombies?.nav ?? null;
doors.opened = (door) => vm?.shots?.wipe(door.rect[0] - 0.3, door.rect[1] + 0.3, door.rect[2] - 0.3, door.rect[3] + 0.3);
rig.aiming = params.has('aim');
if (world.meta.night) {
  // a dark night: the camera is not let open as far as by day, its blacks sit lower, and its noise is kept out of them
  lens.maxExposure = params.has('gain') ? Number(params.get('gain')) : 90;
  // (and the torch is a narrow one that does not carry: what it is not on is black, and what is far is a shape at most)
  world.flash.uTorchTrim.value.set(Number(params.get('spill') ?? 0.006), 0.13, Number(params.get('reach') ?? 8.5));
  lens.uniforms.grade.uBlack.value = 0.06;
  if (!params.has('noise')) lens.uniforms.grade.uNoise.value = 0.06;
}
if (world.meta.night) lens.protect = params.has('protect') ? Number(params.get('protect')) : 1.5;
rig.onLean = () => audio.one('gear', 0.3);
// ?game: waves of them until you are dead (game.js)
const game = params.has('game') && vm?.zombies ? createGame({ rig, vm, audio, lens, end: $('end'), doors, world }) : null;
// (no game: the place as it stands, every door open, unless ?doors=shut)
doors.reset(!game && params.get('doors') !== 'shut');
if (game) $('hint').innerHTML = 'Click to start · W A S D to walk · Shift to hurry · Left mouse to fire · Right mouse to aim · R to reload · E to open a door or buy · F for the torch · M to mute<br />Controller: sticks to walk and look · L2 aim · R2 fire · Square to use or reload · D-pad up for the torch · L3 hurry';
// A run at the course: back to the start with a full magazine, everything stood up again, and the timer's beep.
const toggle = (name) => {
  const q = new URLSearchParams(location.search);
  if (q.has(name)) q.delete(name);
  else q.set(name, '');
  location.search = q.toString().replace(/=(&|$)/g, '$1');
};
function startRun() {
  if (!vm) return;
  if (!vm.targets) return void toggle('course'); // (the course is not set up: set it up)
  rig.pos.fromArray(world.meta.start);
  rig.yaw = THREE.MathUtils.degToRad(world.meta.startYaw);
  rig.pitch = 0;
  vm.refill();
  vm.targets.restart(true);
}
// The zombies' encounter from the top: you back at the start with a full magazine, each of them back where it waits.
// (With others it is the host's to say, and everyone's run that begins again: `afresh` is what each page then does.)
function again() {
  if (coop?.active) return void (net.isHost && net.start());
  afresh();
}
function afresh() {
  if (!vm?.zombies) return;
  rig.pos.fromArray(world.meta.start);
  rig.yaw = THREE.MathUtils.degToRad(world.meta.startYaw);
  rig.pitch = 0;
  vm.refill();
  vm.zombies.reset();
  game?.restart();
}
// What a round did, told at the middle of the picture for a moment: a small cross for a hit, red for a kill, wider for
// one in the head. (`?marker=0` for none: a camera shows no such thing.)
const hitEl = $('hit');
const scoreEl = $('score');
const promptEl = $('prompt');
const endAgain = $('end-again');
let hitOff = 0;
if (vm) {
  vm.onHit = (b) => {
    game?.scored(b);
    if (!b || params.get('marker') === '0') return;
    hitEl.setAttribute('class', `on${b.killed ? ' kill' : ''}${b.head ? ' head' : ''}`);
    clearTimeout(hitOff);
    hitOff = setTimeout(() => hitEl.setAttribute('class', ''), b.killed ? 280 : 130);
  };
}
const pad = createPad(rig, vm, audio, startRun, again, () => game?.use() ?? false, game ? { over: () => game.dead } : null);
// Leaning from the keyboard or the mouse's side buttons. Held, it leans while held. Tapped, it stays leaned until
// tapped again (or the other way is tapped): so one finger can tap Q and then go back to A to step sideways.
const input = { held: 0, latch: 0, downAt: 0 };
const leanDown = (side) => {
  if (input.latch) {
    const same = input.latch === side;
    input.latch = 0;
    if (same) return void (input.downAt = -1); // (that tap was to straighten up)
  }
  input.held = side;
  input.downAt = performance.now();
};
const leanUp = (side) => {
  if (input.held === side) {
    if (input.downAt > 0 && performance.now() - input.downAt < 220) input.latch = side;
    input.held = 0;
  }
};

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  lens.resize(size.x, size.y);
  camera.aspect = size.x / size.y;
  camera.fov = lens.fov;
  camera.updateProjectionMatrix();
  // (held still, nothing draws: the picture is drawn once more at its new size)
  if (menu?.state === 'pause') requestAnimationFrame(() => tick(1e-4, true));
}
window.addEventListener('resize', resize);
resize();

canvas.addEventListener('click', () => {
  audio.resume(); // (a browser lets sound start only at a press)
  if (menu && menu.state !== 'play') return; // (a menu is up: it takes the mouse when it is done)
  if (document.pointerLockElement !== canvas) canvas.requestPointerLock()?.catch?.(() => {});
});
document.addEventListener('pointerlockchange', () => {
  document.body.classList.toggle('playing', document.pointerLockElement === canvas);
  if (document.pointerLockElement !== canvas) rig.keys.clear();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('mousedown', (e) => {
  if (document.pointerLockElement !== canvas) return;
  device.kind = 'keys';
  if (e.button === 2) rig.aiming = true;
  if (e.button === 0) vm?.fire();
  if (e.button === 3 || e.button === 4) {
    e.preventDefault();
    leanDown(e.button === 3 ? -1 : 1);
  }
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 2) rig.aiming = false;
  if (e.button === 3 || e.button === 4) {
    e.preventDefault();
    leanUp(e.button === 3 ? -1 : 1);
  }
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas || rig.dead) return;
  rig.yaw -= e.movementX * 0.0019 * SET.look;
  rig.pitch = Math.min(1.2, Math.max(-1.2, rig.pitch - e.movementY * 0.0019 * SET.look * (SET.invert ? -1 : 1)));
});
document.addEventListener('keydown', (e) => {
  rig.keys.add(e.code);
  device.kind = 'keys';
  if (e.code === 'Space') e.preventDefault();
  if (e.code === 'KeyM') audio.toggle();
  if (e.code === 'KeyR') vm?.reload();
  // (the torch has a key to itself: F shared it with opening and buying, and a purchase made in a hurry put the light out)
  if (e.code === 'KeyF' && !e.repeat) vm?.torch.toggle();
  if (game) {
    // (E uses what is in front of you; leaning went from Q and E to Z and C to make room for it. X begins again, once
    // a game is over: in the middle of one it sat between the two leaning keys. None of the trial's keys work here.)
    if (e.code === 'KeyE' && !e.repeat) game.use();
    if (e.code === 'KeyX' && !e.repeat && game.dead) again();
    if (!e.repeat && (e.code === 'KeyZ' || e.code === 'KeyC')) leanDown(e.code === 'KeyZ' ? -1 : 1);
    return;
  }
  if (e.code === 'KeyT' && !e.repeat) startRun();
  if (e.code === 'KeyN' && !e.repeat) {
    // day and night are two bakes: the page loads the other one
    toggle('night');
  }
  if (e.code === 'KeyC' && !e.repeat) toggle('course');
  if (e.code === 'KeyZ' && !e.repeat) toggle('zombies'); // the dead, brought in or sent away
  if (e.code === 'KeyX' && !e.repeat) {
    again(); // the same encounter once more
    if (said) {
      said = null;
      stage.textContent = '';
    }
  }
  // [ and ]: look through the recordings one at a time, on the first subject, stood in front of you (SHOWN in zombies.js)
  if ((e.code === 'BracketRight' || e.code === 'BracketLeft') && !e.repeat && vm?.zombies) {
    const name = vm.zombies.show(e.code === 'BracketRight' ? 1 : -1);
    if (name) said = { text: `SHOW ${name.toUpperCase()}`, until: Infinity };
  }
  // 1 to 9: hold the subjects to one way of coming at you; 0: let each choose again (GAITS in zombies.js)
  const digit = /^Digit(\d)$/.exec(e.code);
  if (digit && !e.repeat && vm?.zombies) {
    const n = (Number(digit[1]) + 9) % 10;
    const name = vm.zombies.gait(n);
    if (name) {
      again();
      said = { text: `RUN ${(n + 1) % 10} \u00b7 ${name.toUpperCase()}`, until: clock + 6 };
    }
  }
  if (!e.repeat && (e.code === 'KeyQ' || e.code === 'KeyE')) leanDown(e.code === 'KeyQ' ? -1 : 1);
});
document.addEventListener('keyup', (e) => {
  rig.keys.delete(e.code);
  if (game ? e.code === 'KeyZ' || e.code === 'KeyC' : e.code === 'KeyQ' || e.code === 'KeyE') leanUp(e.code === 'KeyQ' || e.code === 'KeyZ' ? -1 : 1);
});
window.addEventListener('blur', () => rig.keys.clear());

// the burnt-in line every such camera stamps on its picture
const stamp = $('stamp');
const stage = $('stage');
let said = null; // (a line put under the stamp for a few seconds: which way of running was just chosen)
const began = new Date(2026, 10, 17, 14, 32, 7).getTime();
let clock = 0;
// The shutter: how many moments each frame is exposed for (?shutter=, 1 for none). Everything that moves is moved that
// many times a frame, a fraction of the frame's time each, and drawn each time; the picture is their sum. What moves
// fast is drawn along its path, as a camera draws it, in place of one sharp copy a frame.
let shutter = Math.max(1, Math.min(8, Math.round(Number(params.get('shutter') ?? 4))));
let shadowEvery = 1, frameNo = 0; // (the torch's shadow picture: drawn afresh every so many frames, quality.js)
let drew = false; // (the place was drawn since the loop last asked: quality.js times only such frames)
function tick(dt, settle = false) {
  const n = settle ? 1 : shutter;
  drew = true;
  frameNo++;
  for (let k = 0; k < n; k++) {
    const h = dt / n;
    if (vm?.torch) vm.torch.hold = k !== n >> 1 || frameNo % shadowEvery !== 0; // (its shadows are drawn once a frame, at the middle exposure: torch.js)
    clock += h;
    pad.update(h);
    if (rig.keys.has('ShiftLeft') || rig.keys.has('ShiftRight') || rig.run) input.latch = 0;
    rig.leanInput = pad.lean || input.held || input.latch;
    if (pad.used) document.body.classList.add('playing');
    rig.update(h);
    vm?.update(h, lens.exposure);
    game?.update(h);
    if (n > 1) lens.expose(world.scene, camera, 1 / n, k === 0);
  }
  lens.render(world.scene, camera, dt, clock, settle, n > 1);
  audio.update(dt);
  const now = new Date(began + clock * 1000);
  const two = (n) => String(n).padStart(2, '0');
  if (vm?.targets) stage.textContent = vm.targets.line();
  else if (game) {
    stage.textContent = menu?.line() ?? game.line();
    // what you have, at the foot of the picture: points, and rounds in the magazine
    // (rounds in the pistol / rounds carried beside them. Amber when you carry none; red with none at all, and for a
    // moment when a reload is asked for with nothing to load; white for a moment when you have just taken some)
    const tone = game.took > 0 ? 'took' : vm.ammo + vm.reserve === 0 || performance.now() - vm.outAt < 600 ? 'out' : vm.reserve === 0 ? 'low' : '';
    const score = `${game.points}\n<span class="${tone}">${vm.ammo} / ${vm.reserve}</span>`;
    if (score !== scoreEl.dataset.was) scoreEl.innerHTML = scoreEl.dataset.was = score;
    const prompt = menu && menu.state !== 'play' ? '' : menu?.hint() || game.prompt();
    if (prompt !== promptEl.textContent) promptEl.textContent = prompt;
    promptEl.classList.toggle('no', game.refused > 0);
    // (the end's last line: what begins again, by its name on whatever is in the player's hands; with others, the host's to press)
    const againText = coop?.active && !net?.isHost ? 'WAITING FOR THE HOST' : `${label('again')} \u00b7 AGAIN`;
    if (againText !== endAgain.textContent) endAgain.textContent = againText;
    promptEl.classList.toggle('got', game.noted());
  }
  else if (said) {
    stage.textContent = clock < said.until ? said.text : '';
    if (clock >= said.until) said = null;
  }
  stamp.textContent = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())} +0100`;
}

// How much is asked of the machine (quality.js): the exposures a frame, how large the place is drawn, the torch's
// shadow picture. What a test or a look asks for by name (?shutter=, ?ss=, ?dpr=) is left as asked.
lens.later = !stepped || params.has('later'); // (?later: so in a test too, for measuring)
const quality = createQuality({
  params,
  stepped,
  apply: (level) => {
    if (!params.has('shutter')) shutter = level.shutter;
    if (!params.has('dpr')) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, level.dpr));
    lens.set({ supersample: params.has('ss') ? Number(params.get('ss')) : level.ss, samples: level.samples });
    vm?.torch?.size(level.shadow);
    if (vm?.torch) vm.torch.scale = (params.has('ss') ? Number(params.get('ss')) : level.ss) / 1.6;
    shadowEvery = level.every;
    resize();
  },
});
// a few frames before anything is shown, so the exposure has found its place
for (let i = 0; i < 4; i++) tick(1 / 60, true);
document.body.classList.add('ready');
// The game opens on its title (menu.js). A test that drives the clock goes straight in, unless it asks for the menu.
if (game && (!stepped || params.has('menu'))) {
  // (the sound is waited for, a few seconds at most: the title has music and the menu its clicks)
  for (let n = 0; n < 150 && !audio.ready && audio.ctx; n++) await new Promise((r) => setTimeout(r, 80));
  boot.done('microphone');
  // with others: only where Patch has given the page rooms. Anywhere else these are made and do nothing.
  const matesEl = $('mates'), teamEl = $('end-team');
  let teamWas = '';
  // (with others, at the end: how many each of you put down)
  setInterval(() => {
    if (!coop?.active || !game.dead) {
      if (teamWas) teamEl.textContent = teamWas = '';
      return;
    }
    const rows = [['YOU', game.kills], ...[...coop.mates.values()].filter((m) => m.live).map((m) => [m.name, m.kills ?? 0])].sort((a, b) => b[1] - a[1]);
    const text = rows.map(([name, n]) => `${name.padEnd(16)}${String(n).padStart(3)}`).join(String.fromCharCode(10));
    if (text !== teamWas) teamEl.textContent = teamWas = text;
  }, 500);
  const told = () => {
    // (the others, under the camera's stamp: who is with you, and who is on the floor)
    const lines = coop?.active ? [...coop.mates.values()].filter((m) => m.live).map((m) => `<span class="${m.down ? 'down' : ''}">${m.name.replace(/[<&]/g, '')}${m.down ? ' \u00b7 DOWN' : ''}</span>`) : [];
    matesEl.innerHTML = lines.join('\n');
  };
  net = createNet({
    onChange: () => { coop?.onPlayers(); menu?.netChanged(); told(); },
    onStage: (stage, info) => { menu?.staged(stage, info); told(); },
    onMessage: (m, from, fromHost) => coop?.onMessage(m, from, fromHost),
    onHost: (mine) => { coop?.onHost(mine); told(); },
  });
  // (the others' figures and torches are made only where there can be others)
  const lights = net.available && params.get('matelights') !== '0' ? createMateLights({ renderer, world }) : null; // (?matelights=0: the others without their torches, for measuring what those cost)
  const mates = net.available ? await createMates({ world, vm, audio, camera, exposure: () => lens.exposure }) : null;
  if (mates && lights) Object.assign(mates, { defines: { MATES: 3 }, more: lights.uniforms });
  coop = createCoop({ net, rig, vm, game, audio, world, camera, doors, again: afresh, makeFigure: mates ? (m) => mates.make(m) : null, lights, onChange: told });
  menu = createMenu({ canvas, rig, vm, audio, game, pad, world, again: afresh, net, coop, quality });
  document.body.classList.add('menus');
  menu.open();
  // (Patch's test of a release: the page plays a little of itself, so that the test's footage shows the game. selftest.js)
  if (params.has('patch-test')) selfTest({ menu, game, vm, rig, camera, world, THREE });
} else $('boot').remove();
/** One frame: the menu's part of it, and the place's unless the menu is holding it still. */
const frame = (dt) => {
  if (menu && !menu.frame(dt)) return;
  coop?.frame(dt);
  tick(dt);
};
window.__sw = { THREE, renderer, world, camera, lens, rig, audio, vm, pad, input, tick, frame, menu, net, coop, startRun, again, game, doors, quality, ready: true };

if (!stepped) {
  let last = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    quality.frame(now, drew);
    drew = false;
    if (menu) return void frame(dt);
    if (game && !document.body.classList.contains('playing')) {
      // (the game waits while nobody is at it: before the first click, and whenever the pointer is let go)
      pad.update(dt);
      if (pad.used) document.body.classList.add('playing');
      return;
    }
    tick(dt);
  };
  requestAnimationFrame(loop);
}
