// tools/hands.html: the figure the others are seen as, and the pistol, by themselves in plain light, the pistol put in
// the hands by src/matehold.js as the game does it. For looking at the grip from a hand's breadth away.
//   ?clip=idle|walk|run|walkBack|runBack|strafe|kneelIdle  &t=<seconds into it>  &pitch=<degrees they look up>
//   &view=right|left|top|under|front|rear|body  &far=<metres from the pistol>  &grip=along,up,right
//   &aim=0..1  &shot=<seconds since a round>  &reload=<seconds into one>  &play=1 (the clip runs)
// window.__hands.set({ ... the same names ... }) from a test; __hands.measure() says where things are.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createHold, keep } from '../src/matehold.js';

const Q = new URLSearchParams(location.search);
const GUN_LENGTH = 0.217, HOLD = 12 / 30; // (as src/viewmodel.js has them)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Number(Q.get('dpr') ?? Math.min(2, devicePixelRatio)));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8d9299);
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.02, 50);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9a9a, 2.2));
const key = new THREE.DirectionalLight(0xffffff, 2.6);
key.position.set(-1.5, 3, 2.5);
const fill = new THREE.DirectionalLight(0xffffff, 1.2);
fill.position.set(2, 0.5, -1.5);
scene.add(key, fill);
const floor = new THREE.GridHelper(4, 16, 0x555555, 0x777777);
scene.add(floor);
const controls = new OrbitControls(camera, renderer.domElement);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

const loader = new GLTFLoader();
const [man, rig] = await Promise.all([loader.loadAsync('/people/mate.glb'), loader.loadAsync('/rig/pistol/scene.gltf')]);
const model = man.scene;
scene.add(model);
model.traverse((o) => {
  if (o.isMesh) o.frustumCulled = false;
});
const mixer = new THREE.AnimationMixer(model);
const acts = Object.fromEntries(man.animations.map((c) => [c.name, mixer.clipAction(c)]));
const spine = ['mixamorigSpine', 'mixamorigSpine1', 'mixamorigSpine2'].map((n) => model.getObjectByName(n)).filter(Boolean);
const spineKept = keep(spine);

// the pistol by itself, as src/viewmodel.js's vm.pistol() makes it: at its true size, its middle at the origin, its
// barrel along -Z, as it is in the ready hold, the rig's own arms not shown
const gunRig = rig.scene, holder = new THREE.Group(), gun = new THREE.Group();
holder.add(gunRig);
const parts = [];
gunRig.traverse((o) => {
  if (!o.isMesh) return;
  o.frustumCulled = false;
  if (/arm/i.test(o.material.name)) o.visible = false;
  else parts.push(o);
});
const gunMixer = new THREE.AnimationMixer(gunRig);
gunMixer.clipAction(rig.animations[0]).play();
gunMixer.setTime(HOLD);
gunRig.updateMatrixWorld(true);
const gbox = new THREE.Box3();
for (const o of parts) {
  if (o.isSkinnedMesh) {
    o.skeleton.update();
    o.computeBoundingBox();
  }
  gbox.expandByObject(o);
}
const gsize = gbox.getSize(new THREE.Vector3()), gc = gbox.getCenter(new THREE.Vector3()), UNIT = GUN_LENGTH / gsize.z;
holder.rotation.y = Math.PI;
holder.scale.setScalar(UNIT);
holder.position.set(gc.x * UNIT, -gc.y * UNIT, gc.z * UNIT);
gun.add(holder);
scene.add(gun);

// (a second magazine, for the hand that brings one: the pistol again with nothing of it shown but that)
const spare = SkeletonUtils.clone(gun);
{
  const keepShown = new Set();
  spare.getObjectByName('mag')?.traverse((o) => keepShown.add(o));
  spare.traverse((o) => {
    if (o.isMesh && !keepShown.has(o)) o.visible = false;
  });
  spare.visible = false;
  scene.add(spare);
}
const hold = createHold({ model, gun, mag: gunRig.getObjectByName('mag'), spare });
if (Q.has('grip')) hold.grip = Q.get('grip').split(',').map(Number);

const state = {
  clip: Q.get('clip') ?? 'idle', t: Number(Q.get('t') ?? 0), pitch: Number(Q.get('pitch') ?? 0), view: Q.get('view') ?? 'right', far: Number(Q.get('far') ?? 0.6),
  aim: Number(Q.get('aim') ?? 0), shot: Q.has('shot') ? Number(Q.get('shot')) : null, reload: Q.has('reload') ? Number(Q.get('reload')) : null, play: Q.has('play'),
  plain: Q.has('plain'), bones: Q.has('bones'), apart: Q.has('apart'),
};
// from where: so far to the figure's right, up, and ahead of the pistol (the figure faces +Z: its right is -X)
const VIEWS = { right: [1, 0.12, 0.05], left: [-1, 0.12, 0.05], top: [0.02, 1, -0.12], under: [0.05, -1, 0.1], front: [0.25, 0.15, 1], rear: [0.3, 0.45, -0.75], rearleft: [-0.3, 0.45, -0.75], body: [1.2, 0.2, 1.6] };
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion();
let viewed = null, nowClip = null;
const skeleton = new THREE.SkeletonHelper(model);
skeleton.visible = false;
scene.add(skeleton);

