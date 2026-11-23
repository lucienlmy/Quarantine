// The wearer's arms and pistol, seen from the camera on their chest.
//
// The place is lit by a bake, so nothing in it can light a moving thing. The gun gets its light from the same bake,
// read where it is: whether the sun reaches it (a ray toward the sun, through the windows or not), how bright its
// surroundings are (rays out to the walls, floor and sky, read from the baked maps), and what it reflects (the room
// itself, photographed once per space into a blurred cube). So it is bright with a hard edge in a patch of sun and
// almost black in the dark room, as the walls beside it are.
//
// It is held by the body, not by the camera: the hands go where the wearer looks at once, and the chest (the camera)
// follows a moment later. In height they move together, as one torso does.
//
// The rig: "animated pistol" by DJMaesen (bumstrum), CC BY 4.0: arms and gun on one skeleton with one timeline, the
// pistol held in both hands. It is placed by its gun: the page measures where the pistol is in the rig and how long, and
// sets it at its true length where the pose says, so another rig of the set drops in with no numbers of its own.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { createShots } from './shots.js';
import { createTargets } from './targets.js';
import { createZombies } from './zombies.js';
import { createTorch } from './torch.js';

const GUN_LENGTH = 0.217; // the pistol's true length, metres
const query = new URLSearchParams(location.search);
// The rig's one timeline, at 30 frames a second: a shot, a reload, the last shot (the slide stays back), a reload from
// empty. Read off its slide, magazine and wrists (tools: see the notes); the ready hold is where the shot ends.
const F = (a, b) => [a / 30, b / 30];
const CLIPS = { fire: F(0, 12), reload: F(12, 84), fireLast: F(84, 96), reloadEmpty: F(96, 177) };
const HOLD = query.has('hold') ? Number(query.get('hold')) : CLIPS.fire[1]; // the moment of the timeline that is the ready hold
const EMPTY = CLIPS.fireLast[1]; // held with the slide locked back
const MAG = 15;
// when in each reload the magazine comes out, goes in, and the slide runs forward (seconds from its start)
// (with rounds left there is nothing for the slide to do: a round is still in the chamber)
const CUES = { reload: [0.47, 1.27, null], reloadEmpty: [0.33, 0.93, 1.87] };
const SPACES = {
  corridor: { box: [0, 14, -1.2, 1.2], at: [7, 1.5, 0] },
  roomA: { box: [1.5, 6, 1.5, 5], at: [3.7, 1.5, 3.2] },
  roomB: { box: [7, 11.5, 1.5, 4.5], at: [9.2, 1.5, 3.0] },
  well: { box: [14.3, 19.3, -3, 3], at: [16.8, 1.6, 0.4] },
  wellUp: { box: [14.3, 19.3, -3, 3], at: [15.0, 4.7, -0.6] },
  // the back wing
  back: { box: [-2.6, 19.3, 5.3, 7.5], at: [8.0, 1.5, 6.4] },
  passage: { box: [-2.6, -0.4, -1.2, 5.3], at: [-1.5, 1.5, 2.0] },
  ward: { box: [2, 9.5, 7.8, 11.3], at: [5.7, 1.5, 9.5] },
  chamber: { box: [9.8, 13.8, 7.8, 11.3], at: [11.8, 1.5, 9.5] },
  yard: { box: [-0.6, 19.3, -8.5, -1.55], at: [9.0, 1.5, -3.0] },
};
// The camera is set for a dim building, so anything the sun touches burns out, black gloves too. That is true to such a
// camera and looks wrong on the one thing you are holding. The hands take only as much of the sun as leaves a black
// glove a lit grey at the exposure of the moment (never more than a third of it).
const sunShare = (exposure, night) => (night ? 1 : THREE.MathUtils.clamp(3.2 / Math.max(exposure, 1), 0.03, 0.33)); // (moonlight burns nothing out)
const inside = (b, x, z) => Math.min(x - b[0], b[1] - x, z - b[2], b[3] - z);

