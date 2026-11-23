// The torch under the pistol's barrel.
//
// The place is lit by a bake, so a torch has to be added by hand to everything that draws: every surface's shader
// takes the same few numbers (where the torch is, which way it points, how strong) and works out the beam for itself
// (see MOVING in world.js: a hot spot, a corona with the reflector's rings in it, a wide faint spill). Here are the
// three things that make it a torch and not a bright disc:
//   shadows   the place is drawn once more each frame from the torch, depth only, and every surface asks that picture
//             whether the torch can see it. Rubble, door frames and railings throw shadows that swing as the gun moves.
//   bounce    whatever the beam lands on glows back into the room: soft lights where it lands, lighting the walls
//             round them and the front of the gun. A beam has width, so it is felt for with nineteen rays spread
//             over its hot spot and its corona, each standing for its share of the light. Where rays land near one
//             another they make one soft light between them; where the beam is half on a door's edge and half through
//             the door, there is a light at each, each as strong as the share of the beam that lands there. Each such
//             light comes up and dies away over a tenth of a second and is never moved at a stroke. (With one ray
//             down the middle of the beam, which is how it was, all of what was given back leapt from the door frame
//             to the far wall the moment the middle of the beam passed the edge.)
//   dust      the air of a derelict building, seen only where the beam passes through it.
import * as THREE from 'three';
import { MOVING } from './world.js';

const SIZE = 2048; // (the shadow picture, each way, at its largest: quality.js asks for less on a slow machine)
const POWER = 1.7; // how bright a wall a metre off is in the hot spot
const TINT = [1.0, 0.96, 0.87]; // a warm white, against the moon's blue