const pose = (dt) => {
  if (nowClip !== state.clip) {
    mixer.stopAllAction();
    acts[state.clip]?.play();
    nowClip = state.clip;
  }
  const a = acts[state.clip];
  if (a) {
    if (state.play) state.t = (state.t + dt) % a.getClip().duration;
    a.time = state.t;
    mixer.update(0);
  }
  // (its trunk bends to where it looks, as mates.js has it)
  spineKept.fresh();
  const bend = THREE.MathUtils.degToRad(state.pitch) / spine.length;
  w.set(-1, 0, 0); // (its right, in the world: it faces +Z)
  for (const bone of spine) {
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(pq);
    q.setFromAxisAngle(v.copy(w).applyQuaternion(pq.invert()), bend);
    bone.quaternion.premultiply(q);
  }
  spineKept.done();
  model.updateMatrixWorld(true);
  const cp = Math.cos(THREE.MathUtils.degToRad(state.pitch)), sp = Math.sin(THREE.MathUtils.degToRad(state.pitch));
  hold.update({ aim: v.set(0, sp, cp).clone(), aiming: state.aim, shot: state.shot, reload: state.reload, plain: state.plain, apart: state.apart, dt });
  skeleton.visible = state.bones;
};
const look = () => {
  const key = `${state.view}|${state.far}`;
  if (viewed === key) return;
  viewed = key;
  const o = VIEWS[state.view] ?? VIEWS.right, far = state.view === 'body' ? 1.4 : state.far;
  w.set(-o[0], o[1], o[2]).normalize().multiplyScalar(far);
  controls.target.copy(hold.at);
  if (state.view === 'body') controls.target.set(0, 1.15, 0.1);
  camera.position.copy(controls.target).add(w);
  controls.update();
};
const say = document.getElementById('say');
let last = performance.now();
const frame = () => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  pose(dt);
  look();
  controls.update();
  renderer.render(scene, camera);
  say.textContent = `${state.clip} ${state.t.toFixed(2)} s   looking up ${state.pitch}°   aim ${state.aim}   shot ${state.shot ?? '-'}   reload ${state.reload ?? '-'}   view ${state.view}`;
  if (!window.__hands.stepped) requestAnimationFrame(frame);
};
const bar = document.getElementById('bar');
const button = (label, fn) => {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = fn;
  bar.appendChild(b);
};
for (const name of Object.keys(acts)) button(name, () => Object.assign(state, { clip: name, t: 0 }));
button('play / hold', () => (state.play = !state.play));
for (const name of Object.keys(VIEWS)) button(name, () => { state.view = name; viewed = null; });
button('aim', () => (state.aim = state.aim ? 0 : 1));
button('fire', () => { state.shot = 0; state.live = true; });
button('reload', () => { state.reload = 0; state.live = true; });
button('bones', () => (state.bones = !state.bones));
window.__hands = {
  state, hold, THREE, model, gun, camera, stepped: false,
  /** Put it as told and draw it once (a test's way: nothing moves between its stills). */
  set(more) {
    if (more.P) hold.set(more.P);
    delete more.P;
    Object.assign(state, more);
    if ('view' in more || 'far' in more) viewed = null;
    this.stepped = true;
    pose(0);
    pose(0); // (twice: what follows last frame's pose has caught up)
    look();
    renderer.render(scene, camera);
    say.textContent = '';
    return true;
  },
  measure() {
    const at = (name) => model.getObjectByName(name)?.getWorldPosition(new THREE.Vector3()) ?? null;
    const cm = (n) => Math.round(n * 1000) / 10;
    const out = {};
    const rw = at('mixamorigRightHand'), lw = at('mixamorigLeftHand'), rk = at('mixamorigRightHandMiddle1'), lk = at('mixamorigLeftHandMiddle1');
    out['wrists apart (cm)'] = cm(rw.distanceTo(lw));
    out['pistol from right palm (cm)'] = cm(hold.at.distanceTo(rw.clone().lerp(rk, 0.5)));
    out['pistol from left palm (cm)'] = cm(hold.at.distanceTo(lw.clone().lerp(lk, 0.5)));
    out['pistol height (m)'] = Math.round(hold.at.y * 100) / 100;
    out['barrel off straight ahead (degrees)'] = Math.round((Math.acos(Math.min(1, hold.forward.dot(new THREE.Vector3(0, Math.sin(THREE.MathUtils.degToRad(state.pitch)), Math.cos(THREE.MathUtils.degToRad(state.pitch)))))) * 180) / Math.PI * 10) / 10;
    return out;
  },
  ready: true,
};
// (for a person: a round or a reload runs through once its button is pressed)
setInterval(() => {
  if (!state.live) return;
  if (state.shot !== null && (state.shot += 1 / 60) > 0.6) state.shot = null;
  if (state.reload !== null && (state.reload += 1 / 60) > 2.2) state.reload = null;
  if (state.shot === null && state.reload === null) state.live = false;
}, 1000 / 60);
frame();