export async function createViewmodel(renderer, world, rig, camera, audio, onStage = () => {}) {
  const { meta } = world;
  // ---- the baked light, where a ray can read it ----
  const S = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(world.light.sunImage, 0, 0, S, S);
  const sunPix = cx.getImageData(0, 0, S, S).data;
  const B = world.light.bounce;
  const BS = world.light.size;
  const half = THREE.DataUtils.fromHalfFloat;
  const sunCol = world.light.sunCol;
  const shells = [];
  world.scene.traverse((o) => {
    if (o.isMesh && (o.material?.uniforms?.tSun || /^door_/.test(o.name))) {
      o.geometry.boundsTree = new MeshBVH(o.geometry);
      o.raycast = acceleratedRaycast;
      shells.push(o);
    }
  });
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const L = new THREE.Vector3();
  /** The light that falls on the floor under a spot, as the bake has it: for a thing put down there after the bake. */
  const DOWN = new THREE.Vector3(0, -1, 0);
  const fallsOn = (x, y, z, out) => {
    ray.set(L.set(x, y + 0.35, z), DOWN);
    ray.far = 4;
    const h = ray.intersectObjects(shells, false)[0];
    if (!h?.uv1) return out.set(0, 0, 0);
    const sun = sunPix[(Math.min(S - 1, Math.max(0, Math.floor(h.uv1.y * S))) * S + Math.min(S - 1, Math.max(0, Math.floor(h.uv1.x * S)))) * 4] / 255;
    const i = (Math.min(BS - 1, Math.max(0, Math.floor(h.uv1.y * BS))) * BS + Math.min(BS - 1, Math.max(0, Math.floor(h.uv1.x * BS)))) * 4;
    return out.set(sunCol.x * sun + half(B[i]), sunCol.y * sun + half(B[i + 1]), sunCol.z * sun + half(B[i + 2]));
  };
  /** The light coming from that way: what the wall there gives back, or the sky through a window. */
  const radiance = (origin, dir) => {
    ray.set(origin, dir);
    ray.far = 60;
    const h = ray.intersectObjects(shells, false)[0];
    if (!h) return L.set(meta.sky[0], meta.sky[1], meta.sky[2]);
    if (!h.uv1) return L.set(0, 0, 0);
    const sx = Math.min(S - 1, Math.max(0, Math.floor(h.uv1.x * S)));
    const sy = Math.min(S - 1, Math.max(0, Math.floor(h.uv1.y * S)));
    const sun = sunPix[(sy * S + sx) * 4] / 255;
    const i = (Math.min(BS - 1, Math.max(0, Math.floor(h.uv1.y * BS))) * BS + Math.min(BS - 1, Math.max(0, Math.floor(h.uv1.x * BS)))) * 4;
    const t = h.object.material.uniforms.uTint.value;
    const a = 0.4; // about what these walls and floors give back of what falls on them
    return L.set(a * t.x * (sunCol.x * sun + half(B[i])), a * t.y * (sunCol.y * sun + half(B[i + 1])), a * t.z * (sunCol.z * sun + half(B[i + 2])));
  };
  const DIRS = [];
  for (let i = 0; i < 24; i++) {
    const y = 1 - (2 * (i + 0.5)) / 24;
    const r = Math.sqrt(1 - y * y);
    DIRS.push(new THREE.Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r));
  }
  const lum = (v) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;
  const around = (p) => {
    let s = 0;
    for (const d of DIRS) s += lum(radiance(p, d));
    return s / DIRS.length;
  };

  // ---- what each space looks like from inside, for the gun to reflect and be lit by ----
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.05, 90, cubeRT);
  cubeCam.layers.enable(1);
  camera.layers.enable(1); // layer 1: what the camera sees and the torch's eye does not (paint, the hands, dust, sparks)
  for (const sp of Object.values(SPACES)) {
    cubeCam.position.set(...sp.at);
    cubeCam.update(renderer, world.scene);
    sp.env = pmrem.fromCubemap(cubeRT.texture).texture;
    sp.level = Math.max(1e-5, around(cubeCam.position));
  }
  cubeRT.dispose();
  pmrem.dispose();
  renderer.setRenderTarget(null);

  // ---- the rig ----
  const gltf = await new GLTFLoader().loadAsync('./rig/pistol/scene.gltf');
  const model = gltf.scene;
  const holder = new THREE.Group(); // turns the rig to look down -Z, at its true size, its pistol at the origin
  holder.add(model);
  const hands = new THREE.Group();
  hands.add(holder);
  const materials = new Set();
  const gunParts = [];
  const armParts = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    materials.add(o.material);
    if (!/arm/i.test(o.material.name)) gunParts.push(o);
    else armParts.push(o);
  });
  for (const m of materials) {
    if (/arm/i.test(m.name)) {
      // cloth and worn leather: the rig's own map makes them shine like wet rubber under a bright window
      m.metalness = 0;
      m.metalnessMap = null;
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('roughnessFactor *= texelRoughness.g;', 'roughnessFactor = mix(0.68, 1.0, texelRoughness.g);');
      };
    }
    m.envMap = SPACES.corridor.env;
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(gltf.animations[0]).play();
  mixer.setTime(HOLD);
  // The rig's reload throws the slide back and lets it forward again whether the gun is empty or not. A real pistol's
  // slide only moves then if it ran dry (it locks back on the last round and is let go once a full magazine is in).
  // So with rounds left the slide and its catch are held as they are in the ready hold.
  const shut = ['slide', 'stopper'].map((name) => model.getObjectByName(name)).filter(Boolean).map((o) => ({ o, p: o.position.clone(), q: o.quaternion.clone() }));
  // where the pistol is in the rig as held, and how big (the rig's barrel runs along its +Z)
  model.updateMatrixWorld(true);
  const gbox = new THREE.Box3();
  for (const o of gunParts) {
    if (o.isSkinnedMesh) {
      o.skeleton.update();
      o.computeBoundingBox();
    }
    gbox.expandByObject(o);
  }
  const gsize = gbox.getSize(new THREE.Vector3());
  const gc = gbox.getCenter(new THREE.Vector3());
  const UNIT = GUN_LENGTH / gsize.z;
  holder.rotation.y = Math.PI;
  holder.scale.setScalar(UNIT);
  holder.position.set(gc.x * UNIT, -gc.y * UNIT, gc.z * UNIT);
  world.scene.add(hands);

  const sun = new THREE.DirectionalLight();
  sun.color.setRGB(meta.sunColour[0], meta.sunColour[1], meta.sunColour[2], THREE.LinearSRGBColorSpace);
  const sunFull = (Math.PI * meta.sunScale) / Math.max(0.2, world.sunDir.y); // the same sun the bake had
  sun.intensity = 0;
  world.scene.add(sun, sun.target);

  const vm = {
    hands,
    /** where the pistol sits from the lens (right, up, back; metres), and how far it tips down (degrees) */
    pose: { ready: { x: 0.025, y: -0.165, z: -0.4, tip: 5 }, aim: { x: 0.0, y: -0.075, z: -0.45, tip: 0 } },
    unit: UNIT,
    gun: { size: gsize.clone().multiplyScalar(UNIT).toArray(), parts: gunParts.map((o) => o.name) },
    aimT: 0,
    sunlit: 0,
    level: 1,
    space: 'corridor',
    ammo: MAG,
    mag: MAG,
    /** rounds carried beside those in the pistol. The game counts them (game.js); anywhere else there is no end of them */
    reserve: Infinity,
    /** when a reload was last asked for with nothing to load (ms, for whoever shows it) */
    outAt: -1e9,
    reloading: false,
    /** how fast a reload goes by, beside how it was recorded (a fifth faster as it is: 2.0 s with rounds left, 2.25 s from empty) */
    quick: 1.2,
    /** The pistol lying somewhere by itself, nobody's hands on it (the title): { pos, quat }, or null when held. */
    laid: null,
    /** How far the held pistol is let down out of the picture, 0 to 1 (it is brought up as the game begins). */
    lower: 0,
  };
  vm.fallsOn = fallsOn;
  // (for whoever else has figures to light and stand in the place: mates.js)
  vm.radiance = radiance;
  vm.shells = shells;
  /** A pistol by itself, as it is held and with no arms on it, its barrel along -Z from where it is put: for whoever else is seen holding one. */
  vm.pistol = () => {
    const copy = SkeletonUtils.clone(holder);
    copy.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      o.layers.set(1);
      if (/arm/i.test(o.material.name)) o.visible = false;
    });
    const pose = new THREE.AnimationMixer(copy.children[0]);
    pose.clipAction(gltf.animations[0]).play();
    pose.setTime(HOLD);
    const group = new THREE.Group();
    group.add(copy);
    return group;
  };
  const targets = createTargets({ world, audio });
  vm.targets = targets;
  const shots = createShots({ world, rig, audio, shells, radiance, materials, targets });
  vm.shots = shots;
  // (?zombies: a first trial of figures in the place)
  onStage('pistol');
  const zombies = query.has('zombies') ? await createZombies({ world, rig, radiance, shells, audio }) : null;
  onStage('them');
  vm.zombies = zombies;
  shots.zombies = zombies;
  // the torch, fixed under the barrel: it goes wherever the pistol goes, through recoil and reloads too
  hands.traverse((o) => o.layers.set(1));
  hands.updateMatrixWorld(true);
  const gunNode = model.getObjectByName('pistol') ?? gunParts[0].parent;
  const lampAt = gunNode.worldToLocal(hands.localToWorld(new THREE.Vector3(0, 0.014, -0.1)));
  const lampTo = gunNode.worldToLocal(hands.localToWorld(new THREE.Vector3(0, 0.014, -1.1)));
  const torch = createTorch({ renderer, world, shells, audio, on: query.has('torch') ? query.get('torch') !== '0' : !!meta.night });
  vm.torch = torch;
  const lampPos = new THREE.Vector3();
  const lampDir = new THREE.Vector3();
  if (query.has('vm')) Object.assign(vm.pose[query.has('aim') ? 'aim' : 'ready'], Object.fromEntries(query.get('vm').split(',').map((n, i) => [['x', 'y', 'z', 'tip'][i], Number(n)])));
  let yaw = rig.yaw;
  let pitch = rig.pitch;
  let yawV = 0;
  let pitchV = 0;
  let time = 0;
  let turn = 0;
  let clip = null; // what of the timeline is playing: { name, t, end, cues }
  let since = 9; // seconds since the last shot
  let climb = 0; // how far shots have walked the aim up: the shooter brings it back down
  let rec = 0; // the muzzle thrown up by a shot, and how far the hands come back
  let recV = 0;
  let back = 0;
  let backV = 0;
  const muzzle = new THREE.Vector3();
  const aimDir = new THREE.Vector3();
  const gunRight = new THREE.Vector3();
  const gunUp = new THREE.Vector3();
  const play = (name, cues = []) => {
    clip = { name, t: CLIPS[name][0], end: CLIPS[name][1], cues: cues.map(([at, fn]) => [CLIPS[name][0] + at, fn]) };
  };
  vm.fire = () => {
    if (rig.dead || vm.reloading || since < 0.12) return false;
    since = 0;
    if (vm.ammo <= 0) {
      audio?.one('dry', 0.5);
      return false;
    }
    vm.ammo--;
    targets?.shot();
    play(vm.ammo === 0 ? 'fireLast' : 'fire');
    // the round goes where the gun points at this moment, not where the camera does
    const wide = (1 - vm.aimT) * 0.012 + 0.003;
    aimDir.set((Math.random() - 0.5) * wide, (Math.random() - 0.5) * wide, -1).normalize().transformDirection(hands.matrixWorld);
    shots.fire(muzzle, aimDir, gunRight, gunUp, rig.vel);
    vm.onHit?.(shots.lastBody); // (what the round did, for whoever shows it: null if it met nobody)
    audio?.gunshot();
    // recoil: the muzzle flips up and the hands come back, the chest takes the jolt, and the aim ends a little higher
    recV += 2.4 + Math.random() * 0.5;
    backV += 0.9;
    rig.kickVel -= 1.1;
    const up = 0.009 + Math.random() * 0.004;
    rig.pitch += up;
    climb += up;
    rig.yaw += (Math.random() - 0.5) * 0.008;
    return true;
  };
  /** A full magazine, at once: for the start of a run. */
  vm.refill = () => {
    vm.ammo = vm.mag;
    vm.reloading = false;
    clip = null;
  };
  vm.reload = () => {
    if (rig.dead || vm.reloading || vm.ammo >= vm.mag || (clip && clip.name.startsWith('fire') && clip.t < clip.end - 0.1)) return false;
    if (vm.reserve <= 0) {
      // (nothing to put in it: the hands do not go through the motions)
      if (performance.now() - vm.outAt > 350) audio?.one('dry', 0.3);
      vm.outAt = performance.now();
      return false;
    }
    const name = vm.ammo === 0 ? 'reloadEmpty' : 'reload';
    const [outAt, inAt, slideAt] = CUES[name];
    vm.reloading = true;
    play(name, [
      [outAt, () => audio?.one('magout', 0.5)],
      [inAt, () => {
        audio?.one('magin', 0.6);
        const take = Math.min(vm.mag - vm.ammo, vm.reserve); // (what is left of what you carry, if it is less than a magazine)
        vm.ammo += take;
        vm.reserve -= take;
      }],
      ...(slideAt === null ? [] : [[slideAt, () => audio?.one('slide', 0.5)]]),
    ]);
    return true;
  };
  let tuck = 0;
  let close = 0;
  const fwd = new THREE.Vector3();
  let levelNow = SPACES.corridor.level;
  const base = new THREE.Vector3();
  const off = new THREE.Vector3();
  const gun = new THREE.Vector3();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const TAPS = [[0, 0.03, -0.08], [0, -0.03, 0.06], [0.05, -0.08, 0.2]]; // the slide, the hands, a forearm
  let tap = 0;
  let dirAt = 0;
  let sum = 0;
  let count = 0;

  vm.update = (dt, exposure = 40) => {
    time += dt;
    const v = rig.view;
    const wantYaw = v ? THREE.MathUtils.degToRad(v.yaw ?? 0) : rig.yaw;
    const wantPitch = v ? THREE.MathUtils.degToRad(v.pitch ?? 0) : rig.pitch;
    if (v || dt > 0.2) {
      [yaw, pitch, yawV, pitchV] = [wantYaw, wantPitch, 0, 0];
    } else {
      // the hands are quicker than the chest: on a turn the gun leads and the picture catches it up
      const w = 27;
      const z = 0.78;
      yawV += ((wantYaw - yaw) * w * w - yawV * 2 * z * w) * dt;
      yaw += yawV * dt;
      pitchV += ((wantPitch - pitch) * w * w - pitchV * 2 * z * w) * dt;
      pitch += pitchV * dt;
    }
    // the timeline: whatever is playing, else the hold (slide back if the magazine is empty)
    since += dt;
    if (clip) {
      // (a reload goes a fifth faster than it was recorded: 2.0 s with rounds left, 2.25 s from empty. He died in the middle of them)
      clip.t += Math.min(dt, 0.1) * (clip.name.startsWith('reload') ? vm.quick : 1);
      while (clip.cues.length && clip.cues[0][0] <= clip.t) clip.cues.shift()[1]();
      if (clip.t >= clip.end) {
        if (clip.name.startsWith('reload')) vm.reloading = false;
        clip = null;
      }
    }
    mixer.setTime(clip ? clip.t : vm.ammo === 0 && !vm.reloading ? EMPTY : HOLD);
    if (clip?.name === 'reload') for (const s of shut) { s.o.position.copy(s.p); s.o.quaternion.copy(s.q); }
    vm.slideShut = shut.length;
    const down = climb * (1 - Math.exp(-dt * 3.5));
    climb -= down;
    if (!rig.view) rig.pitch -= down;
    recV += (-rec * 520 - recV * 26) * dt;
    rec += recV * dt;
    backV += (-back * 420 - backV * 28) * dt;
    back += backV * dt;
    vm.aimT += ((rig.aiming && !vm.reloading ? 1 : 0) - vm.aimT) * (1 - Math.exp(-dt * 9));
    const k = vm.aimT * vm.aimT * (3 - 2 * vm.aimT);
    const A = vm.pose.ready;
    const Z = vm.pose.aim;
    // The camera and the arms are on one torso: when it drops at a footfall they drop together. So the hands ride
    // with the camera, bob and sway and all. Held apart from the camera's bob, the gun jumped in the picture at every
    // step, like a trot.
    if (v) base.set(v.x, v.y, v.z);
    else {
      base.copy(camera.position);
    }
    const pace = v ? 0 : Math.min(1, Math.hypot(rig.vel.x, rig.vel.z) / 1.5);
    const phase = rig.stride * Math.PI;
    const calm = 1 - 0.6 * k;
    // a wall in the way: nobody walks a pistol into plaster. The hands come back to the chest and the muzzle goes down.
    e.set(pitch, yaw, 0);
    fwd.set(0, 0, -1).applyEuler(e);
    ray.set(base, fwd);
    ray.far = 1.2;
    const ahead = ray.intersectObjects(shells, false)[0]?.distance ?? 9;
    const reach = -(A.z + (Z.z - A.z) * k) + 0.2;
    tuck += (THREE.MathUtils.clamp((reach - ahead) / 0.3, 0, 1) - tuck) * (1 - Math.exp(-dt * 10));
    // nose to the wall: the hands drop below the picture (held that close to the lens, the rig shows its open ends)
    close += (THREE.MathUtils.clamp((0.44 - ahead) / 0.2, 0, 1) - close) * (1 - Math.exp(-dt * 10));
    off.set(
      A.x + (Z.x - A.x) * k + Math.sin(phase) * 0.003 * pace * calm,
      A.y + (Z.y - A.y) * k + Math.sin(phase * 2 + 0.9) * 0.0022 * pace * calm + Math.sin(time * 1.6 + 1.1) * 0.0012,
      A.z + (Z.z - A.z) * k + Math.cos(phase * 2) * 0.002 * pace,
    );
    vm.wall = { ahead, tuck, close };
    off.z += tuck * 0.13 + back;
    off.y -= close * 0.3 + (rig.down ?? 0) * 0.5 + vm.lower * 0.42; // (killed, the hands go from the picture)
    off.y -= tuck * 0.02;
    // never quite still: a held weight wanders a little, more when walking
    const wander = (0.0035 + 0.0025 * pace) * calm;
    turn += ((v ? 0 : rig.yawVel) - turn) * (1 - Math.exp(-dt * 8));
    e.set(
      pitch + THREE.MathUtils.degToRad(-(A.tip + (Z.tip - A.tip) * k) - tuck * 24) + rec + Math.sin(time * 0.9) * wander + Math.sin(time * 2.3 + 2) * wander * 0.4 + Math.sin(phase * 2 + 0.4) * 0.004 * pace,
      yaw + Math.sin(time * 0.7 + 4) * wander + Math.sin(phase) * 0.012 * pace, // (the chest turns a little with each stride, and the arms with it)
      // the gun is kept nearer upright than the body: it takes a little over half of a lean
      Math.sin(phase) * 0.012 * pace - turn * 0.01 + (rig.view ? 0 : (rig.bodyRoll ?? 0) * 0.6 - rig.strafe * 0.02 * pace),
    );
    q.setFromEuler(e);
    hands.quaternion.copy(q);
    // (where the hands are goes by where the wearer looks; how the gun is tipped in them does not move them)
    // (the arms are on the torso: when it tips over to lean they go with it)
    const body = v ? 0 : (rig.bodyRoll ?? 0);
    const drift = v ? 0 : rig.strafe * pace;
    off.x -= drift * 0.012; // side-stepping, the held weight trails the body a little
    e.set(pitch, yaw, body);
    hands.position.copy(base).add(off.applyEuler(e));
    if (vm.laid) {
      hands.position.copy(vm.laid.pos);
      hands.quaternion.copy(vm.laid.quat);
    }
    if (armParts.length && armParts[0].visible === !!vm.laid) for (const o of armParts) o.visible = !vm.laid;
    hands.updateMatrixWorld(true);
    muzzle.set(0, 0.043, -0.118).applyMatrix4(hands.matrixWorld);
    gunRight.set(1, 0, 0).transformDirection(hands.matrixWorld);
    gunUp.set(0, 1, 0).transformDirection(hands.matrixWorld);
    shots.update(dt, muzzle, fwd.set(0, 0, -1).transformDirection(hands.matrixWorld));
    targets?.update(dt);
    zombies?.update(dt);
    lampPos.copy(lampAt).applyMatrix4(gunNode.matrixWorld);
    lampDir.copy(lampTo).applyMatrix4(gunNode.matrixWorld).sub(lampPos).normalize();
    torch.update(dt, lampPos, lampDir, camera);

    // ---- its light ----
    gun.set(0, 0, 0).applyMatrix4(hands.matrixWorld);
    // the sun: one of three points on it each frame, eased, so a window's edge passes over it in a few frames
    const t3 = TAPS[tap++ % 3];
    p.set(t3[0], t3[1], t3[2]).applyMatrix4(hands.matrixWorld);
    ray.set(p, world.sunDir);
    ray.far = 80;
    const open = ray.intersectObjects(shells, false).length === 0 ? 1 : 0;
    vm.sunlit += (open - vm.sunlit) * (1 - Math.exp(-dt * 26));
    sun.intensity = sunFull * sunShare(exposure, meta.night) * vm.sunlit;
    sun.target.position.copy(gun);
    sun.position.copy(gun).addScaledVector(world.sunDir, 5);
    // its surroundings: a few of the directions each frame, all of them every sixth of a second
    for (let n = 0; n < 4; n++) {
      sum += lum(radiance(gun, DIRS[dirAt++ % DIRS.length]));
      count++;
    }
    if (count >= DIRS.length) {
      levelNow += (sum / count - levelNow) * 0.5;
      sum = count = 0;
    }
    // which space's picture it reflects
    let best = 'corridor';
    let deep = -9;
    for (const [name, sp] of Object.entries(SPACES)) {
      if (name === 'wellUp') continue;
      const d = inside(sp.box, gun.x, gun.z);
      if (d > deep) [deep, best] = [d, name];
    }
    if (best === 'well' && gun.y > 2.6) best = 'wellUp';
    vm.space = best;
    const sp = SPACES[best];
    vm.level += (THREE.MathUtils.clamp(levelNow / sp.level, 0.08, 6) - vm.level) * (1 - Math.exp(-dt * 6));
    for (const m of materials) {
      if (m.envMap !== sp.env) {
        m.envMap = sp.env;
        m.needsUpdate = true;
      }
      m.envMapIntensity = vm.level;
    }
  };
  vm.update(1);
  return vm;
}
