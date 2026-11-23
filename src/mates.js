// The others, as you see them (with others in the building: coop.js). Each is an officer like yourself, a pistol
// held in both hands with its torch on: the figure in public/people/mate.glb (tools/rig_mate.py makes it), lit as
// the creatures are (by the place where it stands, and by the torches), and moved by what its own page says of it:
// where it is, which way it faces and looks, whether it is aiming, down, or getting one of you up.
//
// It walks by how fast and which way it is going (forward, back, or sideways: the one sideways recording is run
// backwards for the other way); its trunk bends to where it is looking, up or down; its pistol is held in both
// hands, pointing where it points (matehold.js: the grip, the fingers, bringing it up to aim, a round's kick, a
// reload); a round it fires flashes at the muzzle; its feet are heard. Down, it falls and lies. Its torch is one
// of the lights everything in the place takes (matelight.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { PEOPLE_SHADER } from './zombies.js';
import { createHold, keep } from './matehold.js';

const Q = new URLSearchParams(location.search);
const num = (name, d) => Number(Q.get(name) ?? d);
const rand = (a, b) => a + Math.random() * (b - a);
const RELOAD = 2.0; // (seconds a reload of theirs is shown taking: as long as yours with rounds left)
const TINT = num('matetint', 0.5); // (how much of the light its clothes give back: at 0.85 its vest was a white shape in your torch)

