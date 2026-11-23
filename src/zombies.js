// The dead (?zombies). A trial of figures in this place: what matters is how they come at you.
//
// Each waits where it was put, standing with its back to you, until something tells it you are there: you come near,
// your torch rests on it, a shot is fired, or another of them starts. Nothing announces it. Its head comes round to
// you while the rest of it stays quite still; a moment later it is coming, flat out, straight at you, and does not let
// up until it is on you: the camera takes the blow. A round staggers it and slows it for a moment; enough of them, or
// one in the head, and it goes down where its run carries it.
//
// It has weight. It cannot turn on the spot at a run or be at speed in an instant: its turning and its speed are both
// pushed toward what it wants by forces with limits (see drive()). So from standing with its back to you it swings
// round and drives off, slow strides lengthening; at speed it turns in an arc and banks into it, its back pitching
// further forward the harder it is pushing; and when it reaches you it does not stop, it runs into you.
//
// Coming about from a stand is not done by that pushing at all, which can only swivel a body whose feet stay put. It
// is a recorded about-turn (four fifths of a second, stepped: a foot back and round, the weight over it, the other
// brought through). The turning in that recording is taken out of it and given to the figure itself, with the step it
// travels, so each foot stays on the floor where it was put down.
//
// The turn and the run are not one after the other. Half way round, with its weight already going the new way, it
// begins to push off: the run comes in under the rest of the turn over a third of a second, starting on whichever
// foot the turn has left forward, while the recording goes on bringing it round. Its push comes on over a stride,
// not at a stroke, and its whole body tips forward by as much as it is pushing, the way a sprinter leaves the blocks:
// most at the first strides, coming up as it reaches its speed.
//
// The dash is made of two recordings at once. The legs and hips are a true sprint (seven metres a second, long
// strides, feet coming high), so the ground it covers is the ground its feet are covering. Everything above the hips
// comes from a hunched, clawing run, kept in step with those legs. A zombie's own recorded run is a three-metre jog.
//
// A figure moves, so nothing about its light can be baked. Each is lit the way the hands are, from what the bake says
// of the place round it, and by the torch like every surface:
//   surroundings  a couple of dozen rays from its chest read the baked walls (and the sky through a window); gathered
//                 by the six ways a surface can face, they light it softly from whichever side the room is bright
//   sun           a ray toward the sun from its head and from its hips: where none is stopped, it stands in a patch
//   torch         the same beam and the same shadows as the walls take (see MOVING in world.js); it throws its own
//                 shadow down the corridor, since the torch's eye sees it like anything else
//   shine         skin is not chalk: where it faces half way between the torch and the camera it gives the torch
//                 back, a tight bright patch where it is glossy and a wide faint one where it is dull. How glossy,
//                 over each creature, is a map made with its model (public/people/<name>-rough.jpg, put there by
//                 tools/skin-maps.py). `?shine=` is how much of it (1 as it is, 0 none).
// Tools: tools/rig_zombie.py binds a downloaded figure to the skeleton its clips were recorded on (public/people).
//
// In the wave game (?game, game.js) there is no waiting and no noticing: there is a pool of the pale one, and each is
// put in somewhere you cannot see, already coming (out.spawn). A round breaks its run with a recorded stagger and it
// goes down by a recorded fall (STRUCK, FALLS); each cries out as it comes, and its feet are heard.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MOVING } from './world.js';
import { createNav } from './nav.js';
import { createRagdolls } from './ragdoll.js';
import { blood } from './blood.js';

const rand = (a, b) => a + Math.random() * (b - a);
// Who is in the building. The default is the five subjects made from the designer's own designs (tools/meshy.mjs makes and
// rigs each, tools/rig_made.py puts our recordings on it: public/people/<name>.glb). `?cast=<name>` is one of them
// alone; `?cast=old` is the first pair, two downloaded figures.
const Q = new URLSearchParams(location.search);
const TREAD = Number(Q.get('treadgain') ?? 1.15); // how loud the heavy one's footfall is through the air
const QUAKE = Number(Q.get('quake') ?? 1); // how much of the shudder at each of them (0: none)
const START_GAIT = Q.has('gait') ? Number(Q.get('gait')) - 1 : -1;
const WHICH = Q.get('cast') ?? 'all';
// `?game`: the wave game (game.js). Only the pale one, and several of him: a pool of figures, each put in out of your
// sight already coming (out.spawn) and taken up again once it has lain dead a while.
const GAME = Q.has('game');
const POOL = 8;
// Each subject: where it waits (x, z: all of them out of sight of the corridor), whose legs it runs on (`legs`, the
// sprint unless said) and whose arms and back (`arms`), how much of that run's full pace it makes, how much of the
// light its skin gives back (`tint`: a pale figure at the first pair's 0.62 is a white shape in the torch), how wide
// it is to a bullet (`wide`, m), and how long after the first of them has noticed you it comes (`after`, s).
const SUBJECTS = {
  pale: { x: 15.0, z: -2.3, arms: 'run4', pace: 0.9, tint: 0.36 }, // at the foot of the stairs
  grey: { x: 14.8, z: 1.9, arms: 'run5', pace: 0.86, tint: 0.42, after: 1.4 }, // across the stairwell doorway from it
  tall: { x: 9.3, z: 3.3, arms: 'run4', pace: 0.72, tint: 0.42, after: 3.2 }, // in room B: it comes out of the side door
  brute: { x: 15.3, z: -1.5, arms: 'run4', pace: 0.7, tint: 0.45, wide: 0.3, after: 5.0 },
  heavy: { x: 14.7, z: 1.3, legs: 'run2', arms: 'run2', pace: 1.0, tint: 0.38, wide: 0.45, after: 0.4 }, // it cannot sprint: a lumbering run, and it sets off early
};
const subject = (who, more = {}) => ({ who, waits: 'idle', still: 0.3, near: 5.0, ...SUBJECTS[who], ...(Q.has('tint') ? { tint: Number(Q.get('tint')) } : {}), ...more });
// (and two of the heavy one. the designer, 2026-11-21: "slower and rarer than the pale ones, but tankier and with deeper voice sounds")
const CAST = GAME ? [...Array.from({ length: POOL }, () => subject('pale')), ...Array.from({ length: 2 }, () => subject('heavy', { hp: 12 }))] : WHICH === 'old' ? [
  // who, where it waits (x, z), which way it faces (degrees: -90 looks back up the corridor toward the start, 90 away),
  // how slowly it stands, whose arms and back it runs with, how much of the sprint's full pace it makes, how near you
  // may come
  { who: 'man', x: 9.6, z: 0.3, face: 100, waits: 'idle', still: 0.3, arms: 'run4', pace: 0.9, near: 5.0 }, // his back to you
  { who: 'woman', x: 16.0, z: -0.45, face: 60, waits: 'idle', still: 0.25, arms: 'run5', pace: 0.84, near: 4.0 }, // in the stairwell, in the dark
] : WHICH === 'all' ? Object.keys(SUBJECTS).map((who, i) => subject(who, i === 0 ? { moved: 1.2 } : {}))
  // (`moved`: the first of them comes once you have gone this far from where you began; the rest follow it.
  // One alone waits where the first does; `?where=corridor` stands it in the corridor with its back to you.)
  : [Q.get('where') === 'corridor' ? subject(WHICH, { x: 9.6, z: 0.3, face: 100 }) : subject(WHICH, { x: 15.0, z: -2.3, moved: 1.2 })];
// The ways a subject can come at you. Each encounter it takes one of those marked `often` at random; number keys in
// the page hold it to one (1 is the first), 0 lets it choose again (`?gait=` holds it from the start). `legs`, `arms`,
// `pace` as in SUBJECTS; `lean`: how far its trunk is pitched forward at a run (radians; 0 leaves the recording's own
// stoop alone); `tip`: how much of the lean that comes of gaining speed it shows.
//   `fours`: it runs on its hands and feet: a round folds it and costs it speed, but it has no stagger of its own.
//   `low`: it goes on the floor. It waits lying in that crawl, hardly moving (`waits`), and never does the standing about-turn.
//   `from`: where it waits when it comes this way (a crawl from the stairs would take half a minute to arrive).
//   `quicken`: it comes this many times faster by the time it is on you than it set off, the same recording quickening.
//   `first`, `rush`: a slower recording it comes with to begin with, at that recording's own pace, until it is within
//   `rush` metres of you or is shot; then its run comes in over it.
// All are recordings of people. the designer on them (2026-11-20): the low crawl and the zombie crawl "sick", the low crawl
// "quite fluid"; sprint, running crawl and the two zombie runs "not bad"; either crawl going over to the running crawl
// "weird". Turned down outright: arms hung and swung by their own weight ("awful"), and a library sprint and three
// motions made from descriptions by the model service ("definitely not").
const REACH = 0.4; // how far short of a wall a walker's hands begin to come down (m: its fingers are long)
const ROOM_B = [9.3, 3.3]; // inside the side room half way down the corridor: out of sight, and 8 m from where you begin
const GAITS = {
  pale: [
    // (paces: the sprint 4.6 m/s, the two runs 3.9, on all fours 3.4, against your run of 4.4: see rig.js. They were 6.5, 5.1 and 3.9)
    { name: 'sprint', legs: 'sprint', arms: 'run4', pace: 0.64, often: true },
    { name: 'running crawl', legs: 'crawl', arms: 'crawl', pace: 1.4, lean: 0, tip: 0.2, fours: true, often: true },
    { name: 'low crawl', legs: 'crawl3', arms: 'crawl3', pace: 1, lean: 0, tip: 0, low: true, waits: 'crawl3', from: ROOM_B, often: true },
    { name: 'zombie crawl', legs: 'crawl2', arms: 'crawl2', pace: 1, lean: 0, tip: 0, low: true, waits: 'crawl2', from: ROOM_B, often: true },
    { name: 'low crawl, quickening', legs: 'crawl3', arms: 'crawl3', pace: 1, quicken: 2.2, lean: 0, tip: 0, low: true, waits: 'crawl3', from: ROOM_B },
    { name: 'zombie run', legs: 'run', arms: 'run', pace: 1.15, often: true },
    { name: 'zombie running', legs: 'run6', arms: 'run6', pace: 1.15, often: true },
    { name: 'zombie crawl, then low crawl', first: 'crawl2', rush: 4.5, legs: 'crawl3', arms: 'crawl3', pace: 1.3, lean: 0, tip: 0, low: true, waits: 'crawl2', from: ROOM_B },
    // (upright and slow: a stiff walk that does not stop. the designer, 2026-11-21: "we don't have any slower moving standing pale
    // ones right?" The recording is a shuffle of 0.4 m/s; it is played faster, to about a slow walking pace.)
    // `tuck`: whose arms it has instead when something is within their reach in front of it. Held out as recorded, they
    // went into every wall it came up to (the designer, 2026-11-21: "their arms seem to often go through walls and such").
    { name: 'walk', legs: 'walk', arms: 'walk', pace: 2.4, lean: 0, tip: 0, slow: true, tuck: 'idle', often: true },
  ],
  // The heavy one: a lumbering run of 1.8 m/s (its recording, slowed). `tank`: a round in its body does not stop it,
  // only one in its head makes it flinch; it is wide, and is held further off walls than the others.
  // `squeeze`: its arms swing 1.3 m wide and its body is 0.91 m, so where there is little room to either side of it (a
  // doorway is 1.08 m between its posts) it draws them in against its belly: the `tuck` arms, those it stands with (no
  // wider than its body. The walk's reach forward but a hand goes 0.86 m out to one side, into the wall beside a door).
  heavy: [{ name: 'lumber', legs: 'run2', arms: 'run2', pace: 0.72, slow: true, tank: true, tuck: 'idle', squeeze: true, often: true }],
};
const either = (who) => {
  const list = (GAITS[who] ?? []).filter((g) => g.often);
  return list[Math.floor(Math.random() * list.length)];
};
// The recordings to look through one at a time (keys [ and ] in the page): the first subject is stood down the way
// you are looking, facing you, doing just that one thing over and over. Each: its code on the picks page
// (public/picks/mixamo.html; a bare letter is what it does now, to compare), what it is, the clip, and whether it
// goes round without a pause; and for one recorded on a bed, how far it is let down to lie on the floor (m). For
// choosing between them; none of the coded ones is part of an encounter yet.
const SHOWN = [
  ['W', 'as he waits now', 'idle', true], ['W1', 'twitching', 'w1', true], ['W5', 'convulsing on the ground', 'w5'],
  ['S1', 'start into a sprint', 's1'],
  ['A', 'swipe, as he arrives now', 'attack'], ['A', 'neck bite, as he arrives now', 'bite'], ['A1', 'lunging to bite', 'a1'], ['A3', 'running to tackle', 'a3'],
  ['F1', 'biting on the ground', 'f1', true], ['F5', 'getting up from lying prone', 'f5'],
  ['H', 'flinch, as he is hit now', 'hit'], ['H1', 'big body blow, running', 'h1'], ['H2', 'hit in the legs, running', 'h2'], ['H4', 'hit in the side, running', 'h4'],
  ['G', 'falls forward, as he dies now', 'dying'], ['G', 'falls on his back, as he dies now', 'death'], ['G1', 'slips and falls on his stomach', 'g1'], ['G2', 'falls flat on his face', 'g2'], ['G9', 'dying, falling forward', 'g9'], ['G12', 'shot in the head, down on two knees', 'g12'],
  ['P1', 'dying from lying prone', 'p1'], ['P2', 'hit while prone', 'p2'], ['P4', 'lying, having a seizure', 'p4', true, 1.17],
];
const LOWER = /Hips|UpLeg|Leg|Foot|Toe/; // the bones a run's ground speed belongs to
const ONE_SHOT = ['hit', 'death', 'dying', 'attack', 'scream', 'lunge', 'standup', 'stumble', 'bite'];
// Recordings that travel, as they are used in an encounter: a copy of each is kept with its travel over the floor
// lifted out (`on:<name>`), and the figure itself is moved by what was lifted, a step at a time over open floor
// (nav.js). So a stagger or a fall goes where the recording went, and never through a wall. The recordings as they
// were made stay too, for looking through ([ and ]).
const LIFTED = ['g1', 'g2', 'g9', 'g12', 'p1', 'p2', 'a1', 'f1'];
const LOOPED = ['f1'];
// What a round does to it, and how it goes down (chosen 2026-11-20 from the seventeen fetched for the pale one):
//   struck running: no recording. Its legs keep going under it, the blow folds it forward and it loses over half its
//     pace. (The three recorded on a runner, h1, h2 and h4, each carry it four or five metres on and up to a metre to
//     one side: the designer, 2026-11-20, "they rapidly move to the side when they're shot ... go into walls, move too
//     fast", "just remove this one". They are still in the file, for [ and ].)
//   struck on the floor: it is knocked flat for a moment
//   killed running: its run carries it down (it slips, or pitches onto its face, or folds forward)
//   killed slow or standing: it folds forward or goes over backward; shot in the head, it drops to its knees
//   killed on the floor, or running on its hands and feet: it dies where it lies
const STRUCK = { floor: ['on:p2'] };
const FALLS = { fast: ['on:g1', 'on:g2', 'on:g9'], slow: ['dying', 'death', 'on:g9'], head: ['on:g12'], floor: ['on:p1'] };
// Killed, it goes limp at once (ragdoll.js) wherever it has the bones for it, and the falls above are only for one
// that has not, or with `?ragdoll=0`. the designer, 2026-11-21, of the recorded falls: "a lot of them keep doing this when
// they die" (one ends on its knees and stays there), and "as soon as they are killed, they ragdoll".
// How it is on you: standing, a swipe, a bite at the neck or a lunge to bite; from the floor, it bites where it lies.
const ARRIVES = { up: ['attack', 'bite', 'on:a1'], floor: ['on:f1'] };
const pick = (list) => list[Math.floor(Math.random() * list.length)];
// The spots along a figure on the floor that are kept off walls and furniture: [how far ahead of its hips (m), how far
// to its left, how much room it wants there]. Its head, its two elbows, its feet.
const LENGTH = [[0.8, 0, 0.26], [0.4, 0.42, 0.18], [0.4, -0.42, 0.18], [-0.7, 0, 0.2]];
// The parts of a body a round can be told to have gone into: [what it is, the bone at one end, the bone at the other
// (none: a ball above the first), how thick for a body 1.8 m tall (m)]. A little fuller than the body: a round that
// skims it counts.
const LIMBS = [
  ['head', 'Head', null, 0.135],
  ['chest', 'Spine', 'Neck', 0.15],
  ['hips', 'Hips', 'Spine', 0.14],
  ['arm', 'LeftArm', 'LeftForeArm', 0.055], ['arm', 'RightArm', 'RightForeArm', 0.055],
  ['forearm', 'LeftForeArm', 'LeftHand', 0.045], ['forearm', 'RightForeArm', 'RightHand', 0.045],
  ['thigh', 'LeftUpLeg', 'LeftLeg', 0.08], ['thigh', 'RightUpLeg', 'RightLeg', 0.08],
  ['shin', 'LeftLeg', 'LeftFoot', 0.06], ['shin', 'RightLeg', 'RightFoot', 0.06],
];
/** Sorts a figure's skin among its limbs (z.limbs[i].skin = [{ mesh, idx }]): each point of it goes with the limb
 * whose first bone is its strongest bone or the nearest above that, so a hand's skin is the forearm's and a foot's the
 * shin's. Done once, from the skin's own weights, whatever pose it is in. */
