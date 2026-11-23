// The course: steel and cardboard set up through the building, and the run against the clock.
//
// The targets are part of the bake (tools/build_scene.py): their stands are lit and shadowed with the place. What a
// shot is counted on is a piece of its own, and answers a hit the way the real thing does:
//   plate   bolted to its post: it rings, and the bullet leaves a grey splash where the paint was
//   swing   a gong on two chains: it rings longer and swings, from wherever on it the bullet struck
//   fall    a popper, or a plate of the rack: it goes over backwards about its hinge and stays down
//   paper   cardboard: the bullet goes through and on into the wall behind; two holes and it is done
import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { MOVING } from './world.js';

const rand = (a, b) => a + Math.random() * (b - a);
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// What a bullet leaves on painted steel: it bursts flat against the plate and sprays out along it. Bare metal where
// it struck, a ragged ring where the paint has gone, and grey streaks of lead thrown outward.
function splashMap(rnd) {
  return canvasTexture(128, (g, s) => {
    const h = s / 2;
    const R = (a, b) => a + rnd() * (b - a);
    // paint flaked off round the strike: an uneven patch of primer and bare steel
    g.beginPath();
    for (let i = 0; i <= 30; i++) {
      const a = (i / 30) * 6.283;
      const r = h * (0.3 + 0.16 * Math.abs(Math.sin(a * 2.7 + R(0, 1))) + R(-0.04, 0.04));
      g[i ? 'lineTo' : 'moveTo'](h + Math.cos(a) * r, h + Math.sin(a) * r);
    }
    g.closePath();
    g.fillStyle = 'rgba(54,54,58,0.86)';
    g.fill();
    // lead, sprayed outward in streaks
    for (let i = 0; i < 46; i++) {
      const a = R(0, 6.283);
      const r0 = h * R(0.12, 0.3);
      const r1 = h * R(0.4, 0.95);
      g.strokeStyle = `rgba(${Math.floor(R(34, 84))},${Math.floor(R(34, 84))},${Math.floor(R(38, 90))},${R(0.2, 0.6)})`;
      g.lineWidth = R(0.5, 2.2);
      g.beginPath();
      g.moveTo(h + Math.cos(a) * r0, h + Math.sin(a) * r0);
      g.lineTo(h + Math.cos(a + R(-0.05, 0.05)) * r1, h + Math.sin(a + R(-0.05, 0.05)) * r1);
      g.stroke();
    }
    for (let i = 0; i < 70; i++) {
      const a = R(0, 6.283);
      const r = h * R(0.3, 0.98);
      g.fillStyle = `rgba(44,44,48,${R(0.2, 0.6)})`;
      g.fillRect(h + Math.cos(a) * r, h + Math.sin(a) * r, R(0.6, 2), R(0.6, 2));
    }
    // the strike itself: a shallow dish of clean, darker metal with a bright rim on one side
    const dish = g.createRadialGradient(h, h, 0, h, h, h * 0.2);
    dish.addColorStop(0, 'rgba(30,30,34,0.97)');
    dish.addColorStop(0.7, 'rgba(48,48,52,0.92)');
    dish.addColorStop(1, 'rgba(70,70,74,0)');
    g.fillStyle = dish;
    g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(150,150,156,0.6)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(h, h, h * 0.15, R(0, 6.283), R(0, 6.283) + 2.2);
    g.stroke();
  });
}
// What it leaves in cardboard: a hole a little smaller than the bullet, the board's paper torn and lifted round it.
function tearMap(rnd, back) {
  return canvasTexture(64, (g, s) => {
    const h = s / 2;
    const R = (a, b) => a + rnd() * (b - a);
    g.beginPath();
    for (let i = 0; i <= 22; i++) {
      const a = (i / 22) * 6.283;
      const r = h * (back ? 0.55 : 0.4) * (0.7 + 0.3 * Math.abs(Math.sin(a * (back ? 2.5 : 3.5) + R(0, 2))) + R(-0.05, 0.05));
      g[i ? 'lineTo' : 'moveTo'](h + Math.cos(a) * r, h + Math.sin(a) * r);
    }
    g.closePath();
    g.fillStyle = back ? 'rgba(225,205,170,0.8)' : 'rgba(205,185,150,0.6)'; // (the board's pale inside, shown where its face has torn)
    g.fill();
    if (back) {
      // petals pushed out round the exit
      for (let i = 0; i < 5; i++) {
        const a = R(0, 6.283);
        g.fillStyle = 'rgba(70,52,34,0.45)';
        g.beginPath();
        g.moveTo(h + Math.cos(a) * h * 0.18, h + Math.sin(a) * h * 0.18);
        g.lineTo(h + Math.cos(a - 0.3) * h * 0.5, h + Math.sin(a - 0.3) * h * 0.5);
        g.lineTo(h + Math.cos(a + 0.3) * h * 0.5, h + Math.sin(a + 0.3) * h * 0.5);
        g.closePath();
        g.fill();
      }
    }
    const hole = g.createRadialGradient(h, h, 0, h, h, h * 0.24);
    hole.addColorStop(0, 'rgba(0,0,0,1)');
    hole.addColorStop(0.8, 'rgba(6,5,4,1)');
    hole.addColorStop(1, 'rgba(30,22,14,0)');
    g.fillStyle = hole;
    g.fillRect(0, 0, s, s);
  });
}