export function createTorch({ renderer, world, shells, audio, on = false }) {
  const u = world.flash;
  const picture = (size) => {
    const t = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
    t.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter;
    return t;
  };
  let target = picture(SIZE);
  const eye = new THREE.PerspectiveCamera(90, 1, 0.06, 60); // sees only what can throw a shadow (layer 0)
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  u.tTorch.value = target.depthTexture;
  u.uTorchNF.value.set(eye.near, eye.far);

  // what the lit spot gives back, for the gun and hands (the surfaces get theirs in their shaders)
  const glow = new THREE.PointLight(0xffffff, 0, 0, 2);
  glow.color.setRGB(TINT[0], TINT[1] * 0.97, TINT[2] * 0.92, THREE.LinearSRGBColorSpace);
  world.scene.add(glow);

  // dust: specks in a box of air that travels with the camera, each lit by the beam where it is
  const COUNT = 1400;
  const geo = new THREE.BufferGeometry();
  const at = new Float32Array(COUNT * 3);
  const seed = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    at[i * 3] = Math.random();
    at[i * 3 + 1] = Math.random();
    at[i * 3 + 2] = Math.random();
    seed[i] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const dustUniforms = { ...u, uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uSize: { value: 1 }, uDim: { value: 1 } };
  const dust = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: dustUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${MOVING}
        uniform float uTime; uniform vec3 uEye; uniform float uSize, uDim;
        in float seed;
        out float vLit;
        void main() {
          const float S = 5.0;
          // each speck wanders slowly and sinks; the box of them wraps round the camera
          vec3 drift = vec3(sin(uTime * 0.13 + seed * 31.0), -uTime * 0.02, cos(uTime * 0.11 + seed * 17.0)) * vec3(0.25, 1.0, 0.25);
          vec3 p = mod(position * S + drift - uEye, S) - S * 0.5 + uEye;
          vec3 L;
          vLit = min(torchAt(p, L), 3.0) * (0.4 + 0.6 * seed);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float sz = uSize * (0.6 + 1.2 * seed * seed) / max(-mv.z, 0.2);
          gl_PointSize = sz;
          // (a speck can be drawn no smaller than a point of the picture. Where the place is drawn less large than it
          // was when these were set, uDim under 1, such a speck covers more of the screen than it did: dimmed by as much)
          float k = max(sz / uDim, 1.0) * uDim / max(sz, 1.0);
          vLit *= k * k;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uTorchCol;
        in float vLit;
        layout(location = 0) out vec4 outC;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float soft = 1.0 - smoothstep(0.1, 0.5, length(c));
          outC = vec4(uTorchCol * vLit * soft * 0.3, 1.0);
        }`,
    }),
  );
  dust.frustumCulled = false;
  dust.layers.set(1);
  dust.renderOrder = 8;
  world.scene.add(dust);

  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  // the rays the beam is felt for with: [how far off its middle (radians), which way round, its share of the light]
  // (the middle; two rings in the hot spot, which holds three fifths of the light; one in the corona, which holds the rest)
  const RAYS = [[0, 0, 0.08]];
  for (let k = 0; k < 6; k++) RAYS.push([0.07, (k * Math.PI) / 3, 0.27 / 6], [0.14, ((k + 0.5) * Math.PI) / 3, 0.25 / 6], [0.3, ((k + 0.25) * Math.PI) / 3, 0.4 / 6]);
  // the soft lights given back (as many as the shaders take): where, what colour of surface, how strong now and wanted
  // (kept here as points, and handed to the shaders as two plain rows of numbers: a row of points is laid out afresh
  // for every surface drawn, every time it is drawn, which was a twentieth of a frame's work)
  const fillPos = u.uFillPos.value, fillCol = u.uFillCol.value;
  const flatPos = (u.uFillPos.value = new Float32Array(fillPos.length * 3)), flatCol = (u.uFillCol.value = new Float32Array(fillCol.length * 3));
  const told = () => { for (const [i, f] of fills.entries()) { f.pos.toArray(flatPos, i * 3); f.col.toArray(flatCol, i * 3); } };
  const fills = fillPos.map((pos, i) => ({ pos, col: fillCol[i], tint: new THREE.Vector3(1, 1, 1), w: 0, want: 0, to: new THREE.Vector3(), tintTo: new THREE.Vector3() }));
  // (where each ray last landed. A few of them are looked along each time, in turn: the page works the torch out several
  // times a frame, and where a ray lands does not change in a part of a frame.)
  const landed = RAYS.map(() => ({ hit: false, spot: new THREE.Vector3(), tint: new THREE.Vector3(1, 1, 1), far: 0 }));
  const EACH = 5;
  let turn = 0;
  let primed = false;
  const aim = new THREE.Vector3();
  const right = new THREE.Vector3();
  const upward = new THREE.Vector3();
  const middle = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const n = new THREE.Vector3();
  const look = new THREE.Vector3();
  const size = new THREE.Vector2();
  let level = on ? 1 : 0;
  let time = 0;
  const torch = { on, target, scale: 1 }; // (scale: how large the place is drawn against how large it was when the specks' size was set)
  let drawn = false, drawnOnce = false;
  /** The shadow picture's size, pixels each way. */
  torch.size = (size) => {
    if (size === target.width) return;
    target.dispose();
    target.depthTexture.dispose();
    torch.target = target = picture(size);
    u.tTorch.value = target.depthTexture;
    drawn = false;
  };
  torch.toggle = () => {
    torch.on = !torch.on;
    audio?.one('dry', 0.22, { rate: 1.6 });
    return torch.on;
  };
  torch.update = (dt, pos, dir, camera) => {
    time += dt;
    // a switch, but a lamp takes a moment to come up
    level += ((torch.on ? 1 : 0) - level) * (1 - Math.exp(-dt * 30));
    const power = level < 0.01 ? 0 : POWER * level * (1 + 0.012 * Math.sin(time * 37.0)); // (and is never quite steady)
    u.uTorchPos.value.copy(pos);
    u.uTorchDir.value.copy(dir);
    u.uTorchCol.value.set(TINT[0], TINT[1], TINT[2]).multiplyScalar(power);
    dust.visible = power > 0;
    glow.intensity = 0;
    if (power === 0) {
      primed = false;
      drawn = false;
      for (const f of fills) {
        f.w = 0;
        f.col.set(0, 0, 0);
      }
      told();
      return;
    }

    // the place as the torch sees it
    // (once a frame: the page works the torch out for each of a frame's exposures, and `hold` is set for all but the
    // middle one. In a part of a frame nothing moves far enough for its shadow to be told from the last, and the
    // place drawn again from the torch is half of what an exposure costs.)
    if (!torch.hold || !drawn) {
    drawn = true;
    eye.position.copy(pos);
    eye.lookAt(look.copy(pos).add(dir));
    eye.updateMatrixWorld();
    eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    u.uTorchMat.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    const background = world.scene.background;
    world.scene.background = null;
    world.scene.overrideMaterial = depthOnly;
    // (nothing has moved since the place's own picture was last drawn but by a part of a frame: where things are is not
    // worked out again for this one)
    const auto = world.scene.matrixWorldAutoUpdate;
    world.scene.matrixWorldAutoUpdate = !drawnOnce;
    drawnOnce = true;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(world.scene, eye);
    renderer.setRenderTarget(null);
    world.scene.matrixWorldAutoUpdate = auto;
    world.scene.overrideMaterial = null;
    world.scene.background = background;
    }

    // what it lands on, glowing back
    for (const f of fills) {
      f.want = 0;
      f.to.set(0, 0, 0);
      f.tintTo.set(0, 0, 0);
    }
    right.setFromMatrixColumn(eye.matrixWorld, 0);
    upward.setFromMatrixColumn(eye.matrixWorld, 1);
    for (let k = 0; k < (primed ? EACH : RAYS.length); k++) {
      const at = turn++ % RAYS.length;
      const [off, round] = RAYS[at];
      const t = Math.tan(off);
      aim.copy(dir).addScaledVector(right, Math.cos(round) * t).addScaledVector(upward, Math.sin(round) * t).normalize();
      ray.set(pos, aim);
      ray.far = 40;
      const h = ray.intersectObjects(shells, false)[0];
      const l = landed[at];
      l.hit = !!h;
      if (!h) continue;
      n.copy(h.face.normal).transformDirection(h.object.matrixWorld);
      if (n.dot(aim) > 0) n.negate();
      l.spot.copy(h.point).addScaledVector(n, 0.3);
      l.tint.copy(h.object.material.uniforms.uTint.value);
      l.far = h.distance;
    }
    primed = true;
    for (const [at, l] of landed.entries()) {
      if (!l.hit) continue;
      const share = RAYS[at][2];
      const tint = l.tint;
      spot.copy(l.spot);
      // (it joins the light already near where it lands, if there is one: nearer than a pace, or further for what is
      // far off, where two lights a pace apart cannot be told from one. Else it begins a light of its own.)
      const within = Math.max(0.9, 0.35 * l.far);
      let near = null, nearBy = Infinity, any = null, anyBy = Infinity, free = null;
      for (const f of fills) {
        if (f.w <= 0.002 && f.want === 0) {
          free ??= f;
          continue;
        }
        const by = f.pos.distanceTo(spot);
        if (by < anyBy) [any, anyBy] = [f, by];
        if (by < within && by < nearBy) [near, nearBy] = [f, by];
      }
      let f = near;
      if (!f && free) {
        f = free;
        f.pos.copy(spot);
        f.tint.copy(tint);
        f.w = 0;
      }
      f ??= any;
      if (!f) continue;
      f.want += share;
      f.to.addScaledVector(spot, share);
      f.tintTo.addScaledVector(tint, share);
    }
    const back = 0.012 * power;
    const come = 1 - Math.exp(-dt * 10);
    const move = 1 - Math.exp(-dt * 14);
    let all = 0;
    middle.set(0, 0, 0);
    for (const f of fills) {
      if (f.want > 0) {
        f.pos.lerp(spot.copy(f.to).multiplyScalar(1 / f.want), move);
        f.tint.lerp(n.copy(f.tintTo).multiplyScalar(1 / f.want), move);
      }
      f.w += (f.want - f.w) * come;
      f.col.set(TINT[0] * f.tint.x, TINT[1] * f.tint.y, TINT[2] * f.tint.z).multiplyScalar(back * f.w);
      all += f.w;
      middle.addScaledVector(f.pos, f.w);
    }
    told();
    if (all > 1e-4) {
      // (for the gun and hands, one light where all of that is on average)
      glow.position.copy(middle.multiplyScalar(1 / all));
      glow.intensity = back * Math.PI * 2.2 * all;
    }
    renderer.getDrawingBufferSize(size);
    dustUniforms.uTime.value = time;
    dustUniforms.uEye.value.copy(camera.position);
    dustUniforms.uSize.value = size.y * 0.0032 * torch.scale;
    dustUniforms.uDim.value = torch.scale;
  };
  return torch;
}