function skinOfLimbs(z) {
  const byBone = new Map(z.limbs.map((l) => [l.a, l]));
  const lists = new Map(z.limbs.map((l) => [l, new Map()]));
  z.model.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const bones = mesh.skeleton.bones, owner = bones.map((b) => { for (let o = b; o; o = o.parent) if (byBone.has(o)) return byBone.get(o); return null; });
    const si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight;
    for (let i = 0; i < si.count; i++) {
      let best = 0, bw = -1;
      for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; best = si.getComponent(i, c); } }
      const l = owner[best];
      if (!l) continue;
      const m = lists.get(l);
      if (!m.has(mesh)) m.set(mesh, [[], []]);
      m.get(mesh)[0].push(i);
      m.get(mesh)[1].push(best);
    }
  });
  for (const [l, m] of lists) l.skin = [...m].map(([mesh, [idx, bone]]) => ({ mesh, idx: Int32Array.from(idx), bone: Uint8Array.from(bone), at: new Float32Array(idx.length * 3) }));
  // (and each point's place as the figure was bound: what its bones turn)
  for (const l of z.limbs) for (const part of l.skin ?? []) {
    const pos = part.mesh.geometry.attributes.position;
    for (let k = 0; k < part.idx.length; k++) { const i = part.idx[k]; part.at[k * 3] = pos.getX(i); part.at[k * 3 + 1] = pos.getY(i); part.at[k * 3 + 2] = pos.getZ(i); }
  }
}
const AHEAD = 0.9; // how far along its way the spot is that a figure on the floor makes for (m): about its hips to its head
/** How far a lifted recording has carried its figure by a time in it: [x, z] in metres, in the figure's own frame. */
const travelAt = (L, t) => {
  let i = 1;
  while (i < L.stepT.length - 1 && L.stepT[i] < t) i++;
  const k = THREE.MathUtils.clamp((t - L.stepT[i - 1]) / Math.max(1e-5, L.stepT[i] - L.stepT[i - 1]), 0, 1);
  const a = L.step[i - 1], b = L.step[Math.min(i, L.step.length - 1)];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
};
// (what a figure is when it is put back to the beginning, whichever way that is done)
const FRESH = () => ({ prey: null, hp: 3, timer: 0, speed: 0, lit: 0, drift: 0, look: 0, snap: 0, gone: 0, spin: 0, bank: 0, push: 0, kick: 0, off: 0, off0: undefined, under: null, aim: null, lead: 0, acc: 0, pitch: 0, lift: 0, sink: 0, reach: 0, taken: 0, driving: false, carry: null, deadAt: 0, next: 0, voice: 0, stepped2: false, hearAt: undefined, heard: null, blowAt: -9, lunge: 0, squeeze: 0, mark: null, markAt: -9 });
// (the hips of these recordings are told in the skeleton's own frame, in which up is not y: nothing here may take a
// track's numbers for floor and height without turning them into the world's first. See `frame` below.)