export async function createMates({ world, vm, audio, camera, exposure = () => 40 }) {
  const loader = new GLTFLoader();
  let file = null;
  try {
    const [gltf, info] = await Promise.all([loader.loadAsync('./people/mate.glb'), fetch('./people/mate.json').then((r) => r.json())]);
    file = { gltf, info };
  } catch {
    file = null; // (no figure in this build: the others are their torches and nothing more)
  }
  const radiance = vm.radiance, shells = vm.shells;
  const sunDir = world.sunDir.clone().normalize();
  const sunFull = world.light.sunCol.clone().multiplyScalar(1 / Math.max(0.2, sunDir.y));
  const dull = new THREE.DataTexture(new Uint8Array([217, 217, 217, 255]), 1, 1);
  dull.needsUpdate = true;
  const DIRS = [];
  for (let i = 0; i < 26; i++) {
    const y = 1 - (2 * (i + 0.5)) / 26, r = Math.sqrt(1 - y * y);
    DIRS.push(new THREE.Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r));
  }
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const flashMap = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.3, 'rgba(255,220,150,0.7)');
    r.addColorStop(1, 'rgba(255,160,60,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  // (a lamp looked into: a small hard middle and a long faint skirt round it)
  const glareMap = (() => {
    // (worked out and kept as half-floats: drawn on a canvas its faint skirt came out in rings, having only a dozen
    // steps of grey to fall through)
    const N = 128, data = new Uint16Array(N * N * 4);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const r = Math.hypot(i + 0.5 - N / 2, j + 0.5 - N / 2) / (N / 2);
        const a = (1 / (1 + (r / 0.045) ** 2)) * (1 - THREE.MathUtils.smoothstep(r, 0.55, 1));
        const o = (j * N + i) * 4;
        data[o] = data[o + 1] = data[o + 2] = THREE.DataUtils.toHalfFloat(1);
        data[o + 3] = THREE.DataUtils.toHalfFloat(a);
      }
    }
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  })();
  const blobMap = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,0.6)');
    r.addColorStop(0.55, 'rgba(0,0,0,0.28)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const v = new THREE.Vector3(), w = new THREE.Vector3(), L = new THREE.Vector3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const mates = { ready: !!file, list: new Set() };

  /** A figure for one of the others. `mate` is coop.js's: { pos, yaw, pitch, flags, down ... }. */
  mates.make = (mate) => {
    const group = new THREE.Group();
    const fig = { group, muzzle: new THREE.Vector3(), aim: new THREE.Vector3(0, 0, -1), power: 0, flash: 0 };
    let model = null, mixer = null, acts = {}, nowClip = null, hand = null, spine = [], hips = null, spineKept = null, hold = null;
    const amb = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3(0.002, 0.002, 0.002)), ambTo = amb.map((a) => a.clone());
    const uSun = { value: new THREE.Vector3() };
    let sunNow = 0, sunTo = 0, since = rand(0, 0.2);
    if (file) {
      model = SkeletonUtils.clone(file.gltf.scene);
      group.add(model);
      model.traverse((o) => {
        if (!o.isMesh) return;
        const old = o.material;
        if (old.map) old.map.anisotropy = 8;
        o.material = new THREE.ShaderMaterial({
          glslVersion: THREE.GLSL3, vertexShader: PEOPLE_SHADER.vertexShader, fragmentShader: PEOPLE_SHADER.fragmentShader, side: THREE.DoubleSide,
          defines: mates.defines ? { ...mates.defines } : {},
          uniforms: {
            ...world.flash, ...(mates.more ?? {}),
            tBase: { value: old.map }, tNormal: { value: old.normalMap ?? old.map }, uRelief: { value: old.normalMap ? 0.9 : 0 },
            uCut: { value: old.alphaTest > 0 || old.transparent ? 0.45 : 0 },
            uAmb: { value: amb }, uSun, uSunDir: { value: sunDir }, uColour: { value: 0.8 }, uTint: { value: new THREE.Vector3().setScalar(TINT) },
            tRough: { value: dull }, uShine: { value: 0.6 },
          },
        });
        o.frustumCulled = false;
      });
      mixer = new THREE.AnimationMixer(model);
      for (const clip of file.gltf.animations) {
        acts[clip.name] = mixer.clipAction(clip);
        if (['kneel', 'stand', 'down'].includes(clip.name)) {
          acts[clip.name].setLoop(THREE.LoopOnce, 1);
          acts[clip.name].clampWhenFinished = true;
        }
      }
      hand = model.getObjectByName(file.info.hand ?? 'mixamorigRightHand');
      hips = model.getObjectByName('mixamorigHips');
      spine = ['mixamorigSpine', 'mixamorigSpine1', 'mixamorigSpine2'].map((n) => model.getObjectByName(n)).filter(Boolean);
      spineKept = keep(spine);
    }
    const play = (name, fade = 0.2, scale = 1, again = false) => {
      const next = acts[name];
      if (!next) return;
      next.timeScale = scale;
      if (nowClip === name) {
        if (again) next.reset().play();
        return;
      }
      next.reset().setEffectiveWeight(1).fadeIn(fade).play();
      if (scale < 0) next.time = next.getClip().duration; // (run backwards: from its end)
      if (nowClip && acts[nowClip]) acts[nowClip].fadeOut(fade);
      nowClip = name;
    };
    // the pistol (the one you hold, by itself), and what a round of theirs flashes
    const gun = vm.pistol?.() ?? null;
    if (gun) world.scene.add(gun);
    fig.gun = gun;
    // (and a second magazine, for the hand that brings one in a reload: the pistol again, nothing of it shown but that)
    let spare = null;
    if (gun && model) {
      spare = vm.pistol();
      const shown = new Set();
      spare.getObjectByName('mag')?.traverse((o) => shown.add(o));
      spare.traverse((o) => {
        if (o.isMesh && !shown.has(o)) o.visible = false;
      });
      spare.visible = false;
      world.scene.add(spare);
    }
    if (model) hold = createHold({ model, gun, mag: gun?.getObjectByName('mag') ?? null, spare });
    fig.hold = hold;
    fig.spare = spare;
    let shotT = null, reloadT = null, wasLoading = false;
    const gf = new THREE.Vector3(), gu = new THREE.Vector3(), turned = new THREE.Matrix4(), ZERO = new THREE.Vector3();
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashMap, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffffff }));
    flash.layers.set(1);
    flash.visible = false;
    flash.scale.setScalar(0.22);
    // their torch, looked into: a glare where it is, the brighter the more it points at your camera
    const glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glareMap, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, color: 0xffffff }));
    glare.layers.set(1);
    glare.visible = false;
    glare.renderOrder = 5;
    world.scene.add(glare);
    let glareNow = 0, glareSeen = 0;
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), new THREE.MeshBasicMaterial({ map: blobMap, transparent: true, depthWrite: false, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    blob.rotation.x = -Math.PI / 2;
    blob.layers.set(1);
    blob.renderOrder = 2;
    world.scene.add(group, flash, blob);
    mates.list.add(fig);

    const relight = (first) => {
      v.copy(group.position);
      v.y += 1.1;
      const sums = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3()), wts = new Float32Array(6);
      for (const d of DIRS) {
        L.copy(radiance(v, d));
        const ws = [Math.max(d.x, 0), Math.max(-d.x, 0), Math.max(d.y, 0), Math.max(-d.y, 0), Math.max(d.z, 0), Math.max(-d.z, 0)];
        for (let i = 0; i < 6; i++) {
          sums[i].addScaledVector(L, ws[i] * ws[i]);
          wts[i] += ws[i] * ws[i];
        }
      }
      for (let i = 0; i < 6; i++) {
        ambTo[i].copy(sums[i]).multiplyScalar(1 / Math.max(wts[i], 1e-4));
        if (first) amb[i].copy(ambTo[i]);
      }
      ray.set(v, sunDir);
      ray.far = 60;
      sunTo = ray.intersectObjects(shells, false).length === 0 ? 1 : 0;
      if (first) sunNow = sunTo;
    };

    const last = new THREE.Vector3(0, -99, 0), vel = new THREE.Vector3();
    let seen = false, wasDown = false, kneeling = false, stepAt = 0, yaw = 0;
    fig.update = (dt, m) => {
      const shown = !m.quiet && m.live;
      group.visible = blob.visible = shown;
      if (!shown) {
        fig.power = 0;
        flash.visible = glare.visible = false;
        if (gun) gun.visible = false;
        hold?.drop();
        return;
      }
      // where it is, and how fast it is going which way
      if (!seen || last.distanceTo(m.pos) > 3) {
        seen = true;
        last.copy(m.pos);
        vel.set(0, 0, 0);
        yaw = m.yaw;
        relight(true);
      }
      if (dt > 1e-5) vel.lerp(v.copy(m.pos).sub(last).multiplyScalar(1 / dt), Math.min(1, dt * 10));
      last.copy(m.pos);
      let turn = m.yaw - yaw;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      yaw += turn * Math.min(1, dt * 14);
      group.position.copy(m.pos);
      group.rotation.y = yaw + Math.PI; // (the figure faces +Z as it stands in its file; a player looks along -Z)
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const ahead = vel.x * fx + vel.z * fz, side = vel.x * -fz + vel.z * fx, speed = Math.hypot(vel.x, vel.z);
      const down = m.down, raising = !!(m.flags & 32);
      if (mixer) {
        const clips = file.info.clips ?? {};
        const rate = (name, s) => THREE.MathUtils.clamp(s / Math.max(0.3, clips[name]?.speed ?? 1.5), 0.5, 1.8);
        if (down) {
          if (!wasDown) play('down', 0.12, 1.1, true);
        } else if (raising) {
          if (!kneeling) play('kneel', 0.15, 1.3, true);
          else if (nowClip === 'kneel' && !acts.kneel.isRunning()) play('kneelIdle', 0.2);
        } else if (kneeling) play('stand', 0.15, 1.4, true);
        else if (nowClip === 'stand' && acts.stand.isRunning()) {
          // (getting to its feet)
        } else if (speed < 0.35) play('idle', wasDown ? 0.7 : 0.25);
        else if (Math.abs(side) > Math.abs(ahead) * 1.2) {
          // (sideways: the recording goes one way; the other way it is run backwards)
          const way = (file.info.strafe ?? 'left') === 'left' ? -1 : 1;
          play('strafe', 0.2, (Math.sign(side) === way ? 1 : -1) * rate('strafe', speed));
          acts.strafe.timeScale = (Math.sign(side) === way ? 1 : -1) * rate('strafe', speed);
        } else {
          const name = ahead < 0 ? (speed > 2.6 ? 'runBack' : 'walkBack') : speed > 2.6 ? 'run' : 'walk';
          play(name, 0.2, rate(name, speed));
          acts[name].timeScale = rate(name, speed);
        }
        wasDown = down;
        kneeling = raising && !down;
        mixer.update(dt);
        // its trunk bends to where it looks: a third of the way at each of three joints of its back, about its own side
        spineKept.fresh();
        if (!down && spine.length) {
          const bend = THREE.MathUtils.clamp(m.pitch, -1.1, 1.1) / spine.length;
          w.set(Math.cos(yaw), 0, -Math.sin(yaw)); // (its right, in the world)
          for (const bone of spine) {
            bone.parent.updateWorldMatrix(true, false);
            bone.parent.getWorldQuaternion(pq);
            q.setFromAxisAngle(v.copy(w).applyQuaternion(pq.invert()), bend);
            bone.quaternion.premultiply(q);
          }
        }
        spineKept.done();
        // its feet, heard from where it is: twice a turn of whatever it is walking by
        if (speed > 0.5 && !down && acts[nowClip]) {
          const a = acts[nowClip], at = Math.floor((a.time / a.getClip().duration) * 2);
          if (at !== stepAt) audio.at?.('hard', m.pos.x, m.pos.y + 0.05, m.pos.z, Math.min(0.9, 0.25 + 0.12 * speed), { rate: rand(0.93, 1.05), ref: 2.2 });
          stepAt = at;
        }
        model.updateMatrixWorld(true);
      }
      // The pistol. Where they point it is theirs to say (it is where their rounds go and their torch shines), and it
      // is held pointing exactly there, in both hands: matehold.js.
      const cp = Math.cos(m.pitch), sp = Math.sin(m.pitch);
      fig.aim.set(fx * cp, sp, fz * cp);
      if (shotT !== null && (shotT += dt) > 0.5) shotT = null;
      const loading = !!(m.flags & 8) && !down;
      if (loading && !wasLoading) reloadT = 0;
      else if (reloadT !== null && ((reloadT += dt) >= RELOAD || (!loading && reloadT < RELOAD - 0.6))) reloadT = null; // (done, or cut short)
      wasLoading = loading;
      if (hold?.ok && !down) {
        hold.update({ aim: fig.aim, aiming: !!(m.flags & 1), shot: shotT, reload: reloadT, dt });
        v.copy(hold.at);
        gf.copy(hold.forward);
        if (gun) gun.visible = true;
      } else {
        // (on the floor with them: where it fell from their hand, lying on its side, pointing the way they faced. Or no
        // figure at all in this build: where a pistol would be held.)
        hold?.drop();
        reloadT = null;
        if (hand) hand.getWorldPosition(v);
        else v.copy(m.pos).add(w.set(fx * 0.4, 1.25, fz * 0.4));
        if (down) {
          v.y = m.pos.y + 0.04;
          fig.aim.set(fx, 0.02, fz).normalize();
        }
        gf.copy(fig.aim);
        gu.copy(UP);
        if (gun) {
          gun.visible = true;
          gun.position.copy(v);
          gun.quaternion.setFromRotationMatrix(turned.lookAt(ZERO, gf, gu));
          if (down) gun.rotateZ(Math.PI / 2);
        }
      }
      fig.muzzle.copy(v).addScaledVector(gf, 0.12);
      fig.power = m.flags & 2 ? 1 : 0;
      // (the glare: how squarely the torch points at the camera, and whether anything stands between)
      {
        w.copy(camera.position).sub(fig.muzzle);
        const far = w.length();
        const square = far > 0.2 ? w.multiplyScalar(1 / far).dot(fig.aim) : 0;
        let want = fig.power * THREE.MathUtils.smoothstep(square, 0.82, 0.995);
        if (want > 0.01) {
          if ((glareSeen -= dt) <= 0) {
            glareSeen = 0.08;
            ray.set(fig.muzzle, w);
            ray.far = Math.max(0.05, far - 0.2);
            glare.userData.hid = ray.intersectObjects(shells, false).length > 0;
          }
          if (glare.userData.hid) want = 0;
        }
        glareNow += (want - glareNow) * Math.min(1, dt * 18);
        glare.visible = glareNow > 0.01;
        if (glare.visible) {
          glare.position.copy(fig.muzzle);
          // (as big across the picture at any distance, a little bigger near; and bright by what the camera is set to,
          // so that its middle is always burnt out and its skirt always there)
          glare.scale.setScalar((0.45 + 1.0 * glareNow) * (0.45 + far * 0.22));
          const lum = ((1.5 + 9 * glareNow * glareNow) / Math.max(1, exposure())) * 1.0;
          glare.material.color.setRGB(lum, lum * 0.97, lum * 0.9);
        }
      }
      // a round's flash at the muzzle, for a twentieth of a second
      if (fig.flash > 0) {
        fig.flash -= dt;
        flash.visible = fig.flash > 0;
        flash.position.copy(fig.muzzle).addScaledVector(fig.aim, 0.06);
      }
      // what light the place gives it where it stands, looked at afresh a few times a second
      if ((since -= dt) <= 0) {
        since = 0.25;
        relight(false);
      }
      const k = 1 - Math.exp(-dt * 6);
      for (let i = 0; i < 6; i++) amb[i].lerp(ambTo[i], k);
      sunNow += (sunTo - sunNow) * k;
      uSun.value.copy(sunFull).multiplyScalar(sunNow);
      if (hips) {
        hips.getWorldPosition(w);
        blob.position.set(w.x, m.pos.y + 0.012, w.z);
      } else blob.position.set(m.pos.x, m.pos.y + 0.012, m.pos.z);
    };
    fig.fired = () => {
      fig.flash = 0.05;
      shotT = 0;
      flash.material.color.setRGB(3, 2.2, 1.2);
      flash.material.rotation = rand(0, 6.283);
      flash.scale.setScalar(rand(0.16, 0.3));
    };
    fig.dispose = () => {
      mates.list.delete(fig);
      world.scene.remove(group, flash, blob, glare);
      if (gun) world.scene.remove(gun);
      if (spare) world.scene.remove(spare);
    };
    return fig;
  };
  return mates;
}