export function createTargets({ world, audio }) {
  if (!world.targets) return null;
  const { root, list } = world.targets;
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    // (copies of one target come out of the file sharing one list of triangles, and the tree puts that list in its
    // own order: each gets a list to itself)
    if (o.geometry.index) o.geometry.setIndex(o.geometry.index.clone());
    o.geometry.boundsTree = new MeshBVH(o.geometry);
    o.raycast = acceleratedRaycast;
    meshes.push(o);
  });
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const rnd = seeded(4417);
  const R = (a, b) => a + rnd() * (b - a);

  // ---- the light on a piece: what was baked on it, read at the corners of the face that was struck ----
  const tmp = new THREE.Vector3();
  const vertScale = world.meta.vertScale;
  const lightAt = (h, out = new THREE.Vector3()) => {
    const c = h.object.geometry.attributes.color;
    if (!c || !h.face) return out.set(0.01, 0.01, 0.01);
    out.set(0, 0, 0);
    for (const i of [h.face.a, h.face.b, h.face.c]) {
      // (stored as a square root)
      out.x += c.getX(i) ** 2;
      out.y += c.getY(i) ** 2;
      out.z += c.getZ(i) ** 2;
    }
    return out.multiplyScalar(vertScale / 3);
  };

  // ---- marks ----
  const markGeo = new THREE.PlaneGeometry(1, 1);
  const markMaterial = (map) =>
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      uniforms: { ...world.flash, tMap: { value: map }, uLight: { value: new THREE.Vector3(0.02, 0.02, 0.02) }, uFade: { value: 1 } },
      vertexShader: /* glsl */ `
        out vec2 vUv; out vec3 vW;
        void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tMap; uniform vec3 uLight; uniform float uFade;
        in vec2 vUv; in vec3 vW;
        ${MOVING}
        layout(location = 0) out vec4 outC;
        void main() {
          vec4 t = texture(tMap, vUv);
          outC = vec4(t.rgb * (uLight + movingGlow(vW)), t.a * uFade);
        }`,
    });
  const splashes = [0, 1, 2, 3, 4].map(() => splashMap(rnd));
  const tears = [0, 1, 2].map(() => tearMap(rnd, false));
  const exits = [0, 1].map(() => tearMap(rnd, true));
  const Z = new THREE.Vector3(0, 0, 1);
  const q = new THREE.Quaternion();
  const nl = new THREE.Vector3();
  /** A mark fixed to a piece (so it goes with it when the piece moves): at world `point`, facing world `normal`. */
  function mark(piece, map, point, normal, size, light, fade = 1, old = false) {
    const m = new THREE.Mesh(markGeo, markMaterial(map));
    m.material.uniforms.uLight.value.copy(light);
    m.material.uniforms.uFade.value = fade;
    const node = piece.node;
    node.updateMatrixWorld(true);
    m.position.copy(point).addScaledVector(normal, 0.0015);
    node.worldToLocal(m.position);
    nl.copy(normal).applyQuaternion(node.getWorldQuaternion(q).invert());
    m.quaternion.setFromUnitVectors(Z, nl);
    m.rotateZ(rand(0, 6.283));
    m.scale.setScalar(size);
    m.layers.set(1);
    m.renderOrder = 5;
    m.userData.old = old;
    node.add(m);
    piece.marks.push(m);
    return m;
  }

  // ---- the pieces ----
  const pieces = [];
  const byMesh = new Map();
  list.forEach((t, ti) => {
    const ahead = new THREE.Vector3().fromArray(t.ahead);
    const axis = new THREE.Vector3().fromArray(t.axis);
    for (const info of t.parts) {
      const node = root.getObjectByName(info.node);
      if (!node) continue;
      const steel = info.role !== 'paper';
      const piece = {
        target: ti, kind: t.kind, role: info.role, node, ahead, axis, steel,
        mid: new THREE.Vector3().fromArray(info.mid),
        size: info.size,
        pivot: info.pivot ? new THREE.Vector3().fromArray(info.pivot) : null,
        limit: THREE.MathUtils.degToRad(info.fall || 0),
        lean: t.kind === 'popper' ? 0.26 : 0, // (a popper stands leaning toward whoever shoots it)
        angle: 0, vel: 0, state: 'up', hits: 0, done: false, marks: [],
        need: info.role === 'paper' ? 2 : 1,
        // every plate has its own note: the smaller, the higher
        note: (620 / Math.max(0.25, info.size)) * R(0.94, 1.06),
      };
      node.traverse((o) => {
        if (!o.isMesh) return;
        byMesh.set(o, piece);
        if (piece.pivot && o.material.uniforms?.uLocal) {
          // its surface's patches of wear stay on it as it moves
          o.material.uniforms.uLocal.value = 1;
          o.material.uniforms.uPivot.value.copy(piece.pivot);
        }
      });
      pieces.push(piece);
    }
  });
  // Round plates carry a painted bullseye (drawn by their own material: see uBull in world.js). Where the disc is and
  // how big, read from the plate itself: the corners of it that face the shooter.
  {
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3();
    const v = new THREE.Vector3();
    const nv = new THREE.Vector3();
    for (const p of pieces) {
      if (!['steel10', 'rack', 'gong'].includes(p.kind)) continue;
      side.crossVectors(up, p.ahead).normalize();
      let s0 = 1e9, s1 = -1e9, u0 = 1e9, u1 = -1e9, d = 0, n = 0;
      const mesh = p.node;
      const pos = mesh.geometry.attributes.position;
      const nor = mesh.geometry.attributes.normal;
      for (let i = 0; i < pos.count; i++) {
        if (nv.fromBufferAttribute(nor, i).dot(p.ahead) < 0.9) continue;
        v.fromBufferAttribute(pos, i).add(mesh.position); // (where it stands: a moving piece's own corners are measured from its hinge)
        const s = v.dot(side);
        s0 = Math.min(s0, s); s1 = Math.max(s1, s);
        u0 = Math.min(u0, v.y); u1 = Math.max(u1, v.y);
        d += v.dot(p.ahead);
        n++;
      }
      if (!n) continue;
      const r = (s1 - s0) / 2;
      // (a rack's plate is a disc on a foot, a gong a disc with ears: the disc is at the top of the one and the bottom of the other)
      const centre = new THREE.Vector3().addScaledVector(side, (s0 + s1) / 2).addScaledVector(p.ahead, d / n);
      centre.y = p.kind === 'rack' ? u1 - r : u0 + r;
      mesh.material.uniforms.uBull.value.set(centre.x, centre.y, centre.z, r);
      mesh.material.uniforms.uBullN.value.copy(p.ahead);
      p.disc = { centre, r };
    }
  }
  // Steel that has been shot for months: old strikes, most of them near the middle, the paint there mostly gone.
  const from = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  for (const p of pieces) {
    if (!p.steel) continue;
    side.crossVectors(up, p.ahead).normalize();
    const reach = p.size * 0.24;
    const want = Math.round(R(9, 16) * (p.kind === 'gong' ? 2.4 : p.kind === 'rack' ? 0.6 : 1));
    for (let i = 0, tries = 0; i < want && tries < 120; tries++) {
      from.copy(p.mid).addScaledVector(side, gauss() * reach).addScaledVector(up, gauss() * reach).addScaledVector(p.ahead, 0.4);
      ray.set(from, tmp.copy(p.ahead).negate());
      ray.far = 1;
      const h = ray.intersectObject(p.node, true)[0];
      if (!h) continue;
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (n.dot(p.ahead) < 0.5) continue;
      mark(p, splashes[Math.floor(rnd() * splashes.length)], h.point, n, R(0.045, 0.1), lightAt(h).multiplyScalar(0.9), R(0.6, 1), true);
      i++;
    }
  }

  // ---- the run ----
  const total = pieces.length;
  const run = { state: 'free', clock: 0, wait: 0, shots: 0, done: 0, total, time: null, best: null };
  try {
    const b = Number(localStorage.getItem('stairwell.stage1'));
    if (b > 0) run.best = b;
  } catch {}
  const finish = () => {
    run.state = 'clear';
    run.time = run.clock;
    if (!run.best || run.time < run.best) {
      run.best = run.time;
      try {
        localStorage.setItem('stairwell.stage1', String(run.time));
      } catch {}
    }
  };
  const count = (p) => {
    if (p.done) return;
    p.done = true;
    run.done++;
    if (run.done === total && run.state === 'running') finish();
  };

  const out = { pieces, run, meshes };
  /** A round has been fired (it starts the clock, if nothing else has). */
  out.shot = () => {
    if (run.state === 'free' && run.done < total) {
      run.state = 'running';
      run.clock = 0;
      run.shots = 0;
    }
    if (run.state === 'running') run.shots++;
  };
  /** Everything stood back up and wiped; then a wait of uncertain length, and the timer's beep starts the clock. */
  out.restart = (beep = true) => {
    for (const p of pieces) {
      p.angle = p.vel = p.hits = 0;
      p.state = 'up';
      p.done = false;
      p.node.quaternion.identity();
      p.marks = p.marks.filter((m) => {
        if (m.userData.old) return true;
        p.node.remove(m);
        m.material.dispose();
        return false;
      });
    }
    Object.assign(run, { done: 0, shots: 0, clock: 0, time: null, state: beep ? 'standby' : 'free', wait: rand(1.6, 3.4) });
  };

  /**
   * Where a round from `origin` along `dir` meets the course before `far`. Returns what it struck, nearest first:
   * { point, normal, distance, stop, steel, light } — a round stops at steel and at a stand, and goes on through cardboard.
   */
  out.strike = (origin, dir, far) => {
    ray.set(origin, dir);
    ray.far = far;
    const hits = ray.intersectObjects(meshes, false);
    const struck = [];
    for (const h of hits) {
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (n.dot(dir) > 0) n.negate();
      const p = byMesh.get(h.object);
      const light = lightAt(h);
      const late = h.distance / 340;
      if (!p) {
        // a post or a foot: the round is spent in it
        struck.push({ point: h.point, normal: n, distance: h.distance, stop: true, steel: false, stand: true, light });
        audio?.at('chip', h.point.x, h.point.y, h.point.z, 0.35, { when: late, rate: rand(1.3, 1.7) });
        break;
      }
      p.hits++;
      if (p.steel) {
        mark(p, splashes[Math.floor(Math.random() * splashes.length)], h.point, n, rand(0.045, 0.075), light);
        // how hard it turns the piece: a strike far from the hinge turns it more
        if (p.pivot) {
          const arm = tmp.copy(h.point).sub(p.pivot).cross(dir).dot(p.axis);
          if (p.role === 'fall' && p.state === 'up') {
            p.state = 'falling';
            p.vel = Math.max(3.2, 9 * Math.abs(arm) / Math.max(0.2, p.size));
          } else if (p.role === 'swing') p.vel += THREE.MathUtils.clamp(arm * 1.9, -1.1, 1.1); // (a pistol round moves a heavy plate a hand's breadth, no more)
        }
        const hang = p.role === 'swing' ? 1.7 : p.role === 'fall' ? 0.22 : 0.45; // (a plate on chains rings on; a falling one is damped at once)
        audio?.at('steel', h.point.x, h.point.y, h.point.z, 0.5, { when: late, rate: THREE.MathUtils.clamp(p.note / 1500, 0.6, 1.5) });
        audio?.ring?.(h.point.x, h.point.y, h.point.z, p.note, hang, p.role === 'swing' ? 0.3 : 0.22, late);
        count(p);
        struck.push({ point: h.point, normal: n, distance: h.distance, stop: true, steel: true, light });
        break;
      }
      // cardboard: in at the front, out at the back, and on
      mark(p, tears[Math.floor(Math.random() * tears.length)], h.point, n, rand(0.02, 0.026), light);
      mark(p, exits[Math.floor(Math.random() * exits.length)], tmp.copy(h.point).addScaledVector(n, -0.006).clone(), n.clone().negate(), rand(0.026, 0.034), light.clone().multiplyScalar(0.8));
      audio?.at('chip', h.point.x, h.point.y, h.point.z, 0.16, { when: late, rate: rand(1.9, 2.3) });
      if (p.hits >= p.need) count(p);
      struck.push({ point: h.point, normal: n, distance: h.distance, stop: false, steel: false, light });
    }
    return struck;
  };

  out.update = (dt) => {
    if (run.state === 'standby') {
      run.wait -= dt;
      if (run.wait <= 0) {
        audio?.beep?.();
        run.state = 'running';
        run.clock = 0;
      }
    } else if (run.state === 'running') run.clock += dt;
    for (const p of pieces) {
      if (!p.pivot) continue;
      if (p.role === 'swing') {
        if (Math.abs(p.vel) < 1e-4 && Math.abs(p.angle) < 1e-4) continue;
        // a pendulum, losing a little each swing
        const steps = Math.max(1, Math.ceil(dt / 0.008));
        for (let i = 0; i < steps; i++) {
          const h = dt / steps;
          p.vel += (-(9.8 / Math.max(0.3, p.size * 0.62)) * Math.sin(p.angle) - 0.55 * p.vel) * h;
          p.angle += p.vel * h;
        }
        if (Math.abs(p.vel) < 0.003 && Math.abs(p.angle) < 0.0015) p.vel = p.angle = 0;
      } else if (p.state === 'falling') {
        const pull = (1.5 * 9.8) / Math.max(0.2, p.size * 0.85);
        p.vel += pull * Math.sin(p.angle - p.lean) * dt;
        p.angle += p.vel * dt;
        if (p.angle >= p.limit) {
          p.angle = p.limit;
          const w = p.node.getWorldPosition(tmp);
          if (Math.abs(p.vel) > 1.2) {
            audio?.at('clang', w.x, w.y, w.z, Math.min(0.8, 0.12 * Math.abs(p.vel)) * (p.kind === 'popper' ? 1 : 0.55), { rate: p.kind === 'popper' ? rand(1.0, 1.15) : rand(1.5, 1.8) });
            p.vel *= -0.28;
          } else {
            p.vel = 0;
            p.state = 'down';
          }
        } else if (p.angle < 0) {
          // (it was not struck hard enough to go over, and has come back against its stop)
          p.angle = 0;
          p.vel = Math.abs(p.vel) * 0.3 + 2.5;
        }
      } else continue;
      p.node.quaternion.setFromAxisAngle(p.axis, p.angle);
    }
  };

  const two = (n) => String(Math.floor(n)).padStart(2, '0');
  const secs = (t) => `${two(t / 60)}:${two(t % 60)}.${two((t * 100) % 100)}`;
  /** The line the camera burns in under its own. */
  out.line = () => {
    if (run.state === 'standby') return 'STAND BY';
    if (run.state === 'clear') return `CLEAR ${secs(run.time)} · ${run.shots} RDS${run.best ? ` · BEST ${secs(run.best)}` : ''}`;
    if (run.state === 'running') return `${run.done}/${total} · ${secs(run.clock)}`;
    return `${run.done}/${total}`;
  };
  return out;
}