const vertexShader = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
out vec2 vUv;
out vec3 vW;
out vec3 vN;
void main() {
  vUv = uv;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 w = modelMatrix * vec4(transformed, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * objectNormal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const fragmentShader = /* glsl */ `
precision highp float;
${MOVING}
uniform sampler2D tBase;
uniform sampler2D tNormal;
uniform float uCut;
uniform float uRelief;
uniform vec3 uAmb[6];
uniform vec3 uSun;
uniform vec3 uSunDir;
uniform float uColour;
uniform vec3 uTint;
uniform sampler2D tRough;
uniform float uShine;
in vec2 vUv;
in vec3 vW;
in vec3 vN;
layout(location = 0) out vec4 outC;
vec3 surroundings(vec3 n) {
  vec3 s = n * n;
  return s.x * (n.x > 0.0 ? uAmb[0] : uAmb[1]) + s.y * (n.y > 0.0 ? uAmb[2] : uAmb[3]) + s.z * (n.z > 0.0 ? uAmb[4] : uAmb[5]);
}
void main() {
  vec4 t = texture(tBase, vUv);
  if (t.a < uCut) discard;
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 n = N;
  if (uRelief > 0.0) {
    vec3 q0 = dFdx(vW), q1 = dFdy(vW);
    vec2 st0 = dFdx(vUv), st1 = dFdy(vUv);
    vec3 T = q0 * st1.t - q1 * st0.t, B = -q0 * st1.s + q1 * st0.s;
    float inv = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
    vec3 m = texture(tNormal, vUv).xyz * 2.0 - 1.0;
    n = normalize(T * inv * m.x * uRelief + B * inv * m.y * uRelief + N * m.z);
  }
  vec3 albedo = t.rgb * uTint;
  albedo = mix(vec3(dot(albedo, vec3(0.333))), albedo, uColour);
  // (a torch held a pace from a body lights a hand's breadth of it, and a camera's level circuit cannot follow a face
  // that fills the frame in a third of a second: within a couple of metres the beam is taken down, or all that is
  // seen of the moment it reaches you is white)
  float near = min(1.0, pow(distance(vW, uTorchPos) / 2.4, 1.5));
  vec3 beam = movingLight(vW, n) * near;
  vec3 light = surroundings(n) + uSun * max(dot(n, uSunDir), 0.0) + beam;
  // the torch given back by the skin itself (gTorch and gTorchL: how much of the torch reaches here and from where,
  // left by movingLight). A twentieth of what falls on skin is given back so, gathered into a patch as tight as the
  // skin there is glossy.
  vec3 shine = vec3(0.0);
  if (uShine > 0.0 && gTorch > 0.0) {
    float rough = clamp(texture(tRough, vUv).g * 0.9, 0.2, 1.0); // (damp skin: a little glossier than the map has it)
    float a = rough * rough;
    float tight = clamp(2.0 / (a * a) - 2.0, 4.0, 400.0);
    vec3 V = normalize(cameraPosition - vW);
    float nh = max(dot(n, normalize(gTorchL + V)), 0.0);
    shine = uTorchCol * gTorch * near * max(dot(n, gTorchL), 0.0) * 0.05 * (tight + 8.0) / 8.0 * pow(nh, tight) * uShine;
  }
  outC = vec4(albedo * light + shine, 1.0);
}`;

/** How a figure is drawn (the others, with others in the building, are drawn the same way: mates.js). */
export const PEOPLE_SHADER = { vertexShader, fragmentShader };

export async function createZombies({ world, rig, radiance, shells, audio }) {
  const loader = new GLTFLoader();
  const names = [...new Set(CAST.map((c) => c.who))];
  const files = Object.fromEntries(
    await Promise.all(names.map(async (n) => [n, { gltf: await loader.loadAsync(`./people/${n}.glb`), info: await (await fetch(`./people/${n}.json`)).json(), rough: await new THREE.TextureLoader().loadAsync(`./people/${n}-rough.jpg`).catch(() => null) }])),
  );
  // (how glossy a skin is with no map of it: quite dull, all over)
  const dull = new THREE.DataTexture(new Uint8Array([217, 217, 217, 255]), 1, 1);
  dull.needsUpdate = true;
  for (const f of Object.values(files)) {
    if (!f.rough) continue;
    f.rough.flipY = false; // (laid out as the model's own pictures are)
    f.rough.colorSpace = THREE.NoColorSpace;
    f.rough.anisotropy = 4;
    f.rough.needsUpdate = true;
  }
  const SHINE = Q.has('shine') ? Number(Q.get('shine')) : 1;
  // where there is floor for a figure, and the way over it from one place to another: made from the place as loaded
  const nav = createNav({ roots: world.roots, solid: world.solid, floor: world.ground, start: [world.meta.start[0], world.meta.start[2]], low: 0.2 });
  // (what a killed one's body falls in: the building as a walker finds it)
  const dolls = Q.get('ragdoll') === '0' ? null : await createRagdolls({ solid: world.solid });
  const sunDir = world.sunDir.clone().normalize();
  const sunFull = world.light.sunCol.clone().multiplyScalar(1 / Math.max(0.2, sunDir.y)); // (what a surface square to the sun takes)
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const DIRS = [];
  for (let i = 0; i < 26; i++) {
    const y = 1 - (2 * (i + 0.5)) / 26;
    const r = Math.sqrt(1 - y * y);
    DIRS.push(new THREE.Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r));
  }
  // the soft dark a standing body leaves on the floor at its feet
  const blobMap = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,0.6)');
    r.addColorStop(0.55, 'rgba(0,0,0,0.28)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();

  const all = [];
  for (const [index, c] of CAST.entries()) {
    const { gltf, info } = files[c.who];
    // Every recording comes with its first key one frame in, and until then it is held as it was: played round and
    // round, that is the whole figure stopped for a thirtieth of a second once a stride while it is carried on over
    // the floor all the same. Each is moved back to begin at its first key.
    const shared = files[c.who]; // (what figures made from one file have in common: worked out for the first of them)
    if (!shared.begun) {
      shared.begun = true;
      const starts = gltf.animations.map((clip) => Math.min(...clip.tracks.map((k) => k.times[0])));
      const moved = new Set(); // (tracks of one file share their lists of times: each list is moved once)
      for (const [i, clip] of gltf.animations.entries()) {
        for (const k of clip.tracks) {
          if (moved.has(k.times)) continue;
          moved.add(k.times);
          for (let j = 0; j < k.times.length; j++) k.times[j] -= starts[i];
        }
        clip.resetDuration();
      }
    }
    // (each figure is its own copy of what was loaded, skeleton and all: there may be several from one file)
    const model = SkeletonUtils.clone(gltf.scene);
    const group = new THREE.Group();
    group.add(model);
    dolls?.rest(model); // (how its joints lie as it stands in its file: what a limp body's limits are measured against)
    const amb = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3(0.002, 0.002, 0.002));
    const uSun = { value: new THREE.Vector3() };
    model.traverse((o) => {
      if (!o.isMesh) return;
      const old = o.material;
      const hair = /hair/i.test(old.name);
      if (old.map) old.map.anisotropy = 8;
      o.material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
        uniforms: {
          ...world.flash,
          tBase: { value: old.map }, tNormal: { value: old.normalMap ?? old.map }, uRelief: { value: old.normalMap ? 0.9 : 0 },
          uCut: { value: hair || old.alphaTest > 0 || old.transparent ? 0.45 : 0 },
          uAmb: { value: amb }, uSun, uSunDir: { value: sunDir }, uColour: { value: 0.7 }, uTint: { value: new THREE.Vector3().setScalar(c.tint ?? 0.62) },
          tRough: { value: files[c.who].rough ?? dull }, uShine: { value: SHINE },
        },
      });
      o.frustumCulled = false; // (its box is the standing figure's: a fallen one would vanish at the edge of the frame)
    });
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: blobMap, transparent: true, depthWrite: false, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    blob.rotation.x = -Math.PI / 2;
    blob.layers.set(1);
    blob.renderOrder = 2;
    world.scene.add(group, blob);
    const mixer = new THREE.AnimationMixer(model);
    const acts = {};
    for (const clip of gltf.animations) {
      acts[clip.name] = mixer.clipAction(clip);
      if (ONE_SHOT.includes(clip.name)) {
        acts[clip.name].setLoop(THREE.LoopOnce, 1);
        acts[clip.name].clampWhenFinished = true;
      }
    }
    // the dash: one run's legs under another run's arms and back (z.gait, below, makes it)
    const half = (name, from, lower) => new THREE.AnimationClip(name, from.duration, from.tracks.filter((k) => LOWER.test(k.name.split('.')[0]) === lower).map((k) => k.clone()));
    // Its first strides are short ones, and grow. A short stride is the run mixed with the middle of the run itself:
    // every joint held where it is on average through a stride. That is a run with less reach, and nothing else about
    // it changed. (Mixed with how it happened to be standing instead, it is half a run and half a crouch: it sinks,
    // feet together, and comes up again.)
    const middle = (name, from) => new THREE.AnimationClip(name, from.duration, from.tracks.map((k) => {
      const size = k.getValueSize();
      const n = Math.max(1, k.times.length - 1); // (the last key is the first again)
      const sum = new Array(size).fill(0);
      for (let i = 0; i < n; i++) {
        let sign = 1;
        if (size === 4) {
          let dot = 0;
          for (let j = 0; j < 4; j++) dot += k.values[j] * k.values[i * 4 + j];
          if (dot < 0) sign = -1;
        }
        for (let j = 0; j < size; j++) sum[j] += sign * k.values[i * size + j];
      }
      const len = size === 4 ? Math.hypot(...sum) : n;
      const v = sum.map((x) => x / len);
      return new k.constructor(k.name, [0, from.duration], [...v, ...v]);
    }));
    const hips = model.getObjectByName('mixamorigHips') ?? model;
    // the about-turn: its legs, with the turning and the travelling lifted out of the recording (see above)
    const about = gltf.animations.find((a) => a.name === 'turn180');
    let turn = null;
    if (about && hips.parent) {
      if (!shared.about) {
        group.updateMatrixWorld(true);
        const frame = hips.parent.getWorldQuaternion(new THREE.Quaternion()); // (the recording's hips are told in this frame)
        const size = hips.parent.getWorldScale(new THREE.Vector3()).x;
        const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(frame.clone().invert()); // the world's upright, in that frame
        const rq = about.tracks.find((k) => /Hips\.quaternion$/.test(k.name));
        const rp = about.tracks.find((k) => /Hips\.position$/.test(k.name));
        const q0 = new THREE.Quaternion().fromArray(rq.values, 0).invert();
        const q = new THREE.Quaternion();
        const rel = new THREE.Quaternion();
        const un = new THREE.Quaternion();
        const yaw = [];
        let last = 0;
        for (let i = 0; i < rq.times.length; i++) {
          q.fromArray(rq.values, i * 4);
          rel.copy(q).multiply(q0); // from how it stood at first to how it stands now
          let a = 2 * Math.atan2(rel.x * axis.x + rel.y * axis.y + rel.z * axis.z, rel.w); // the part of that which is turning about the upright
          while (a - last > Math.PI) a -= 2 * Math.PI;
          while (a - last < -Math.PI) a += 2 * Math.PI;
          last = a;
          yaw.push(a);
          un.setFromAxisAngle(axis, -a).multiply(q).toArray(rq.values, i * 4);
        }
        // the travel over the floor comes out of the recording too (its rise and fall stay in), and is kept in metres
        const step = [];
        const v = new THREE.Vector3();
        const back = frame.clone().invert();
        for (let i = 0; i < rp.times.length; i++) {
          v.set(rp.values[i * 3] - rp.values[0], rp.values[i * 3 + 1] - rp.values[1], rp.values[i * 3 + 2] - rp.values[2]).applyQuaternion(frame);
          step.push([v.x * size, v.z * size]);
          v.y = 0;
          v.applyQuaternion(back);
          rp.values[i * 3] -= v.x;
          rp.values[i * 3 + 1] -= v.y;
          rp.values[i * 3 + 2] -= v.z;
        }
        shared.about = { yawT: rq.times, yaw, stepT: rp.times, step, total: yaw[yaw.length - 1], length: about.duration };
      }
      turn = {
        legs: mixer.clipAction(half(`turn-legs-${index}`, about, true)),
        upper: mixer.clipAction(half(`stand-upper-${index}`, gltf.animations.find((a) => a.name === c.waits), false)),
        ...shared.about,
      };
      turn.legs.setLoop(THREE.LoopOnce, 1);
      turn.legs.clampWhenFinished = true;
    }
    // The recordings that travel (LIFTED): a copy of each with its travel over the floor lifted out, and what was
    // lifted kept in metres, in the figure's own frame, for moving the figure itself by.
    const lifted = (shared.lifted ??= {});
    if (hips.parent) {
      group.updateMatrixWorld(true);
      const frame = hips.parent.getWorldQuaternion(new THREE.Quaternion());
      const size = hips.parent.getWorldScale(new THREE.Vector3()).x;
      const back = frame.clone().invert();
      const v = new THREE.Vector3();
      for (const name of LIFTED) {
        const from = gltf.animations.find((a) => a.name === name);
        if (!from) continue;
        if (!lifted[name]) {
          const copy = from.clone();
          copy.name = `on:${name}`;
          const rp = copy.tracks.find((k) => /Hips\.position$/.test(k.name));
          const step = [];
          let far = 0;
          for (let i = 0; rp && i < rp.times.length; i++) {
            v.set(rp.values[i * 3] - rp.values[0], rp.values[i * 3 + 1] - rp.values[1], rp.values[i * 3 + 2] - rp.values[2]).applyQuaternion(frame);
            step.push([v.x * size, v.z * size]);
            far = Math.max(far, Math.hypot(v.x, v.z) * size);
            v.y = 0;
            v.applyQuaternion(back);
            rp.values[i * 3] -= v.x;
            rp.values[i * 3 + 1] -= v.y;
            rp.values[i * 3 + 2] -= v.z;
          }
          lifted[name] = { clip: copy, stepT: rp ? rp.times : [0, copy.duration], step: step.length ? step : [[0, 0], [0, 0]], far, seconds: copy.duration };
        }
        const a = (acts[`on:${name}`] = mixer.clipAction(lifted[name].clip));
        if (!LOOPED.includes(name)) {
          a.setLoop(THREE.LoopOnce, 1);
          a.clampWhenFinished = true;
        }
      }
    }
    const z = {
      partner: null, still: [], turn, legsFor: 1, armsFor: 1, beat: 0, inStep: 0, pace: c.pace, style: null,
      toes: [model.getObjectByName('mixamorigLeftToeBase'), model.getObjectByName('mixamorigRightToeBase')],
      index, who: c.who, cast: c, group, model, mixer, acts, info, blob, hips, amb, uSun, lifted, carry: null, tone: rand(0.86, 1.1),
      tall: info.tall, chest: new THREE.Vector3(), seenAt: new THREE.Vector3(), since: rand(0, 0.2), sunNow: 0, sunTo: 0,
      ambTo: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3(0.002, 0.002, 0.002)),
      head: model.getObjectByName('mixamorigHead'), neck: model.getObjectByName('mixamorigNeck'), spine: model.getObjectByName('mixamorigSpine1'),
      waist: model.getObjectByName('mixamorigSpine'), thighs: [model.getObjectByName('mixamorigLeftUpLeg'), model.getObjectByName('mixamorigRightUpLeg')].filter(Boolean),
      seed: 1.7 + index * 2.39, snap: 0, snapAxis: new THREE.Vector3(1, 0, 0), snapBy: 0,
      limbs: LIMBS.map(([name, a, b, r]) => ({ name, a: model.getObjectByName(`mixamorig${a}`), b: b ? model.getObjectByName(`mixamorig${b}`) : null, r: (r * info.tall) / 1.8 })).filter((l) => l.a && (l.b || l.name === 'head')),
      marks: [], // (the wounds that show on it)
    };
    skinOfLimbs(z);
    /** Go over to a clip: `again` starts it afresh if it is already the one playing, `at` seconds into it. */
    z.play = (name, fade = 0.3, again = false, scale = 1, at = 0) => {
      const next = acts[name];
      if (!next) return;
      next.timeScale = scale;
      const L = name.startsWith('on:') ? lifted[name.slice(3)] : null;
      if (z.now === name) {
        if (again) {
          next.reset().play();
          next.time = at;
          z.carry = L ? { L, a: next, t: at, at: travelAt(L, at) } : null;
        }
        return;
      }
      z.carry = L ? { L, a: next, t: at, at: travelAt(L, at) } : null;
      next.reset().setEffectiveWeight(1).fadeIn(fade).play();
      next.time = at;
      if (z.now && acts[z.now]) acts[z.now].fadeOut(fade);
      if (z.now === 'dash') for (const a of [z.partner, ...z.still, z.tucked].filter(Boolean)) a.fadeOut(fade);
      for (const a of z.under ?? []) if (a !== next) a.fadeOut(fade);
      z.under = null;
      z.now = name;
    };
    /**
     * The run. It comes in over what the figure was doing in a third of a second, whatever its speed; how long its
     * strides are is `reach` (0 none, 1 the recording's), and they come at `rate` of the recording's. `begin`: how far
     * through a stride it starts.
     */
    z.run = (reach, rate, begin = 0) => {
      if (z.now !== 'dash') {
        // the legs and arms start unseen under whatever it was doing, which stays until the run has taken over
        for (const a of [acts.dash, z.partner, ...z.still, z.tucked].filter(Boolean)) {
          a.reset();
          a.weight = 0;
          a.play();
        }
        if (z.now !== 'turn') z.under = [acts[z.now]].filter(Boolean);
        z.now = 'dash';
        z.carry = null;
        z.began = out.clock;
        acts.dash.time = begin * z.legsFor;
      }
      const w = THREE.MathUtils.smoothstep(out.clock - z.began, 0, BLEND);
      z.reach = reach;
      z.taken = w;
      // (its arms: the run's own, or, as far as it is `tuck`ed, the ones it has when something is in front of them)
      const tuck = z.tucked ? z.tuck : 0;
      acts.dash.weight = w * reach;
      z.partner.weight = w * reach * (1 - tuck);
      z.still[0].weight = w * (1 - reach);
      z.still[1].weight = w * (1 - reach) * (1 - tuck);
      if (z.tucked) z.tucked.weight = w * tuck;
      acts.dash.timeScale = rate;
      for (const a of z.under ?? []) a.weight = 1 - w;
    };
    /**
     * The run it comes at you with (one of GAITS, or what SUBJECTS gives it): whose legs, whose arms and back, how
     * much of that run's pace. The dash is made of these: the legs' half of one recording and the arms' half of
     * another, kept in step. It can be made again at any time, which stops whatever the figure was doing.
     */
    let made = 0;
    z.gait = (g) => {
      model.position.y = 0;
      mixer.stopAllAction();
      for (const a of [acts.dash, z.partner, ...z.still, z.tucked].filter(Boolean)) mixer.uncacheClip(a.getClip());
      const find = (n) => gltf.animations.find((a) => a.name === n);
      const sprint = find(g.legs ?? 'sprint') ?? find('sprint'); // (the run its legs are: the sprint, unless it is one that cannot)
      const above = find(g.arms ?? 'run4') ?? sprint;
      made++;
      const legsOf = half(`dash-legs-${index}-${made}`, sprint, true);
      const armsOf = half(`dash-arms-${index}-${made}`, above, false);
      acts.dash = mixer.clipAction(legsOf);
      z.partner = mixer.clipAction(armsOf);
      z.partner.timeScale = 0; // (kept in step with the legs by hand: see update)
      const down = g.tuck && Q.get('tuck') !== '0' ? find(g.tuck) : null;
      z.tucked = down ? mixer.clipAction(half(`dash-tuck-${index}-${made}`, down, false)) : null;
      z.tuck = 1; // (down to begin with: it may be put in facing a wall. They come up when there is room for them)
      z.still = [mixer.clipAction(middle(`dash-legs-middle-${index}-${made}`, legsOf)), mixer.clipAction(middle(`dash-arms-middle-${index}-${made}`, armsOf))];
      z.legsFor = sprint.duration;
      z.armsFor = above.duration;
      z.beat = info.clips[sprint.name]?.beat ?? 0;
      z.inStep = (info.clips[above.name]?.beat ?? 0) - z.beat; // (how far through its own stride the arms' clip is when the legs' begins)
      z.native = info.clips[sprint.name]?.speed ?? 7; // the ground that run covers as recorded
      z.pace = (g.pace ?? c.pace) * Number(Q.get('pace') ?? 1);
      z.runSpeed = z.native * z.pace;
      z.style = g;
      const known = (shared.measured ??= {})[g.name ?? '-'];
      if (known) Object.assign(z, known);
      else {
      // (shortened, its strides no longer reach down to the floor: how far short they fall, for each length of stride)
      z.short = [];
      for (const a of [acts.dash, z.still[0]]) a.reset().play();
      for (let i = 0; i <= 8; i++) {
        acts.dash.weight = i / 8;
        z.still[0].weight = 1 - i / 8;
        let low = Infinity;
        for (let j = 0; j < 20; j++) {
          acts.dash.time = (j / 20) * z.legsFor;
          mixer.update(0);
          group.updateMatrixWorld(true);
          for (const toe of z.toes) low = Math.min(low, toe.getWorldPosition(new THREE.Vector3()).y);
        }
        z.short.push(low);
      }
      for (let i = 0; i <= 8; i++) z.short[i] -= z.short[8];
      // (and where in a stride a foot is on the floor: 1 with one down, 0 with both in the air, and between at the edges)
      const feet = [];
      for (let j = 0; j < 40; j++) {
        acts.dash.time = (j / 40) * z.legsFor;
        mixer.update(0);
        group.updateMatrixWorld(true);
        feet.push(Math.min(...z.toes.map((toe) => toe.getWorldPosition(new THREE.Vector3()).y)));
      }
      const floor = Math.min(...feet);
      let plant = feet.map((y) => (y < floor + 0.035 ? 1 : 0));
      for (let n = 0; n < 2; n++) plant = plant.map((v, j) => (plant[(j + 39) % 40] + 2 * v + plant[(j + 1) % 40]) / 4);
      z.planted = (phase) => {
        const at = (((phase % 1) + 1) % 1) * 40;
        const j = Math.floor(at) % 40;
        return plant[j] + (plant[(j + 1) % 40] - plant[j]) * (at - Math.floor(at));
      };
      // (a motion that was made, not recorded, can ride clear of the floor: how far its lowest foot, or hand if it goes
      // on its hands, stays above it through a stride. The figure is let down by that much while it runs so.)
      const hands = ['mixamorigLeftHand', 'mixamorigRightHand'].map((n) => model.getObjectByName(n)).filter(Boolean);
      let clear = Infinity;
      const sweep = [9, -9, 0]; // (where its hands go through a stride: from how far round to how far round of straight ahead, and how far out)
      acts.dash.reset().play();
      z.partner.reset().play();
      acts.dash.weight = z.partner.weight = 1;
      for (let j = 0; j < 40; j++) {
        acts.dash.time = (j / 40) * z.legsFor;
        z.partner.time = (((j / 40 + z.inStep) % 1) + 1) % 1 * z.armsFor;
        mixer.update(0);
        group.updateMatrixWorld(true);
        for (const toe of z.toes) clear = Math.min(clear, toe.getWorldPosition(new THREE.Vector3()).y - group.position.y - 0.02);
        for (const hand of hands) {
          const at = hand.getWorldPosition(new THREE.Vector3());
          clear = Math.min(clear, at.y - group.position.y - 0.09);
          let round = Math.atan2(at.x - group.position.x, at.z - group.position.z) - group.rotation.y;
          round = Math.atan2(Math.sin(round), Math.cos(round));
          sweep[0] = Math.min(sweep[0], round);
          sweep[1] = Math.max(sweep[1], round);
          sweep[2] = Math.max(sweep[2], Math.hypot(at.x - group.position.x, at.z - group.position.z));
        }
      }
      z.sweep = sweep;
      z.float = Math.max(0, clear);
      shared.measured[g.name ?? '-'] = { short: z.short, planted: z.planted, float: z.float, sweep: z.sweep };
      }
      mixer.stopAllAction();
      z.now = null;
    };
    z.gait((START_GAIT >= 0 ? GAITS[c.who]?.[START_GAIT] : either(c.who)) ?? c);
    mixer.stopAllAction();
    all.push(z);
  }
  /** Each back where it waits, whole, knowing nothing. */
  const reset = () => {
    for (const z of all) {
      const c = z.cast;
      if (z.doll) dolls.free(z.doll);
      z.doll = null;
      unmark(z);
      z.mixer.stopAllAction();
      z.now = null;
      if (GAME) {
        // (in the wave game none of them is anywhere until it is put in: see out.spawn)
        Object.assign(z, FRESH(), { state: 'gone' });
        z.group.visible = z.blob.visible = false;
        z.group.position.set(0, -50, 0);
        continue;
      }
      const spot = c.face === undefined && z.style?.from ? z.style.from : [c.x, c.z]; // (some ways of coming have their own place to wait)
      const stand = nav.nearest(spot[0], spot[1]) ?? spot; // (never put down inside something)
      z.group.position.set(stand[0], 0, stand[1]);
      // (it faces the way it was told to, or the way it will set off for where you begin)
      const way = c.face === undefined ? nav.route(stand[0], stand[1], world.meta.start[0], world.meta.start[2]) : [];
      z.group.rotation.y = way.length ? Math.atan2(way[0][0] - stand[0], way[0][1] - stand[1]) : THREE.MathUtils.degToRad(c.face ?? -90);
      Object.assign(z, FRESH(), { state: 'wait' });
      z.model.rotation.set(0, 0, 0);
      z.model.position.y = 0;
      z.route = null; // the way it is taking to you (see steer)
      z.held = 0;
      z.freeing = null;
      z.replan = 0;
      z.startFrom = null; // (where you were when it began to wait: see `moved`)
      if (z.style?.waits && z.acts[z.style.waits]) z.play(z.style.waits, 0, false, 0.04, rand(0, 2)); // (lying where it will crawl from, all but still)
      else z.play(c.waits, 0, false, c.still ?? 1, rand(0, 2));
      z.mixer.update(0);
    }
  };
  reset();

  const L = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const sums = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3());
  const wts = new Float32Array(6);
  /** The light on a figure, read again from the place it now stands in. */
  function relight(z, first = false) {
    z.hips.getWorldPosition(z.chest);
    from.copy(z.chest);
    from.y = Math.max(from.y + 0.25, z.group.position.y + 0.35);
    for (const s of sums) s.set(0, 0, 0);
    wts.fill(0);
    for (const d of DIRS) {
      L.copy(radiance(from, d));
      const ws = [Math.max(d.x, 0), Math.max(-d.x, 0), Math.max(d.y, 0), Math.max(-d.y, 0), Math.max(d.z, 0), Math.max(-d.z, 0)];
      for (let i = 0; i < 6; i++) {
        const w = ws[i] * ws[i];
        sums[i].addScaledVector(L, w);
        wts[i] += w;
      }
    }
    for (let i = 0; i < 6; i++) {
      sums[i].multiplyScalar(1 / Math.max(wts[i], 1e-4));
      z.ambTo[i].copy(sums[i]);
      if (first) z.amb[i].copy(sums[i]);
    }
    let open = 0;
    for (const h of [0.2, -0.45]) {
      to.copy(from);
      to.y += h;
      ray.set(to, sunDir);
      ray.far = 60;
      if (ray.intersectObjects(shells, false).length === 0) open += 0.5;
    }
    z.sunTo = open;
    if (first) {
      z.sunNow = open;
      z.uSun.value.copy(sunFull).multiplyScalar(z.sunNow);
    }
  }
  for (const z of all) relight(z, true);

  const out = { all, clock: 0, struck: 0, nav, dolls };
  /** Whom one of them is after: somebody else in the building (`z.prey`: where they are, `pos`, and which way they face, `yaw`), or you. */
  const P = (z) => z.prey ?? rig;
  if (GAME) {
    // (each way of coming is measured now, and every figure of the pool is drawn for the first few frames, out of the
    // way: so that none of them costs a pause when it first comes)
    for (const g of GAITS.pale) all[0].gait(g);
    for (const z of all) z.group.visible = true;
    out.warming = 4;
  }
  let held = START_GAIT >= 0 ? START_GAIT : null; // (the way of running they are held to, if any)
  out.reset = () => {
    for (const z of all) {
      const g = GAME ? null : held === null ? either(z.who) : GAITS[z.who]?.[held];
      if (g && g !== z.style) z.gait(g);
    }
    reset();
    for (const z of all) relight(z, true);
  };
  /**
   * Holds every subject that has an nth way of coming at you to it (n from 0), or with n = 9 lets each choose between
   * its first two again; all of them go back to where they wait. Returns what to call it, or null if none has one.
   */
  out.gait = (n) => {
    if (n !== 9 && !all.some((z) => GAITS[z.who]?.[n])) return null;
    held = n === 9 ? null : n;
    out.reset();
    return n === 9 ? 'either' : all.map((z) => GAITS[z.who]?.[n]?.name).find(Boolean);
  };
  out.gaits = (who) => (GAITS[who] ?? []).map((g) => g.name);
  /**
   * The next (step 1) or the last (-1) of the recordings to look through, on the first subject: it is put down the
   * way you are looking, facing you, far enough off that what travels in the recording ends about three metres from
   * you. Returns what to call it. The encounter is over until it is started again (out.reset).
   */
  let showing = -1;
  out.show = (step) => {
    const z = all[0];
    const list = z ? SHOWN.filter((s) => z.acts[s[2]]) : [];
    if (!list.length) return null;
    showing = ((showing < 0 ? (step > 0 ? 0 : list.length - 1) : showing + step) + list.length) % list.length;
    const [code, what, clip, loops, drop = 0] = list[showing];
    // (where the recording carries it to over the floor, at its furthest, told in the figure's own frame: x its left, z ahead)
    let ex = 0, ez = 0;
    const track = z.acts[clip].getClip().tracks.find((k) => /Hips\.position$/.test(k.name));
    if (track && z.hips.parent) {
      z.group.updateMatrixWorld(true);
      const frame = z.hips.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(z.group.getWorldQuaternion(new THREE.Quaternion()).invert());
      const size = z.hips.parent.getWorldScale(new THREE.Vector3()).x;
      const v = new THREE.Vector3();
      for (let n = 3; n < track.values.length; n += 3) {
        v.set(track.values[n] - track.values[0], track.values[n + 1] - track.values[1], track.values[n + 2] - track.values[2]).applyQuaternion(frame).multiplyScalar(size);
        if (Math.hypot(v.x, v.z) > Math.hypot(ex, ez)) { ex = v.x; ez = v.z; }
      }
    }
    const travel = Math.hypot(ex, ez) > 0.5 ? Math.hypot(ex, ez) : 0;
    // It is put so that it ends about three metres in front of you, having come toward you: that far further off, and
    // turned so that the way it travels (not always the way it faces) is the way to you.
    const fx = -Math.sin(rig.yaw), fz = -Math.cos(rig.yaw);
    const far = 3 + travel;
    const at = nav.nearest(rig.pos.x + fx * far, rig.pos.z + fz * far) ?? [rig.pos.x + fx * far, rig.pos.z + fz * far];
    const turned = Math.atan2(rig.pos.x - at[0], rig.pos.z - at[1]) - (travel ? Math.atan2(ex, ez) : 0);
    for (const o of all) {
      if (o.doll) dolls.free(o.doll);
      o.doll = null;
      o.mixer.stopAllAction();
      Object.assign(o, { now: null, state: 'shown', speed: 0, acc: 0, lift: 0, sink: 0, bank: 0, pitch: 0, kick: 0, shown: null });
      o.model.position.y = 0;
      o.model.rotation.set(0, 0, 0);
      if (o !== z) o.group.position.set(0, -50, 0); // (the others, out of the way)
    }
    z.group.position.set(at[0], 0, at[1]);
    z.group.rotation.y = turned;
    const a = z.acts[clip];
    a.reset();
    a.setLoop(loops ? THREE.LoopRepeat : THREE.LoopOnce, loops ? Infinity : 1);
    a.clampWhenFinished = !loops;
    a.timeScale = 1;
    a.setEffectiveWeight(1);
    a.play();
    z.now = clip;
    z.shown = { a, loops, wait: 0, drop };
    relight(z, true);
    return `${showing + 1}/${list.length} \u00b7 ${code} ${what}`;
  };
  const d = new THREE.Vector3();
  const p = new THREE.Vector3();
  /** Is there nothing of the building between these two places? */
  const clear = (a, b) => {
    to.copy(b).sub(a);
    const reach = to.length();
    ray.set(a, to.normalize());
    ray.far = reach;
    return ray.intersectObjects(shells, false).length === 0;
  };
  /** It knows you are there. `after` seconds from now it will act on it. */
  const wake = (z, after = 0) => {
    if (z.state !== 'wait') return;
    z.state = 'notice';
    z.timer = after + rand(0.35, 0.6); // (how long it looks before it moves)
    z.seenAt.copy(P(z).pos);
  };
  /** A shot was fired: every one of them hears it. */
  out.heard = () => {
    for (const z of all) wake(z, rand(0.15, 0.6));
  };
  // ---- where on its body a round went in, and the mark it leaves ----
  // The body is taken for rods with rounded ends along its bones and a ball for its head (LIMBS), as they are at this
  // moment. Whichever of them the round meets first is the part it went into, the spot on that rod's skin is where,
  // and the head is only the head: a round past its ear is not one in it.
  const pa = new THREE.Vector3(), pb = new THREE.Vector3(), oa = new THREE.Vector3(), ba = new THREE.Vector3(), ro = new THREE.Vector3(), oc = new THREE.Vector3();
  const skin = (z, origin, dir) => {
    const s = rods(z, origin, dir);
    if (s) onSkin(z, s, origin, dir);
    return s;
  };
  const rods = (z, origin, dir) => {
    if (!z.limbs?.length) return null;
    ro.copy(origin).addScaledVector(dir, -BACK);
    let best = null;
    for (const l of z.limbs) {
      l.a.getWorldPosition(pa);
      if (l.b) l.b.getWorldPosition(pb);
      else {
        l.a.parent.getWorldPosition(pb);
        pb.subVectors(pa, pb).normalize().multiplyScalar(l.r * 0.8).add(pa);
        pa.copy(pb);
      }
      ba.subVectors(pb, pa);
      oa.subVectors(ro, pa);
      const baba = ba.dot(ba), bard = ba.dot(dir), baoa = ba.dot(oa), rdoa = dir.dot(oa), oaoa = oa.dot(oa);
      let t = -1;
      if (baba < 1e-8) {
        const h = rdoa * rdoa - (oaoa - l.r * l.r);
        if (h > 0) t = -rdoa - Math.sqrt(h);
      } else {
        const a = baba - bard * bard, b = baba * rdoa - baoa * bard, c = baba * oaoa - baoa * baoa - l.r * l.r * baba;
        const h = b * b - a * c;
        if (h >= 0 && a > 1e-9) {
          t = (-b - Math.sqrt(h)) / a;
          const y = baoa + t * bard;
          if (!(y > 0 && y < baba)) {
            // (past the end of the rod: its rounded end, if the round meets that)
            oc.copy(oa);
            if (y > 0) oc.sub(ba);
            const bb = dir.dot(oc), hh = bb * bb - (oc.dot(oc) - l.r * l.r);
            t = hh > 0 ? -bb - Math.sqrt(hh) : -1;
          }
        }
      }
      if (t < 0) continue;
      if (!best || t < best.t) best = { t, l, pa: pa.clone(), ba: ba.clone() };
    }
    if (!best) return null;
    const point = ro.clone().addScaledVector(dir, best.t);
    const baba = best.ba.dot(best.ba);
    const k = baba > 1e-8 ? THREE.MathUtils.clamp(point.clone().sub(best.pa).dot(best.ba) / baba, 0, 1) : 0;
    const normal = point.clone().sub(best.pa.clone().addScaledVector(best.ba, k)).normalize();
    return { point, normal, bone: best.l.a, name: best.l.name, limb: best.l, distance: Math.max(0, best.t - BACK) };
  };
  // The rods are fuller than the body, and the body is not round: a wound put on a rod's skin stood off the real one by
  // a few centimetres on the pale ones and by up to sixteen on the heavy one, or sank into it, and a head struck from
  // above wore its wound in the air over it. So once the rods have said which part it was, the wound is put on that
  // part's own skin as it is at this moment: of the points of its skin within a little of the round's line, the first
  // the round comes to; and if the line passes them all by (a round that only skimmed the rod), the one nearest it.
  const sv = new THREE.Vector3(), sd = new THREE.Vector3(), rigid = [], mm = new THREE.Matrix4();
  const onSkin = (z, h, origin, dir) => {
    const parts = h.limb?.skin;
    if (!parts?.length) return;
    ro.copy(origin).addScaledVector(dir, -BACK);
    const WITHIN = 0.025 * (z.tall / 1.8);
    let first = null, firstT = Infinity, near = null, nearD = Infinity;
    // (a quick look first: each point carried by its strongest bone alone, one turn of a matrix, and only those that
    // come within a hand's breadth of the line are worked out exactly, with every bone that moves them)
    const QUICK = 0.1 * (z.tall / 1.8);
    for (const { mesh, idx, bone, at } of parts) {
      mesh.skeleton.update();
      const bones = mesh.skeleton.bones, inv = mesh.skeleton.boneInverses;
      rigid.length = 0;
      for (let k = 0; k < idx.length; k++) {
        const b = bone[k];
        let M = rigid[b];
        if (!M) M = rigid[b] = mm.clone().multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse).multiply(bones[b].matrixWorld).multiply(inv[b]).multiply(mesh.bindMatrix);
        sv.set(at[k * 3], at[k * 3 + 1], at[k * 3 + 2]).applyMatrix4(M);
        sd.subVectors(sv, ro);
        const tq = sd.dot(dir);
        if (tq <= -QUICK || sd.lengthSq() - tq * tq > QUICK * QUICK) continue;
        mesh.getVertexPosition(idx[k], sv).applyMatrix4(mesh.matrixWorld);
        sd.subVectors(sv, ro);
        const t = sd.dot(dir);
        if (t <= 0) continue;
        const off = sd.lengthSq() - t * t;
        if (off < WITHIN * WITHIN) {
          if (t < firstT) { firstT = t; (first ??= new THREE.Vector3()).copy(sv); }
        } else if (!first && off < nearD) { nearD = off; (near ??= new THREE.Vector3()).copy(sv); }
      }
    }
    const at = first ?? near;
    if (!at) return;
    h.point.copy(at);
    // (it faces out from the part's middle there, and a little toward where the round came from)
    const l = h.limb;
    l.a.getWorldPosition(pa);
    if (l.b) {
      l.b.getWorldPosition(pb);
      ba.subVectors(pb, pa);
      const k = THREE.MathUtils.clamp(sd.subVectors(at, pa).dot(ba) / Math.max(ba.dot(ba), 1e-8), 0, 1);
      pa.addScaledVector(ba, k);
    } else {
      l.a.parent.getWorldPosition(pb);
      pa.addScaledVector(pb.subVectors(pa, pb).normalize(), l.r * 0.8);
    }
    h.normal.subVectors(at, pa).normalize().addScaledVector(dir, -0.35).normalize();
  };
  // A wound: a wet patch of blood (a piece of a picture of it: blood.js) that stays where the round went in, and goes
  // with that part of the body whatever it does after (it is hung on the bone). It is lit as the skin round it is, by the place and by the torch, and being wet
  // it gives the torch back sharply: out of the torch it is as dark as the rest. (Plain black, which it was at first,
  // could not be told from the dark blotches the skin has of its own.)
  const markGeo = new THREE.PlaneGeometry(1, 1);
  const markMatFor = (z) => new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    side: THREE.DoubleSide,
    uniforms: { ...world.flash, tMark: { value: blood.dense[z.index % blood.dense.length] }, uAmb: { value: z.amb } },
    vertexShader: /* glsl */ `
      out vec2 vUv; out vec3 vW; out vec3 vN;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      ${MOVING}
      uniform sampler2D tMark;
      uniform vec3 uAmb[6];
      in vec2 vUv; in vec3 vW; in vec3 vN;
      layout(location = 0) out vec4 outC;
      void main() {
        vec4 t = texture(tMark, vUv);
        float a = t.a;
        if (a < 0.03) discard;
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 s = n * n;
        vec3 room = s.x * (n.x > 0.0 ? uAmb[0] : uAmb[1]) + s.y * (n.y > 0.0 ? uAmb[2] : uAmb[3]) + s.z * (n.z > 0.0 ? uAmb[4] : uAmb[5]);
        float near = min(1.0, pow(distance(vW, uTorchPos) / 2.4, 1.5));
        vec3 light = room + movingLight(vW, n) * near;
        vec3 V = normalize(cameraPosition - vW);
        vec3 wet = uTorchCol * gTorch * near * max(dot(n, gTorchL), 0.0) * 0.3 * pow(max(dot(n, normalize(gTorchL + V)), 0.0), 50.0);
        outC = vec4(t.rgb * 0.6 * light + wet, a);
      }`,
  });
  const FACING = new THREE.Vector3(0, 0, 1);
  const mark = (h) => {
    if (!h.bone || !h.normal) return;
    const z = h.z;
    let m = z.marks.length >= 14 ? z.marks.shift() : null;
    if (m) m.removeFromParent();
    else {
      m = new THREE.Mesh(markGeo, (z.markMat ??= markMatFor(z)));
      m.layers.set(1); // (it throws no shadow)
      m.frustumCulled = false;
      m.renderOrder = 3;
    }
    world.scene.add(m);
    m.position.copy(h.point).addScaledVector(h.normal, 0.006);
    m.quaternion.setFromUnitVectors(FACING, h.normal);
    m.rotateZ(rand(0, 6.283));
    m.scale.setScalar(h.head ? rand(0.14, 0.19) : rand(0.09, 0.14));
    m.updateMatrixWorld(true);
    h.bone.attach(m);
    z.marks.push(m);
  };
  // (a plain function, since a creature is put back to its beginning before this line is reached)
  function unmark(z) {
    for (const m of z.marks) m.removeFromParent();
    z.marks.length = 0;
  }
  /**
   * Where a round from `origin` along `dir` meets a figure before `far`: { z, distance, point, head } or null.
   * A figure on its feet is taken for an upright post the width of its chest, standing where its hips are; one on the
   * floor for three low posts, at its hips, its back and its head. With one of them on you the muzzle is at its skin
   * or past it, so the round is followed from an arm's length behind the muzzle (`BACK`), and whatever it meets in
   * that length it meets at once; and a figure that near is taken a little wider than it is, since it fills the picture
   * and there is no telling its middle.
   */
  const BACK = 0.75;
  out.strike = (origin, dir, far) => {
    let best = null;
    const a = dir.x * dir.x + dir.z * dir.z;
    if (a < 1e-6) return null;
    for (const z of all) {
      if (z.state === 'dead' || z.state === 'gone') continue;
      const lying = !!z.style?.low && z.state !== 'wait';
      const foot = z.group.position.y;
      for (const bone of lying ? [z.hips, z.spine, z.head].filter(Boolean) : [z.hips]) {
        bone.getWorldPosition(p);
        const near = Math.hypot(origin.x - p.x, origin.z - p.z) < 1.7;
        const R = (lying ? 0.26 : z.cast.wide ?? 0.2) + (near ? 0.14 : 0);
        const ox = origin.x - dir.x * BACK - p.x;
        const oz = origin.z - dir.z * BACK - p.z;
        const b = 2 * (ox * dir.x + oz * dir.z);
        const within = ox * ox + oz * oz - R * R;
        const disc = b * b - 4 * a * within;
        if (disc < 0) continue;
        const root = Math.sqrt(disc);
        let t = within <= 0 ? 0 : (-b - root) / (2 * a);
        const leaves = Math.min((-b + root) / (2 * a), far + BACK);
        if (leaves < 0 || t > far + BACK) continue;
        if (t < 0) t = 0;
        const top = lying ? p.y + 0.32 : Math.max(p.y + 0.41 * z.tall, foot + 0.6); // (the crown follows the hips: a stooping figure is shorter)
        // (a round coming steeply down, at one by your feet, is over the post where it meets it and inside it lower
        // down: it is followed through the post, not judged where it goes in)
        const y0 = origin.y + dir.y * (t - BACK), y1 = origin.y + dir.y * (leaves - BACK);
        if (Math.min(y0, y1) > top || Math.max(y0, y1) < foot - 0.05) continue;
        if (y0 > top && y0 - y1 > 1e-6) t += ((y0 - top) / (y0 - y1)) * (leaves - t);
        const y = origin.y + dir.y * (t - BACK);
        const distance = Math.max(0, t - BACK);
        if (!best || distance < best.distance) best = { z, distance, point: origin.clone().addScaledVector(dir, distance), dir: dir.clone(), head: lying ? bone === z.head : y > top - 0.27 };
      }
    }
    // Its own parts, for every one of them (see `skin`): a leg or an arm out to the side of the post is as much the
    // creature as its middle is, and a round into one counts. Where a round meets both a part and a post, the part
    // says which part and where; a round that meets a post but no part went between them or by them and still
    // counts, as one in the body and never one in the head.
    if (best && best.z.limbs?.length) best.head = false;
    for (const z of all) {
      if (z.state === 'dead' || z.state === 'gone') continue;
      const s = skin(z, origin, dir);
      if (!s || s.distance > far) continue;
      if (!best || s.distance < best.distance + 0.5 || best.z === z) {
        if (best && best.z !== z && s.distance > best.distance) continue;
        best = { z, distance: best && best.z === z ? Math.min(best.distance, s.distance) : s.distance, point: s.point, normal: s.normal, bone: s.bone, part: s.name, dir: dir.clone(), head: s.name === 'head' };
      }
    }
    return best;
  };
  /** Does it go on the floor (a crawl, not a run)? */
  const down = (z) => !!z.style?.low;
  // How a noise one of them makes reaches you. In plain sight, straight from where it is. With the building between,
  // two ways at once, as in a building: round by the open way (the way it would come to you, taken from your end),
  // from the direction of the first corner or doorway of that way and as far off as the whole way is long, its top
  // gone, more of it for every corner turned; and, if it is near, through the wall itself from where it really is,
  // only its dull lowest part. So one in the next room is a thump through the wall and a cry from the doorway, and
  // the doorway is where it will come from. (Worked out afresh four times a second for each of them.)
  const earAt = new THREE.Vector3();
  const hear = (z) => {
    if (z.hearAt !== undefined && out.clock - z.hearAt < 0.25 && out.clock >= z.hearAt) return z.heard;
    z.hearAt = out.clock;
    const pos = z.group.position;
    earAt.set(rig.pos.x, rig.pos.y + 1.25, rig.pos.z);
    const low = down(z) || z.state === 'dead';
    if (Math.abs(rig.pos.y - pos.y) < 0.7 && clear(from.set(pos.x, pos.y + (low ? 0.35 : 1.25), pos.z), earAt)) return (z.heard = null);
    const straight = Math.hypot(pos.x - rig.pos.x, pos.z - rig.pos.z);
    const way = nav.route(rig.pos.x, rig.pos.z, pos.x, pos.z);
    if (!way.length) return (z.heard = { x: pos.x, z: pos.z, dull: 600, gain: 0.5, wall: false, by: straight, corners: 0 });
    // (how long that way is, and how far it turns in all: a way has more spots on it than it has real corners, so it
    // is the turning that is counted, a quarter turn for a doorway)
    let by = 0, px = rig.pos.x, pz = rig.pos.z, turned = 0, last = null;
    for (const [x, zz] of way) {
      const part = Math.hypot(x - px, zz - pz);
      if (part > 0.15) {
        const a = Math.atan2(x - px, zz - pz);
        if (last !== null) turned += Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last)));
        last = a;
      }
      by += part;
      px = x;
      pz = zz;
    }
    const dx = way[0][0] - rig.pos.x, dz = way[0][1] - rig.pos.z, dl = Math.hypot(dx, dz) || 1;
    const corners = Math.max(1, Math.round(turned / (Math.PI / 2)));
    const dull = Math.round(THREE.MathUtils.clamp(2600 - 900 * (turned / (Math.PI / 2)), 1000, 2400));
    return (z.heard = { x: rig.pos.x + (dx / dl) * by, z: rig.pos.z + (dz / dl) * by, dull, gain: 0.9, wall: straight < 7, by, corners });
  };
  const say = (z, group, y, gain, opts = {}) => {
    if (!audio) return;
    if (z.who === 'heavy') {
      const own = { cry: 'hcry', hurt: z.state === 'dead' ? 'hdie' : 'hhurt' }[group];
      if (own && audio.has?.(own) && Q.get('heavyvoice') !== 'low') [group, gain, opts] = [own, gain * 1.15, { ...opts, rate: rand(0.94, 1.02), ref: (opts.ref ?? 3) + 1 }];
      else if (group === 'feet') {
        // His tread: a weight coming down (its own recordings: tools/tread-sounds.py), heard further off than
        // anyone else's feet. And the floor takes it: within eleven metres it comes up through your boots, a low
        // knock in the microphone and a shudder of the camera, slight at a distance and plain when he is on you
        // (by how far off he is in a straight line: a wall does not stop a floor).
        if (audio.has?.('tread') && Q.get('tread') !== '0') [group, gain, opts] = ['tread', TREAD, { ...opts, rate: rand(0.9, 1.04), ref: 3.2 }];
        else [gain, opts] = [Math.min(1.6, gain * 1.7), { ...opts, rate: (opts.rate ?? 1) * 0.7 }];
        const near = THREE.MathUtils.clamp(1 - (Math.hypot(z.group.position.x - rig.pos.x, z.group.position.z - rig.pos.z) - 1.5) / 9.5, 0, 1);
        const felt = near * near * (Math.abs(z.group.position.y - rig.pos.y) < 1.5 ? 1 : 0.4);
        out.felt = felt;
        if (Q.get('tread') !== '0') audio.thud?.(felt);
        rig.shake?.(felt * QUAKE);
      }
      else opts = { ...opts, rate: (opts.rate ?? 1) * 0.66 };
    }
    const pos = z.group.position;
    const h = hear(z);
    if (!h) return void audio.at(group, pos.x, y, pos.z, gain, opts);
    const same = audio.at(group, h.x, 1.2, h.z, gain * h.gain, { ...opts, dull: h.dull, echo: 0.8 });
    if (h.wall && same) audio.at(group, pos.x, y, pos.z, gain * 0.45, { ...opts, dull: 380, echo: 0.3, same });
  };
  out.hear = hear;
  /** A round has gone into it. */
  out.hit = (h) => {
    const z = h.z;
    const at = z.group.position;
    mark(h);
    z.hp -= (h.head ? 3 : 1) + ((h.heavier ?? out.heavier) ? 1 : 0); // (heavier rounds: one more of what it can take, wherever they go in)
    if (z.hp <= 0) {
      if (dolls) {
        // it goes limp as it is, with the speed it had and a shove from the round where it went in
        const yaw = z.group.rotation.y;
        const doll = dolls.make(z, {
          speed: new THREE.Vector3(Math.sin(yaw) * z.speed, 0, Math.cos(yaw) * z.speed),
          shove: h.dir ? { point: h.point, dir: h.dir, hard: h.head ? 13 : 20 } : null,
          slot: z.index,
        });
        if (doll) {
          Object.assign(z, { doll, state: 'dead', deadAt: out.clock, drift: 0, speed: 0, carry: null });
          say(z, 'hurt', down(z) ? 0.3 : 1.4, 1.0, { rate: z.tone * 0.92, ref: 3 });
          out.onDeath?.(z);
          return;
        }
      }
      const fast = z.speed > 2;
      // (one running on its hands and feet is already down: it drops where it is and what it was going at carries it on
      // along the floor. Only reared up on you does it fall as a standing body does. the designer, 2026-11-20: "they stand up
      // and die".)
      const dropped = down(z) || (z.style?.fours && z.now === 'dash');
      const list = (dropped ? FALLS.floor : fast ? FALLS.fast : h.head ? FALLS.head : FALLS.slow).filter((n) => z.acts[n]);
      const clip = list.length ? pick(list) : Math.random() < 0.5 ? 'death' : 'dying';
      z.state = 'dead';
      z.deadAt = out.clock;
      // (a fall recorded on a runner has its own way of going on over the floor; any other is carried on by what it was running at)
      const own = clip.startsWith('on:') && z.lifted[clip.slice(3)].far > 0.6;
      z.drift = own ? 0 : z.speed;
      z.play(clip, dropped && !down(z) ? 0.22 : 0.12, true, 1.15);
      say(z, 'hurt', down(z) ? 0.3 : 1.4, 1.0, { rate: z.tone * 0.92, ref: 3 });
      out.onDeath?.(z);
      return;
    }
    // it staggers, and loses some of its pace; then comes on again
    z.seenAt.copy(P(z).pos);
    for (const o of all) if (o !== z) wake(o, (o.cast.after ?? 0) + rand(0.2, 0.7));
    if (z.style?.tank && !h.head) {
      // (the heavy one: a round in the body is felt and no more. It grunts, loses a little of its pace, and comes on)
      if (Math.random() < 0.5) say(z, 'hurt', 1.4, 0.7, { rate: z.tone, ref: 3 });
      z.speed *= 0.85;
      return;
    }
    say(z, 'hurt', down(z) ? 0.3 : 1.4, 0.9, { rate: z.tone, ref: 3 });
    const coming = ['chase', 'creep', 'stagger', 'attack'].includes(z.state);
    if (coming && down(z) && z.acts[STRUCK.floor[0]]) {
      // (on the floor: knocked flat, and a moment before it drags itself on)
      z.state = 'stagger';
      z.timer = 0.75;
      z.speed *= 0.2;
      z.play(pick(STRUCK.floor), 0.08, true, 1.4);
      return;
    }
    if (z.state === 'chase') {
      // (running, its legs keep going under it: the blow folds it forward and costs it over half its speed)
      z.speed *= 0.45;
      z.kick = 0.6;
      return;
    }
    z.state = 'hit';
    z.timer = 0.7;
    z.play('hit', 0.1, true, 1.6);
  };

  // ---- the wave game: figures put in out of your sight, already coming ----
  let spots = null; // (places on open floor with room round them, a step apart)
  /** The place's map has changed (a door has opened, or all have shut): where they can be put in is looked for again. */
  out.respot = () => {
    spots = null;
  };
  const spotsOf = () => {
    const { W, H, x0, z0 } = nav.info;
    const list = [];
    for (let j = 2; j < H; j += 4) {
      for (let i = 2; i < W; i += 4) {
        const x = x0 + (i + 0.5) * nav.cell, zz = z0 + (j + 0.5) * nav.cell;
        if (nav.isOpen(x, zz) && nav.room(x, zz) >= 0.42) list.push([x, zz]);
      }
    }
    return list;
  };
  const eyeAt = new THREE.Vector3();
  /**
   * Puts one of the pool in, coming the way named (one of GAITS.pale's names; any of the usual ones if none is): at a
   * place you cannot see from where you stand, far enough off by the way it has to come that you get its run (a
   * crawl, nearer). `ahead`: only on the side you are facing. Returns it, or null if there is none to spare or nowhere
   * to put it at this moment.
   */
  /** A body's weights are taken away before it is stood up again (the recordings then put its bones back). */
  const limpNoMore = (z) => {
    if (z.doll) dolls.free(z.doll);
    z.doll = null;
    unmark(z);
  };
  /** Puts one in where it is told to (the last of what spawn does): which way of coming, where, facing which way, after whom. */
  const put = (z, g, x, zz, yaw, prey) => {
    limpNoMore(z);
    z.mixer.stopAllAction();
    if (g !== z.style) z.gait(g);
    z.mixer.stopAllAction();
    z.now = null;
    z.group.visible = z.blob.visible = true;
    z.group.position.set(x, 0, zz);
    z.group.rotation.y = yaw;
    Object.assign(z, FRESH(), { state: g.first && z.acts[g.first] ? 'creep' : 'chase', voice: rand(0, 0.5) });
    z.prey = prey ?? null;
    z.hp = z.cast.hp ?? z.hp; // (the heavy one takes far more)
    z.model.rotation.set(0, 0, 0);
    z.model.position.y = 0;
    z.route = null;
    z.held = 0;
    z.freeing = null;
    z.replan = 0;
    z.startFrom = null;
    z.seenAt.copy(P(z).pos);
    z.mixer.update(0);
    relight(z, true);
    return z;
  };
  out.spawn = (name, { ahead = false, prey = null } = {}) => {
    // (with others in the building, `out.eyes` is everyone: it is put in where none of them can see, after `prey`)
    const target = prey ?? rig, eyes = out.eyes ?? [rig];
    const unseen = (x, y, zz) => eyes.every((e) => !clear(from.set(x, y, zz), eyeAt.set(e.pos.x, e.pos.y + 1.25, e.pos.z)));
    // (whose way of coming it is says which of them is put in)
    const who = Object.keys(GAITS).find((w) => GAITS[w].some((k) => k.name === name)) ?? 'pale';
    const g = GAITS[who].find((k) => k.name === name) ?? either(who);
    let z = all.find((o) => o.state === 'gone' && o.who === who);
    if (!z) {
      // (none spare: the one longest dead is taken up, one you cannot see if there is one)
      const dead = all.filter((o) => o.who === who && o.state === 'dead' && out.clock - o.deadAt > 4).sort((a, b) => a.deadAt - b.deadAt);
      z = dead.find((o) => unseen(o.group.position.x, 0.4, o.group.position.z)) ?? dead[0];
    }
    if (!z) return null;
    spots ??= spotsOf();
    let hidden = spots.filter(([x, zz]) => eyes.every((e) => Math.hypot(x - e.pos.x, zz - e.pos.z) > 4) && unseen(x, 1.25, zz));
    if (ahead) {
      // (`ahead`: only from somewhere on the side you are facing, if there is anywhere there)
      const fx = -Math.sin(target.yaw), fz = -Math.cos(target.yaw);
      const front = hidden.filter(([x, zz]) => (x - target.pos.x) * fx + (zz - target.pos.z) * fz > -0.17 * Math.hypot(x - target.pos.x, zz - target.pos.z));
      if (front.length) hidden = front;
    }
    const [least, most] = g.low ? [5, 9] : g.slow ? [6, 14] : [9, 22];      // (how far off by the way it has to come: the slow ones nearer)
    let best = null;
    for (let n = 0; n < 12 && hidden.length; n++) {
      const s = hidden[Math.floor(Math.random() * hidden.length)];
      if (all.some((o) => o !== z && o.state !== 'gone' && o.state !== 'dead' && Math.hypot(o.group.position.x - s[0], o.group.position.z - s[1]) < 0.9)) continue;
      const way = nav.route(s[0], s[1], target.pos.x, target.pos.z);
      if (!way.length) continue;
      let len = 0, px = s[0], pz = s[1];
      for (const [wx, wz] of way) {
        len += Math.hypot(wx - px, wz - pz);
        px = wx;
        pz = wz;
      }
      const score = (len < least ? len - least : len > most ? most - len : 0) + Math.random() * 0.01;
      if (!best || score > best.score) best = { s, way, score };
    }
    if (!best) return null;
    put(z, g, best.s[0], best.s[1], Math.atan2(best.way[0][0] - best.s[0], best.way[0][1] - best.s[1]), prey);
    out.onSpawn?.(z);
    return z;
  };
  /** (With others, on a page that is told where one was put in.) The one of that number, coming that way, there, after `prey`. */
  out.place = (index, name, x, zz, yaw, prey = null) => {
    const z = all[index];
    if (!z) return null;
    return put(z, GAITS[z.who]?.find((k) => k.name === name) ?? either(z.who), x, zz, yaw, prey);
  };
  /**
   * (With others, on a page that is not the one putting them in.) Where the page that is says one of them is: it is
   * eased toward that while it comes on, and put there only if it has got far out. Each page moves its own copies;
   * this keeps them from drifting apart.
   */
  out.adopt = (z, x, zz, yaw, dt) => {
    if (z.state !== 'chase' && z.state !== 'creep' && z.state !== 'lost') return;
    const pos = z.group.position, ex = x - pos.x, ez = zz - pos.z, off = Math.hypot(ex, ez);
    if (off > 3) {
      pos.x = x;
      pos.z = zz;
      z.group.rotation.y = yaw;
      z.route = null;
    } else if (off > 0.45) {
      const k = Math.min(1, dt * 1.6) * (off - 0.45) / off;
      nav.step(pos, ex * k, ez * k);
    }
  };
  /**
   * One of them stood somewhere and left standing (the title's figure): where, and which way it faces (radians).
   * `out.still` keeps it from noticing anything. Returns it, or null if none is spare.
   */
  out.stand = (x, zz, face, who = 'pale') => {
    const z = all.find((o) => o.state === 'gone' && o.who === who);
    if (!z) return null;
    const c = z.cast;
    limpNoMore(z);
    z.mixer.stopAllAction();
    z.now = null;
    z.group.visible = z.blob.visible = true;
    z.group.position.set(x, 0, zz);
    z.group.rotation.y = face;
    Object.assign(z, FRESH(), { state: 'wait' });
    z.model.rotation.set(0, 0, 0);
    z.model.position.y = 0;
    z.route = null;
    z.held = 0;
    z.freeing = null;
    z.replan = 0;
    z.startFrom = null;
    const waits = z.acts[c.waits] ? c.waits : 'idle';
    if (z.acts[waits]) z.play(waits, 0, false, c.still ?? 0.3, rand(0, 2));
    z.mixer.update(0);
    relight(z, true);
    return z;
  };
  /** ... and taken away again. */
  out.away = (z) => {
    if (!z || z.state === 'gone') return;
    z.mixer.stopAllAction();
    z.now = null;
    Object.assign(z, FRESH(), { state: 'gone' });
    z.group.visible = z.blob.visible = false;
    z.group.position.set(0, -50, 0);
  };
  /** How many of them are up and after you. */
  out.alive = () => all.filter((z) => z.state !== 'gone' && z.state !== 'dead').length;
  /** What the recordings that travel carry a figure by (for checking). */
  out.lifted = () => Object.fromEntries(Object.entries(all[0]?.lifted ?? {}).map(([k, L]) => [k, { far: +L.far.toFixed(2), seconds: +L.seconds.toFixed(2), ends: L.step[L.step.length - 1].map((v) => +v.toFixed(2)) }]));

  const torch = world.flash;
  const face = (z, dt, rate, drift = 0) => {
    const want = Math.atan2(d.x, d.z) + drift;
    let turn = want - z.group.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    z.group.rotation.y += THREE.MathUtils.clamp(turn, -rate * dt, rate * dt);
    return Math.abs(turn);
  };
  const up = new THREE.Vector3(0, 1, 0);
  /** A curve read at a time: `at` are the times of its values. */
  const read = (at, values, t) => {
    let i = 1;
    while (i < at.length - 1 && at[i] < t) i++;
    const k = THREE.MathUtils.clamp((t - at[i - 1]) / Math.max(1e-5, at[i] - at[i - 1]), 0, 1);
    return [values[i - 1], values[i], k];
  };
  const DRIVE_AT = 0.36; // seconds into the about-turn at which it begins to push off (about two thirds of the way round)
  const BLEND = 0.34; // seconds over which the run comes in under the turn
  /** From a stand, facing well away from you: the recorded about-turn. False if this is not a case for it. */
  const comeAbout = (z, off) => {
    const T = z.turn;
    if (!T || Math.abs(off) < 1.9) return false;
    // (the recording goes round one way: so does the figure)
    let need = off;
    if (Math.sign(need) !== Math.sign(T.total)) need += Math.sign(T.total) * 2 * Math.PI;
    if (Math.abs(need) > Math.abs(T.total) * 1.25) return false;
    const standing = z.acts[z.now];
    T.upper.reset().setEffectiveWeight(1).fadeIn(0.12).play();
    T.upper.time = standing?.time ?? 0;
    T.upper.timeScale = 0.03;
    T.legs.reset().setEffectiveWeight(1).fadeIn(0.12).play();
    T.legs.timeScale = 1.1;
    standing?.fadeOut(0.12);
    z.under = [T.legs, T.upper];
    z.now = 'turn';
    z.state = 'turn';
    z.turnBy = need / T.total;
    z.turnFrom = z.group.rotation.y;
    z.turned = 0;
    z.stepped = [0, 0];
    z.driving = false;
    return true;
  };
  const side = new THREE.Vector3();
  const LEAN = Number(new URLSearchParams(location.search).get('lean') ?? 0.3); // radians more that its trunk is pitched forward at a run than the recording has it
  const DUCK = Number(new URLSearchParams(location.search).get('duckby') ?? 0.85); // radians its back and neck bend by, in all, under a door's head
  const HEAD_UP = Number(new URLSearchParams(location.search).get('headup') ?? 0.7); // how much of that stoop its head is tipped back out of
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const qc = new THREE.Quaternion();
  /** Turn a bone by `angle` about an axis of the place (not of the bone), on top of whatever its clip has it doing. */
  const twist = (bone, axis, angle) => {
    bone.parent.getWorldQuaternion(qa);
    qb.setFromAxisAngle(axis, angle);
    bone.quaternion.premultiply(qc.copy(qa).invert().multiply(qb).multiply(qa));
  };
  const wrong = (z, dt, toward) => {
    if (!z.head || z.state === 'dead') return;
    const t = out.clock + z.seed;
    const running = z.state === 'chase' || z.driving;
    const turning = z.state === 'turn';
    z.lead += ((turning || running ? 1 : 0) - z.lead) * Math.min(1, dt * 6);
    // its head comes round to you and stays on you
    const aim = ['notice', 'turn', 'creep', 'chase', 'attack', 'hit'].includes(z.state) ? 1 : 0;
    z.look += (aim - z.look) * Math.min(1, dt * (aim ? 7 : 3)); // (a head takes a third of a second to come round)
    // How far round from the way its body faces you are. Told as one unbroken angle: with you behind it, "half a turn
    // to the left" and "half a turn to the right" are the same place, and a head or a chest that goes by the nearer of
    // the two snaps from one shoulder to the other as the body comes round. So it keeps to the side it is on; and
    // when it first looks, with you well behind it, it looks over the shoulder it is going to turn by.
    let a = toward - z.group.rotation.y;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    if (z.state === 'wait') z.aim = null;
    else if (z.aim === null || z.aim === undefined) {
      if (z.turn && Math.abs(a) > 1.9 && Math.sign(a) !== Math.sign(z.turn.total)) a += Math.sign(z.turn.total) * 2 * Math.PI;
      z.aim = a;
    } else {
      while (a - z.aim > Math.PI) a -= 2 * Math.PI;
      while (a - z.aim < -Math.PI) a += 2 * Math.PI;
      z.aim = Math.abs(a) > 4.2 ? Math.atan2(Math.sin(a), Math.cos(a)) : a;
    }
    const round = z.aim ?? 0;
    if (z.look > 0.01) {
      const by = THREE.MathUtils.clamp(round, -1.75, 1.75) * z.look;
      if (z.neck) twist(z.neck, up, by * 0.45);
      twist(z.head, up, by * 0.55);
    }
    if (z.spine && z.lead > 0.01) twist(z.spine, up, THREE.MathUtils.clamp(round, -1.1, 1.1) * 0.42 * z.lead); // (its shoulders ahead of its hips)
    // It runs bent forward, and the harder it is gaining speed the further (z.pitch: see update); stopping, it is thrown
    // back a little. All of that is its trunk, from the hips up, shared out along its back so that no one joint folds.
    // Its legs are left exactly as the recording has them: a figure tipped whole about its feet runs down a slope
    // that is not there, its forward foot under the floor and the one that should be pushing off in the air.
    const tip = z.pitch * (z.style?.tip ?? 1);
    const more = running ? Math.max((z.style?.lean ?? LEAN) * Math.min(1, z.speed / 3), tip) : tip;
    const duck = (z.duck ?? 0) * DUCK; // (stooping under a door's head: its back and its neck, and its head is not held up out of it)
    if (Math.abs(more) > 0.004 || z.kick > 0.004 || duck > 0.004) {
      side.set(Math.cos(z.group.rotation.y), 0, -Math.sin(z.group.rotation.y));
      if (z.thighs.length === 2 && z.hips !== z.model) {
        twist(z.hips, side, more * 0.3);
        for (const leg of z.thighs) twist(leg, side, -more * 0.3);
      }
      if (z.waist) twist(z.waist, side, more * 0.3 + duck * 0.3);
      if (z.spine) twist(z.spine, side, more * 0.4 + z.kick + duck * 0.4);
      // (and it keeps its face up at you all the same)
      if (z.neck) twist(z.neck, side, -more * HEAD_UP * 0.45 + duck * 0.3);
      twist(z.head, side, -more * HEAD_UP * 0.55 + duck * 0.15);
    }
    // and is never quite still on its neck: a shiver, and standing, now and then a jerk to one side and back
    const amp = running ? 0.035 : z.state === 'wait' ? 0.012 : 0.04;
    z.head.rotateX(amp * Math.sin(t * 23.0) * Math.sin(t * 7.3));
    z.head.rotateZ(amp * 1.2 * Math.sin(t * 19.0 + 1.3) * Math.sin(t * 5.1 + 0.4));
    if (z.snap > 0) {
      z.snap -= dt;
      z.head.rotateOnAxis(z.snapAxis, z.snapBy * Math.sin(Math.min(1, Math.max(0, z.snap) / 0.11) * Math.PI));
    } else if (!running && Math.random() < dt * (z.state === 'wait' ? 0.12 : 0.5)) {
      z.snap = 0.11;
      z.snapAxis.set(rand(-0.3, 0.3), rand(-0.2, 0.2), Math.random() < 0.5 ? 1 : -1).normalize();
      z.snapBy = rand(0.3, 0.6);
    }
  };
  /**
   * How it strides at the speed it has: how long its strides are (0 to 1 of the recording's) and how fast the
   * recording is going by at this moment. Gathering speed, a runner's legs reach as far as they do flat out; what is
   * different is that each foot is on the floor for longer, pushing, and comes through the air to the next step no
   * slower. So while a foot is down the recording goes by just as fast as the floor is going by under the figure (the
   * foot stays where it was put), and between footfalls it goes by quickly. Only below a jog are the strides
   * themselves cut short.
   */
  const stride = (z) => {
    const hold = Math.max(0.42, z.speed / z.native);
    const swing = z.pace + (1.3 - z.pace) * (1 - Math.min(1, z.speed / z.runSpeed));
    const down = z.now === 'dash' ? z.planted(z.acts.dash.time / z.legsFor) : 1;
    return [THREE.MathUtils.clamp(z.speed / (z.native * hold), 0, 1), swing + (hold - swing) * down];
  };
  const ACCEL = Number(new URLSearchParams(location.search).get('accel') ?? 10); // how hard it can push off, at most (m/s2)
  const GATHER = Number(new URLSearchParams(location.search).get('gather') ?? 0.45); // seconds: the nearer the speed it wants, the less it gains (what is left to gain, over this long)
  const GRIP = 15; // how hard it can turn at a run before its feet would go from under it (m/s2)
  /**
   * Toward where `d` points, wanting `want` m/s. Its turning is a spring with only so much force behind it, and the
   * faster it is going the wider it has to turn; it cannot push off until it is more or less facing the way it means
   * to go. Returns how far off that way it still is (radians).
   */
  const drive = (z, dt, want, brake = 9) => {
    let off = Math.atan2(d.x, d.z) - z.group.rotation.y;
    off = Math.atan2(Math.sin(off), Math.cos(off));
    // What goes on the floor comes round as a crawl does: no faster than its crawling carries it round (a quarter turn
    // takes it a couple of seconds and half a metre of floor), eased in and out, and never on the spot. On its feet it
    // can turn far faster, the more so the slower it is going.
    const low = !!z.style?.low;
    const most = low ? Math.max(0.5, (1.3 * z.speed) / Math.max(0.1, z.runSpeed)) : Math.min(7.5, GRIP / Math.max(z.speed, 1.2));
    const spin = THREE.MathUtils.clamp(off * (low ? 2.5 : 7), -most, most);
    const quick = low ? 4 : 30;
    z.spin += THREE.MathUtils.clamp(spin - z.spin, -quick * dt, quick * dt);
    z.group.rotation.y += z.spin * dt;
    z.off = off;
    // (it does not swivel where it stands and then leave: it steps off at once, the way it is facing, and comes round
    // in a tight arc, driving harder the nearer it is to facing where it means to go)
    // (a crawl keeps more of its pace through a turn: it is the crawling that brings it round)
    shove(z, dt, want * ((low ? 0.3 : 0.2) + (low ? 0.7 : 0.8) * Math.max(0, Math.cos(off)) ** 2), brake);
    return Math.abs(off);
  };
  /** Its speed, pushed toward `goal`. The push does not arrive at a stroke: it builds over a stride (and lets go faster). */
  const shove = (z, dt, goal, brake = 9) => {
    // (a round that has just folded it leaves it little to push off with for a moment)
    const most = ACCEL * (1 - Math.min(0.8, z.kick / 0.4));
    // (nothing that runs gains speed evenly and then stops gaining: it gains most from a standstill, and less with
    // every stride, since each foot has less time on the floor to push with)
    const short = goal - z.speed;
    const want = short > 0 ? Math.min(most, short / GATHER) : Math.max(-brake, short / Math.max(dt, 1e-4));
    z.acc += THREE.MathUtils.clamp(want - z.acc, -260 * dt, 75 * dt);
    z.speed = Math.max(0, z.speed + z.acc * dt);
    z.push = z.acc;
    if (!go(z, dt)) z.speed *= 0.5; // (a wall)
  };
  /**
   * It goes on the way it is facing, as far as there is floor for it (nav.js): never through a wall, a chair, a heap
   * or anything else that stands in the place. Where its way is blocked it slides along what blocks it; false if it
   * could not move at all.
   */
  const go = (z, dt) => {
    const step = z.speed * dt;
    const p = z.group.position;
    const bx = p.x, bz = p.z;
    // (the hips of one on the floor are kept further off things than a standing body's middle: its elbows are wider
    // than its hips, and its hips come round a corner inside the way its head went)
    // (a doorway can be narrower than that asks: one that has got nowhere for two seconds is let squeeze by, as a
    // standing body would, for the next three: see `squeeze` in the chase)
    const moved = nav.step(p, Math.sin(z.group.rotation.y) * step, Math.cos(z.group.rotation.y) * step, z.style?.low && out.clock > (z.squeeze ?? 0) ? 0.23 : z.style?.tank ? 0.4 : undefined);
    if (z.style?.squeeze) {
      // The wide one is brought to the middle of a narrow way: across it where it stands, and half a step on, where the
      // most room is; if that is to one side of it, and little enough, it is eased over. Its body is 0.91 m and a
      // doorway 1.08 m between its posts: coming in at a slant, or a hand's breadth off the middle, its side was in a post.
      const yaw = z.group.rotation.y, rx = Math.cos(yaw), rz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
      let over = 0;
      for (const ahead of [0.45, 0]) {
        let best = 0, most = -1;
        for (let k = -0.3; k <= 0.301; k += 0.1) {
          const r = nav.room(p.x + fx * ahead + rx * k, p.z + fz * ahead + rz * k) - Math.abs(k) * 0.02; // (where there is nothing to choose, where it is)
          if (r > most) { most = r; best = k; }
        }
        if (most < 0.66 && Math.abs(best) > 0.04) over = best;
      }
      if (over) {
        const by = Math.sign(over) * Math.min(Math.abs(over), dt * 0.9);
        nav.step(p, rx * by, rz * by, 0.3);
      }
    }
    // (held up: it is trying to go and getting next to nowhere. See steer.)
    if (step > 1e-4 && Math.hypot(p.x - bx, p.z - bz) < 0.3 * step) z.held = (z.held ?? 0) + dt;
    else z.held = Math.max(0, (z.held ?? 0) - 2 * dt);
    if (!moved) return false;
    z.gone += step;
    return true;
  };
  /**
   * Points `d` along its way to you: at the next corner of the way over open floor (nav.js), looked for afresh five
   * times a second since you move; with no corner left, straight at you (as `d` was). A figure can be carried a
   * little off open floor, cutting a doorway's corner say, and end against something with its way straight through
   * it. Held up like that for a third of a second, it makes for the nearest open floor until it is on it again.
   * Returns true while it is doing that.
   */
  const steer = (z, pos, dt) => {
    // What goes on the floor is long, and cannot take a corner as a body on its feet does (its hips round the corner
    // and its head through the wall). It is steered from the front: its way is the middle of each passage, the whole
    // of it and not only the corners, and it makes for the spot on that way a body's length ahead of it. So its head
    // goes down the middle and its hips come after, as the back of a cart follows its front.
    const low = down(z);
    if ((z.replan -= dt) <= 0 || !z.route) {
      // (one with its arms out in front goes wide of corners, as one on the floor does: its hands would cut each one)
      const to = P(z).pos;
      z.route = low ? nav.route(pos.x, pos.z, to.x, to.z, { margin: 0.7, pull: false }) : z.style?.slow ? nav.route(pos.x, pos.z, to.x, to.z, { margin: 0.6, pull: false }) : nav.route(pos.x, pos.z, to.x, to.z);
      z.replan = 0.2;
    }
    while (z.route.length > (low ? 1 : 0) && Math.hypot(z.route[0][0] - pos.x, z.route[0][1] - pos.z) < (low ? 0.2 : 0.45)) z.route.shift();
    if (!z.freeing && (z.held ?? 0) > 0.33 && !nav.isOpen(pos.x, pos.z)) {
      z.freeing = nav.nearest(pos.x, pos.z);
      z.held = 0;
    }
    if (z.freeing && (nav.isOpen(pos.x, pos.z) || Math.hypot(z.freeing[0] - pos.x, z.freeing[1] - pos.z) < 0.06)) z.freeing = null;
    if (z.freeing) d.set(z.freeing[0] - pos.x, 0, z.freeing[1] - pos.z);
    else if (low && z.route.length) {
      // (the spot on its way that is AHEAD metres on; with less of the way than that left, the end of it)
      let left = AHEAD, px = pos.x, pz = pos.z;
      for (const [x, zz] of z.route) {
        const part = Math.hypot(x - px, zz - pz);
        if (part >= left) {
          px += ((x - px) * left) / part;
          pz += ((zz - pz) * left) / part;
          left = 0;
          break;
        }
        left -= part;
        px = x;
        pz = zz;
      }
      if (Math.hypot(px - pos.x, pz - pos.z) > 0.05) d.set(px - pos.x, 0, pz - pos.z);
    } else if (z.route.length) d.set(z.route[0][0] - pos.x, 0, z.route[0][1] - pos.z);
    return !!z.freeing;
  };

  out.update = (dt) => {
    out.clock += dt;
    dolls?.step(dt);
    if (out.warming && --out.warming === 0) for (const z of all) if (z.state === 'gone') z.group.visible = false;
    // no two stand in the same place: each gives way to the other
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j];
        if (a.state === 'dead' || b.state === 'dead' || a.state === 'wait' || b.state === 'wait' || a.state === 'gone' || b.state === 'gone') continue;
        const dx = b.group.position.x - a.group.position.x;
        const dz = b.group.position.z - a.group.position.z;
        const gap = Math.hypot(dx, dz);
        const apart = a.style?.low || b.style?.low ? 1.0 : 0.62; // (one on the floor is longer and wider than one on its feet)
        if (gap < apart && gap > 1e-4) {
          const k = Math.min(1, dt * (apart > 0.7 ? 2.5 : 6)) * (apart - gap) / gap / 2;
          nav.step(a.group.position, -dx * k, -dz * k);
          nav.step(b.group.position, dx * k, dz * k);
        }
      }
    }
    const torchOn = torch.uTorchCol.value.lengthSq() > 1e-6;
    for (const z of all) {
      if (z.state === 'gone') continue;
      if (!z.doll) z.mixer.update(dt); // (a limp body is no longer a recording)
      if (z.now === 'dash') z.partner.time = (((z.acts.dash.time / z.legsFor + z.inStep) % 1) + 1) % 1 * z.armsFor; // (arms in step with the legs)
      const pos = z.group.position;
      if (z.tucked && z.state !== 'dead') {
        // How far its hands could go before meeting a wall: looked for from its chest, straight on and to either side
        // (its arms sweep the inside of every corner it turns). The nearer a wall is, the further its arms come down.
        const yaw = z.group.rotation.y;
        if (z.style?.squeeze) {
          // (the wide one: by the room there is round it where it stands and half a metre on, so its arms are in before the doorway is)
          const room = Math.min(nav.room(pos.x, pos.z), nav.room(pos.x + Math.sin(yaw) * 0.5, pos.z + Math.cos(yaw) * 0.5));
          const want = Q.get('tuck') === '1' ? 1 : THREE.MathUtils.clamp((0.85 - room) / 0.2, 0, 1);
          z.tuck += (want - z.tuck) * Math.min(1, dt * (want > z.tuck ? 6 : 2));
        } else {
        // (where to look is where its hands go in this walk, as measured when the walk was made: gait(), `sweep`)
        const [lo, hi, out] = z.sweep ?? [-0.5, 0.5, 0.8];
        const far = out + REACH;
        let free = far;
        from.set(pos.x, pos.y + 1.2, pos.z);
        for (let off = lo - 0.25; off < hi + 0.26; off += 0.12) {
          ray.set(from, to.set(Math.sin(yaw + off), 0, Math.cos(yaw + off)));
          ray.far = far;
          const h = ray.intersectObjects(shells, false)[0];
          if (h) free = Math.min(free, h.distance);
        }
        const want = THREE.MathUtils.clamp((far - free) / REACH, 0, 1);
        z.tuck += (want - z.tuck) * Math.min(1, dt * (want > z.tuck ? 10 : 2.5)); // (down quickly, up again in its own time)
        }
      }
      if (z.tall * 0.95 > 2.0 && z.state !== 'dead' && !z.doll) {
        // One taller than a doorway (the tall one stands 2.13 m; a door's head is at 2.04): what is over it where it
        // stands, a step ahead and half a step behind. Under anything lower than itself it stoops (see `duck` in pose).
        const yaw = z.group.rotation.y, stands = z.tall * 0.95;
        let roof = 9;
        const over = (x, zz) => {
          from.set(x, pos.y + 1.5, zz);
          ray.set(from, to.set(0, 1, 0));
          ray.far = 1.0;
          const h = ray.intersectObjects(shells, false)[0];
          if (h) roof = Math.min(roof, 1.5 + h.distance);
        };
        over(pos.x - Math.sin(yaw) * 0.35, pos.z - Math.cos(yaw) * 0.35);
        over(pos.x, pos.z);
        over(pos.x + Math.sin(yaw) * 0.3, pos.z + Math.cos(yaw) * 0.3);
        // (and along the way it is going, as far on as it will be in a third of a second: it turns into a doorway,
        // and what is straight ahead of it then is the wall beside the door)
        let left = 0.5 + z.speed * 0.3, ax = pos.x, az = pos.z;
        for (const [bx, bz] of z.route ?? []) {
          const d = Math.hypot(bx - ax, bz - az);
          for (let t = 0.25; t <= Math.min(d, left) + 1e-6; t += 0.25) over(ax + ((bx - ax) * t) / d, az + ((bz - az) * t) / d);
          if ((left -= d) <= 0) break;
          ax = bx; az = bz;
        }
        const want = Q.get('duck') === '0' ? 0 : THREE.MathUtils.clamp((stands + 0.12 - roof) / 0.1, 0, 1);
        z.duck = (z.duck ?? 0) + (want - (z.duck ?? 0)) * Math.min(1, dt * (want > (z.duck ?? 0) ? 16 : 3));
      }
      if (z.carry) {
        // (a recording that travels: the figure is moved by what was lifted out of it, over open floor)
        const k = z.carry;
        const t = k.a.time;
        const [sx, sz] = travelAt(k.L, t);
        if (t >= k.t && z.state !== 'attack') {
          // (not while it is on you: a lunge's own travel would carry it through you and back)
          const cf = Math.cos(z.group.rotation.y), sf = Math.sin(z.group.rotation.y);
          nav.step(pos, (sx - k.at[0]) * cf + (sz - k.at[1]) * sf, -(sx - k.at[0]) * sf + (sz - k.at[1]) * cf);
        }
        k.t = t;
        k.at = [sx, sz];
      }
      const c = z.cast;
      const who = P(z), me = who === rig; // (whom it is after, and whether that is you: alone it always is)
      const eye = from.set(pos.x, pos.y + 1.25, pos.z).clone();
      p.set(who.pos.x, who.pos.y + 1.25, who.pos.z);
      const level = Math.abs(who.pos.y - pos.y) < 0.7;
      const seen = z.state !== 'dead' && level && clear(eye, p);
      d.set(who.pos.x - pos.x, 0, who.pos.z - pos.z);
      const far = d.length();
      if (seen) z.seenAt.copy(who.pos);

      if (z.state === 'wait' && out.still) {
        // (held where it stands: the title's figure, which nothing wakes)
      } else if (z.state === 'wait') {
        // what tells it: you near, or your light resting on it; or, for one that waits out of sight, your having set off
        if (c.moved !== undefined) {
          z.startFrom ??= who.pos.clone();
          if (z.startFrom.distanceTo(who.pos) > c.moved) wake(z, 0);
        }
        if (seen && far < c.near) wake(z, 0);
        else if (seen && torchOn && far < 16) {
          to.copy(eye).sub(torch.uTorchPos.value).normalize();
          z.lit = to.dot(torch.uTorchDir.value) > 0.975 ? z.lit + dt : Math.max(0, z.lit - dt * 2);
          if (z.lit > 1.4) wake(z, 0);
        }
      } else if (z.state === 'notice') {
        // no cry and no pose. What it was doing stops; its head comes round (see wrong()); then it is coming
        if (z.now && z.acts[z.now]) z.acts[z.now].timeScale = 0.03;
        if ((z.timer -= dt) <= 0) {
          z.route = nav.route(pos.x, pos.z, who.pos.x, who.pos.z);
          z.replan = 0.2;
          if (z.route.length) d.set(z.route[0][0] - pos.x, 0, z.route[0][1] - pos.z); // (the way it will set off, which may not be straight at you)
          let off = Math.atan2(d.x, d.z) - z.group.rotation.y;
          off = Math.atan2(Math.sin(off), Math.cos(off));
          if (z.style?.first && z.acts[z.style.first]) z.state = 'creep';
          else if (z.style?.low || !comeAbout(z, off)) z.state = 'chase'; // (what lies on the floor does not turn about on its feet)
          // (and the rest know)
          for (const o of all) if (o !== z) wake(o, (o.cast.after ?? 0) + rand(0.25, 0.7));
        }
      } else if (z.state === 'turn') {
        // the recorded about-turn: the figure is turned and moved as the recording's hips were
        const T = z.turn;
        const t = T.legs.time;
        // (the recording begins with the turn already under way: from standing, it is eased into over a tenth of a second)
        T.legs.timeScale = 1.1 * (0.25 + 0.75 * THREE.MathUtils.smoothstep(t, 0, 0.1));
        const [a0, a1, ak] = read(T.yawT, T.yaw, t);
        const yaw = (a0 + (a1 - a0) * ak) * z.turnBy;
        z.spin = (yaw - z.turned) / Math.max(dt, 1e-4);
        z.group.rotation.y += yaw - z.turned;
        z.turned = yaw;
        const [s0, s1, sk] = read(T.stepT, T.step, t);
        const sx = s0[0] + (s1[0] - s0[0]) * sk;
        const sz = s0[1] + (s1[1] - s0[1]) * sk;
        const cf = Math.cos(z.turnFrom);
        const sf = Math.sin(z.turnFrom);
        nav.step(pos, (sx - z.stepped[0]) * cf + (sz - z.stepped[1]) * sf, -(sx - z.stepped[0]) * sf + (sz - z.stepped[1]) * cf);
        z.stepped = [sx, sz];
        if (t >= DRIVE_AT) {
          // half way round and more: it is pushing off already, under the rest of the turn
          let begin = 0;
          if (!z.driving) {
            z.driving = true;
            // (the run begins on the foot the turn has left forward)
            const fx = Math.sin(z.group.rotation.y);
            const fz = Math.cos(z.group.rotation.y);
            const [l, r] = z.toes.map((b) => b.getWorldPosition(new THREE.Vector3()));
            begin = (l.x - r.x) * fx + (l.z - r.z) * fz > 0 ? z.beat : (z.beat + 0.5) % 1;
          }
          const still = Math.abs(z.aim ?? 0); // how far round it has yet to come
          shove(z, dt, z.runSpeed * (0.15 + 0.85 * Math.max(0, Math.cos(Math.min(still, Math.PI / 2))) ** 2));
          const [reach, rate] = stride(z);
          z.run(reach, rate, begin);
        }
        if (t >= T.length - 0.03) {
          // (round: from here it is only running)
          z.state = 'chase';
          z.driving = false;
          z.spin = THREE.MathUtils.clamp(z.spin, -7.5, 7.5);
        }
      } else if (z.state === 'shown') {
        // (looked at, not met: one recording over and over, with a breath between if it has an end)
        const s = z.shown;
        if (s && !s.loops && !s.a.isRunning() && (s.wait += dt) > 0.9) {
          s.a.reset().play();
          s.wait = 0;
        }
      } else if (z.state === 'hit') {
        if ((z.timer -= dt) <= 0) z.state = 'chase';
      } else if (z.state === 'stagger') {
        // a round has broken its run: what it was going at carries it on a little while the blow goes through it,
        // and then it comes on again (its run coming in over the stagger)
        shove(z, dt, 0, 7);
        if ((z.timer -= dt) <= 0) z.state = 'chase';
      } else if (z.state === 'creep') {
        // The slow way it comes first: one recording, gone through at the pace it covers the floor, along the same
        // way over open floor that a run would take. Near enough, it goes over to its run (which comes in over this).
        const first = z.style.first;
        const pace = z.info.clips[first]?.speed || 0.6;
        steer(z, pos, dt);
        drive(z, dt, pace * (z.style.creep ?? 1), 4);
        z.play(first, 0.35);
        z.acts[first].timeScale = THREE.MathUtils.clamp(z.speed / pace, 0.3, 2);
        if (far < (z.style.rush ?? 6)) z.state = 'chase';
      } else if (z.state === 'chase') {
        // toward you, or toward where it last saw you: flat out, and never easing
        // The way to you over open floor (nav.js), looked for afresh five times a second since you move. It makes for
        // the next corner of it; with no corner left it is on the last of the floor before you, and comes straight.
        const freeing = steer(z, pos, dt);
        if (down(z) && out.clock - (z.markAt ?? -9) > 2) {
          // (every two seconds: has it got anywhere? If not, it is let nearer to things for a while)
          if (z.mark && Math.hypot(pos.x - z.mark[0], pos.z - z.mark[1]) < 0.15 && far > 1.7) z.squeeze = out.clock + 3;
          z.mark = [pos.x, pos.z];
          z.markAt = out.clock;
        }
        // (one that quickens comes faster the nearer it is, by the same recording going by faster)
        let want = z.runSpeed * (z.style?.quicken ? 1 + (z.style.quicken - 1) * (1 - THREE.MathUtils.smoothstep(far, 2.5, 8)) : 1);
        if (!freeing) {
          if (z.route.length > 1) {
            // (a corner is coming. A body going fast can only turn so tightly, so it is slowed for the corner in time:
            // the sharper the corner, the slower it has to be going when it gets there)
            let turn = Math.atan2(z.route[1][0] - z.route[0][0], z.route[1][1] - z.route[0][1]) - Math.atan2(d.x, d.z);
            turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
            const through = Math.sqrt((GRIP * 0.9) / Math.max(0.05, Math.tan(turn / 2)));
            want = Math.min(want, Math.sqrt(through * through + 2 * 9 * d.length()));
          }
        }
        const reach = d.length();
        // (the last strides before you it gathers itself to strike: it reaches you fast, not flat out, and so can turn
        // with you and does not go by)
        if (seen && !down(z)) want = Math.min(want, 1.6 + 1.6 * far);
        drive(z, dt, Math.max(Math.min(2.2, z.runSpeed), want)); // (never slowed below a jog for a corner, nor made to go faster than it runs)
        const [long, rate] = stride(z);
        z.run(long, rate);
        // (its feet on the floor, or its hands and knees: each one that comes down is heard from where it is)
        const half = (((z.acts.dash.time / z.legsFor - z.beat) % 1) + 1) % 1 < 0.5;
        if (half !== z.stepped2 && z.taken > 0.5) say(z, 'feet', 0.05, down(z) ? 0.35 : Math.min(1, 0.3 + 0.1 * z.speed), { rate: (down(z) ? 0.75 : 1) * rand(0.92, 1.08), ref: 2.2 });
        z.stepped2 = half;
        if (seen && far < (down(z) ? 1.15 : 1.25) && (!down(z) || Math.abs(z.off) < 1.0)) {
          // it is on you (one on the floor, only once it has come round to face you): the camera takes the blow, and
          // you are knocked back a step. No blow lands sooner than a moment after its last, however it came to be on
          // you again.
          z.state = 'attack';
          const since = out.clock - z.blowAt;
          // (one on the floor goes on as it crawled, clawing where it lies with its head at your feet, and lunges at each
          // bite: the recording of one biting on the ground has its head back by its own hips, half a metre short of you)
          const how = ARRIVES.up.filter((n) => z.acts[n]);
          if (down(z)) z.lunge = 1;
          else z.play(how.length ? pick(how) : 'attack', 0.16, true, 1.3, 0.3);
          if (since > 1.3) {
            if (me && far > 1e-3) {
              const knock = 0.55 * Math.min(z.speed, 4) / far;
              rig.vel.x += (who.pos.x - pos.x) * knock;
              rig.vel.z += (who.pos.z - pos.z) * knock;
            }
            z.next = rand(1.5, 1.9);
            z.blowAt = out.clock;
            if (me) {
              rig.kickVel -= 2.2 + 0.25 * z.speed;
              rig.pitch += rand(0.05, 0.1);
              rig.yaw += rand(-0.12, 0.12);
              audio?.one('gear', 0.7, { rate: 0.8 });
              audio?.one('bite', 0.8);
              out.struck++;
              out.onBlow?.(z);
            } else out.onBlowOther?.(z, who); // (on somebody else: it is theirs to feel, on their own page)
          } else z.next = 1.5 - since;
        } else if (!seen && !z.route.length && reach < 0.8) {
          z.state = 'lost';
          z.play('idle', 0.4);
        }
      } else if (z.state === 'attack') {
        // what speed it came with is spent against you over a step or so
        if (down(z) && z.now === 'dash') z.acts.dash.timeScale = 0.6; // (clawing, where it lies)
        const arm = down(z) ? 1.0 : 1.15; // (how near its hips have to be. One on the floor bites with its head, which is most of a metre ahead of them: nearer than this and it is biting the floor in front of you, as it was)
        drive(z, dt, far > arm ? Math.min(1.4, z.runSpeed) : 0, 20);
        if (!seen || far > arm + 0.7 || (down(z) && Math.abs(z.off) > 1.5)) z.state = 'chase'; // (one on the floor that you have got round has to crawl round to you again)
        else if ((z.next -= dt) <= 0) {
          z.next = rand(1.5, 1.9);
          z.blowAt = out.clock;
          if (down(z)) z.lunge = 1;
          else if (!z.acts[z.now]?.isRunning()) z.play(z.now === 'attack' ? 'bite' : 'attack', 0.15, true, 1.2, 0.3);
          if (me) {
            rig.kickVel -= 1.4;
            rig.yaw += rand(-0.05, 0.05);
            audio?.one('bite', 0.7);
            out.struck++;
            out.onBlow?.(z);
          } else out.onBlowOther?.(z, who);
        }
      } else if (z.state === 'lost') {
        z.speed = Math.max(0, z.speed - 12 * dt);
        go(z, dt);
        if (seen || nav.route(pos.x, pos.z, who.pos.x, who.pos.z).length) z.state = 'chase';
      } else if (z.state === 'dead' && z.drift > 0.05) {
        z.speed = z.drift;
        go(z, dt);
        z.drift *= Math.exp(-dt * 4);
      }
      // (it is never quiet while it is after you: a cry from where it is, every few seconds)
      if (audio && ['chase', 'creep', 'attack'].includes(z.state) && (z.voice -= dt) <= 0) {
        z.voice = rand(2.6, 5.5);
        say(z, 'cry', down(z) ? 0.3 : 1.45, rand(0.75, 1.0), { rate: z.tone, ref: 4 });
      }
      // A body going down is long, and comes to rest lying: its hips can be clear of a wall with its head or its feet
      // in it. So for the three seconds it takes to come to rest, spots along it (LENGTH) are each kept off whatever
      // stands in the place: where one has too little room the whole body is eased away from what crowds it, and
      // turned by it as a body pushed at one end is turned. (A live crawler is not eased so: pushed off both sides of
      // a doorway at once it stalled there, shuffling. It is kept off walls by how it is steered: see steer.)
      if (z.state === 'dead' && !z.doll && out.clock - z.deadAt < 3) {
        const fx = Math.sin(z.group.rotation.y), fz = Math.cos(z.group.rotation.y);
        let mx = 0, mz = 0, twist = 0;
        for (const [along, side, need] of LENGTH) {
          const lx = fx * along + fz * side, lz = fz * along - fx * side;
          const qx = pos.x + lx, qz = pos.z + lz;
          const has = nav.room(qx, qz);
          if (has >= need) continue;
          let gx = nav.room(qx + 0.1, qz) - nav.room(qx - 0.1, qz), gz = nav.room(qx, qz + 0.1) - nav.room(qx, qz - 0.1);
          let g = Math.hypot(gx, gz);
          if (g < 1e-3) {
            // (deep in something, where there is no telling which way is out: back toward its own middle)
            gx = -lx;
            gz = -lz;
            g = Math.hypot(gx, gz);
          }
          const by = (need - has) * Math.min(1, dt * 5);
          mx += (gx / g) * by;
          mz += (gz / g) * by;
          twist += ((lz * gx - lx * gz) / g) * by / Math.max(0.3, along * along + side * side);
        }
        if (mx || mz) nav.step(pos, mx, mz);
        z.group.rotation.y += THREE.MathUtils.clamp(twist, -1.6 * dt, 1.6 * dt);
      }
      // It is never nearer than a pistol can be pointed at it: come nearer than that (its own run, or you walking into
      // it), it is the one put back. Only where it has nowhere to go back to, and is right against you, are you moved,
      // unless a wall is behind you too.
      d.set(who.pos.x - pos.x, 0, who.pos.z - pos.z);
      const gap = d.length();
      const keep = down(z) ? 0.82 : 0.92; // (one on the floor is let come until its head is at your feet)
      if (z.state !== 'dead' && z.state !== 'wait' && seen && gap < keep && gap > 1e-3) {
        d.multiplyScalar(1 / gap);
        const bx = pos.x, bz = pos.z;
        nav.step(pos, -d.x * (keep - gap), -d.z * (keep - gap));
        z.speed = Math.min(z.speed, 1.5);
        const now = gap + Math.hypot(pos.x - bx, pos.z - bz);
        if (now < 0.6) {
          from.set(who.pos.x, who.pos.y + 0.9, who.pos.z);
          ray.set(from, d);
          ray.far = 0.6 - now + 0.35;
          if (me && ray.intersectObjects(shells, false).length === 0) who.pos.addScaledVector(d, 0.6 - now);
        }
      }
      // (with others in the building: it does not go through one it is not after, but round)
      if (out.others && z.state !== 'dead' && z.state !== 'wait') {
        for (const o of out.others) {
          if (o === who) continue;
          const ox = pos.x - o.pos.x, oz = pos.z - o.pos.z, og = Math.hypot(ox, oz);
          if (og < 0.7 && og > 1e-3 && Math.abs(o.pos.y - pos.y) < 1) nav.step(pos, (ox / og) * (0.7 - og), (oz / og) * (0.7 - og));
        }
      }
      // (it leans into its turns, and comes upright again out of them; what a round did to its stride wears off)
      const moving = z.state === 'chase' || z.driving;
      const lean = moving ? THREE.MathUtils.clamp(Math.atan((z.speed * z.spin) / 9.8) * 0.7, -0.32, 0.32) : 0;
      z.bank += (lean - z.bank) * Math.min(1, dt * 9);
      // (a body being pushed forward has to get its weight out ahead of its feet, or it is left behind: how far its
      // trunk goes forward for that is told here, and wrong() bends it)
      const tip = moving || z.state === 'attack' ? THREE.MathUtils.clamp(Math.atan(z.acc / 9.8) * 0.62, -0.14, 0.5) : 0;
      z.pitch += (tip - z.pitch) * Math.min(1, dt * 6);
      z.model.rotation.set(0, 0, -z.bank);
      // (a bite from the floor: the whole of it thrown a hand's breadth at you and back, in a third of a second)
      z.lunge = Math.max(0, (z.lunge ?? 0) - dt / 0.34);
      z.model.position.z = z.state === 'dead' ? z.model.position.z : 0.24 * Math.sin(Math.PI * (1 - z.lunge)) * (z.lunge > 0 ? 1 : 0);
      z.kick *= Math.exp(-dt * 5);
      if (z.state !== 'chase' && z.state !== 'attack') z.spin *= Math.exp(-dt * 10);
      wrong(z, dt, Math.atan2(who.pos.x - pos.x, who.pos.z - pos.z));
      if (z.state !== 'dead' && z.toes[0] && z.toes[1]) {
        // (two poses mixed can put a foot under the floor: the figure is raised by just as much as its lower foot is under)
        // (and strides cut short would tread air: it is let down by as much as they fall short of the floor)
        let fall = 0;
        if (z.now === 'dash') {
          const at = THREE.MathUtils.clamp(z.reach, 0, 1) * 8;
          const i = Math.min(7, Math.floor(at));
          fall = (z.short[i] + (z.short[i + 1] - z.short[i]) * (at - i)) * z.taken;
        }
        z.sink += (fall - z.sink) * Math.min(1, dt * 14);
        const low = Math.min(z.toes[0].getWorldPosition(p).y, z.toes[1].getWorldPosition(p).y) - pos.y - z.model.position.y;
        z.lift += (Math.max(0, -(low - z.sink)) - z.lift) * Math.min(1, dt * 25);
        z.model.position.y = z.lift - z.sink - (z.now === 'dash' ? (z.float ?? 0) * z.taken : 0) - (z.state === 'shown' ? z.shown?.drop ?? 0 : 0);
      }
      z.hips.getWorldPosition(p);
      z.blob.position.set(p.x, pos.y + 0.012, p.z);
      z.blob.material.opacity = z.state === 'dead' ? 0.55 : 0.85;
      if ((z.since -= dt) <= 0) {
        z.since = z.speed > 1 ? 0.1 : 0.2;
        relight(z);
      }
      // (what was read is brought in every frame, so the light on it never changes in steps)
      const ease = 1 - Math.exp(-dt * 9);
      for (let i = 0; i < 6; i++) z.amb[i].lerp(z.ambTo[i], ease);
      z.sunNow += (z.sunTo - z.sunNow) * ease;
      z.uSun.value.copy(sunFull).multiplyScalar(z.sunNow);
    }
  };
  return out;
}
