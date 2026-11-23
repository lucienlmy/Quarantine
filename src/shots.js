// What a shot leaves: the flash (which for a frame or two lights whatever is near, since the place's own light is baked
// and cannot), the hole where the bullet went into the plaster and the dust it knocked out, and the spent case that
// flies off to the right, lands and lies there. Each is lit by reading the baked light where it is, as the gun is.
import * as THREE from 'three';
import { blood } from './blood.js';
import { MOVING } from './world.js';

const rand = (a, b) => a + Math.random() * (b - a);

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export function createShots({ world, rig, audio, shells, radiance, materials, targets }) {
  const scene = world.scene;
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;

  // ---- the flash ----
  // No two flashes are alike: a ragged burst of burning gas, lopsided, some shots big and some hardly there. Six are
  // drawn here, each from a few off-centre blooms and uneven tongues, and one is picked, turned and stretched per shot.
  const flashMaps = [0, 1, 2, 3, 4, 5].map(() =>
    canvasTexture(128, (g, s) => {
      const h = s / 2;
      g.globalCompositeOperation = 'lighter';
      const blooms = 2 + Math.floor(rand(0, 3));
      for (let i = 0; i < blooms; i++) {
        const x = h + rand(-0.16, 0.16) * s * (i ? 1 : 0.3);
        const y = h + rand(-0.16, 0.16) * s * (i ? 1 : 0.3);
        const r = h * rand(0.28, 0.6) * (i ? 0.8 : 1);
        const bloom = g.createRadialGradient(x, y, 0, x, y, r);
        bloom.addColorStop(0, `rgba(255,255,255,${rand(0.7, 1)})`);
        bloom.addColorStop(0.3, 'rgba(255,225,160,0.6)');
        bloom.addColorStop(0.7, 'rgba(255,140,45,0.15)');
        bloom.addColorStop(1, 'rgba(255,90,20,0)');
        g.fillStyle = bloom;
        g.fillRect(0, 0, s, s);
      }
      const tongues = 3 + Math.floor(rand(0, 5));
      for (let i = 0; i < tongues; i++) {
        const a = rand(0, 6.283);
        const len = h * rand(0.35, 0.98);
        const w = rand(0.04, 0.2);
        const bend = rand(-0.25, 0.25);
        g.beginPath();
        g.moveTo(h, h);
        g.lineTo(h + Math.cos(a - w) * len * 0.45, h + Math.sin(a - w) * len * 0.45);
        g.lineTo(h + Math.cos(a + bend) * len, h + Math.sin(a + bend) * len);
        g.lineTo(h + Math.cos(a + w) * len * 0.5, h + Math.sin(a + w) * len * 0.5);
        g.closePath();
        g.fillStyle = `rgba(255,${Math.floor(rand(170, 225))},${Math.floor(rand(90, 150))},${rand(0.25, 0.6)})`;
        g.fill();
      }
    }),
  );
  const flashMap = flashMaps[0];
  const flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashMap, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  flashSprite.material.color.setRGB(5, 3.4, 1.6);
  flashSprite.visible = false;
  flashSprite.renderOrder = 10;
  flashSprite.layers.set(1);
  const flashLamp = new THREE.PointLight(0xffffff, 0, 0, 2); // the same flash, for the hands and gun
  flashLamp.color.setRGB(1, 0.78, 0.45, THREE.LinearSRGBColorSpace);
  scene.add(flashSprite, flashLamp);
  let flashAge = 9;
  const FLASH = 0.075; // (weak enough that it falls off across a room, even to a camera opened up for the dark)
  let flashNow = 1;
  const flashTint = new THREE.Vector3(1, 0.78, 0.45);
  const flashOff = new THREE.Vector3(); // how strong it is on a wall a metre off, against the building's own light

  // ---- holes ----
  const holeMap = canvasTexture(128, (g, s) => {
    const h = s / 2;
    // the crater: plaster broken off round the hole, pale where it is fresh, with an uneven edge
    for (const [reach, shade, alpha] of [[0.44, 150, 0.3], [0.33, 190, 0.65], [0.22, 225, 0.9]]) {
      g.beginPath();
      for (let i = 0; i <= 26; i++) {
        const a = (i / 26) * 6.283;
        const r = h * reach * (0.62 + 0.38 * Math.abs(Math.sin(a * 2.3 + reach * 20)) * rand(0.75, 1.05));
        g[i ? 'lineTo' : 'moveTo'](h + Math.cos(a) * r, h + Math.sin(a) * r);
      }
      g.closePath();
      g.fillStyle = `rgba(${shade},${shade},${shade},${alpha})`;
      g.fill();
    }
    // grit in it: broken plaster is not one flat tone
    for (let i = 0; i < 260; i++) {
      const a = rand(0, 6.283);
      const r = h * 0.36 * Math.sqrt(Math.random());
      const v = Math.floor(rand(90, 250));
      g.fillStyle = `rgba(${v},${v},${v},${rand(0.25, 0.7)})`;
      g.fillRect(h + Math.cos(a) * r, h + Math.sin(a) * r, rand(1, 3), rand(1, 3));
    }
    // the far lip of the crater in shadow
    const lip = g.createRadialGradient(h, h - h * 0.07, h * 0.05, h, h, h * 0.3);
    lip.addColorStop(0, 'rgba(0,0,0,0.5)');
    lip.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lip;
    g.fillRect(0, 0, s, s);
    // cracks running out of it
    g.strokeStyle = 'rgba(40,40,40,0.7)';
    for (let i = 0; i < 5; i++) {
      let a = rand(0, 6.283);
      let x = h + Math.cos(a) * h * 0.1;
      let y = h + Math.sin(a) * h * 0.1;
      g.lineWidth = rand(0.7, 1.6);
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        a += rand(-0.5, 0.5);
        x += Math.cos(a) * h * 0.11;
        y += Math.sin(a) * h * 0.11;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // and the hole itself
    const hole = g.createRadialGradient(h, h, 0, h, h, h * 0.13);
    hole.addColorStop(0, 'rgba(0,0,0,1)');
    hole.addColorStop(0.75, 'rgba(8,8,8,1)');
    hole.addColorStop(1, 'rgba(30,30,30,0)');
    g.fillStyle = hole;
    g.fillRect(0, 0, s, s);
  });
  const plane = new THREE.PlaneGeometry(1, 1);
  const holes = [];
  for (let i = 0; i < 64; i++) {
    const m = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: holeMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false }));
    m.visible = false;
    m.renderOrder = 4;
    m.layers.set(1);
    scene.add(m);
    holes.push(m);
  }
  let holeAt = 0;

  // ---- dust and chips ----
  const puffMap = canvasTexture(64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,0.9)');
    r.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });
  const bits = [];
  for (let i = 0; i < 110; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffMap, transparent: true, depthWrite: false, toneMapped: false }));
    s.visible = false;
    s.renderOrder = 6;
    s.layers.set(1);
    scene.add(s);
    bits.push({ s, v: new THREE.Vector3(), age: 0, life: 0, from: 0, to: 0, strength: 0, drag: 0, fall: 0 });
  }
  let bitAt = 0;
  const DUST = bits.length;
  const bit = () => bits[bitAt++ % DUST];
  // blood in the air (blood.js): clusters of drops thrown out of a struck body, and the burst where the round goes in.
  // They are kept with the dust, which is what moves and fades them.
  for (let i = 0; i < 46; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: i < 40 ? blood.spatters[i % blood.spatters.length] : blood.burst, transparent: true, depthWrite: false, toneMapped: false }));
    s.visible = false;
    s.renderOrder = 7;
    s.layers.set(1);
    scene.add(s);
    bits.push({ s, v: new THREE.Vector3(), age: 0, life: 0, from: 0, to: 0, strength: 0, drag: 0, fall: 0 });
  }
  let redAt = 0, burstAt = 0;
  const red = () => bits[DUST + (redAt++ % 40)];
  const burst = () => bits[DUST + 40 + (burstAt++ % 6)];

  // ---- spent cases ----
  const brass = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.38 });
  brass.color.setRGB(0.72, 0.5, 0.2, THREE.LinearSRGBColorSpace);
  materials.add(brass); // (it reflects the same room as the gun)
  const caseGeo = new THREE.CylinderGeometry(0.0049, 0.0049, 0.019, 8);
  const cases = [];
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(caseGeo, brass);
    m.visible = false;
    scene.add(m);
    cases.push({ m, v: new THREE.Vector3(), spin: new THREE.Vector3(), live: false, bounces: 0 });
  }
  let caseAt = 0;

  const L = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  // What a struck figure leaves on the wall or the floor behind it: spattered blood (blood.js), there to stay. It is
  // lit like everything here, by what the place gives where it lies and by the torch, and being wet it gives the
  // torch back: deep red in the beam, near black out of it.
  const DOWN = new THREE.Vector3(0, -1, 0);
  const UPWARD = new THREE.Vector3(0, 1, 0);
  const stains = Array.from({ length: 30 }, () => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        uniforms: { ...world.flash, tMap: { value: blood.spatters[0] }, uRoom: { value: new THREE.Vector3() } },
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
          uniform sampler2D tMap;
          uniform vec3 uRoom;
          in vec2 vUv; in vec3 vW; in vec3 vN;
          layout(location = 0) out vec4 outC;
          void main() {
            vec4 t = texture(tMap, vUv);
            if (t.a < 0.04) discard;
            vec3 n = normalize(vN);
            if (!gl_FrontFacing) n = -n;
            vec3 light = uRoom + movingLight(vW, n);
            vec3 V = normalize(cameraPosition - vW);
            vec3 wet = uTorchCol * gTorch * max(dot(n, gTorchL), 0.0) * 0.2 * pow(max(dot(n, normalize(gTorchL + V)), 0.0), 40.0);
            outC = vec4(t.rgb * 0.55 * light + wet, t.a * 0.95);
          }`,
      }),
    );
    m.visible = false;
    m.layers.set(1);
    m.frustumCulled = false;
    scene.add(m);
    return m;
  });
  let stainAt = 0;
  const room = new THREE.Vector3();
  const stain = (point, normal, size) => {
    const m = stains[stainAt++ % stains.length];
    m.position.copy(point).addScaledVector(normal, 0.004);
    m.quaternion.setFromUnitVectors(Z, normal);
    m.rotateZ(rand(0, 6.283));
    m.scale.setScalar(size);
    m.material.uniforms.tMap.value = blood.spatters[Math.floor(Math.random() * blood.spatters.length)];
    room.copy(radiance(tmp.copy(point).addScaledVector(normal, 0.04), tmp.clone().copy(normal).negate()));
    m.material.uniforms.uRoom.value.copy(room);
    m.visible = true;
    out.splats = (out.splats ?? 0) + 1;
  };
  /** How much of the torch falls on a spot (as the shaders work it out, without its shadows). */
  const toSpot = new THREE.Vector3();
  const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const torchOn = (spot) => {
    const u = world.flash;
    const power = u.uTorchCol.value.x;
    if (power <= 0) return 0;
    toSpot.copy(spot).sub(u.uTorchPos.value);
    const far2 = toSpot.lengthSq(), far = Math.sqrt(far2);
    const c = far > 1e-4 ? toSpot.dot(u.uTorchDir.value) / far : 1;
    if (c < 0.5) return 0;
    const off = Math.acos(Math.min(1, c));
    const beam = u.uTorchTrim.value.y * (1 - ease(0.2, 0.43, off)) + 0.9 * (1 - ease(0.07, 0.19, off));
    return ((power * beam) / (far2 + 0.02)) * Math.exp(-far / u.uTorchTrim.value.z);
  };
  const spinQ = new THREE.Quaternion();
  const out = { fired: 0, lastHit: null };

  /**
   * A round leaves `muzzle` along `dir`; `right` and `up` are the gun's own (for the case), `vel` the wearer's.
   * `given` (with others in the building): a round somebody else fired, shown here as their page says it went:
   * { body: what it met, or null }. It has no flash and no case of its own here, and tells nobody.
   */
  out.fire = (muzzle, dir, right, up, vel, given = null) => {
    const kept = given ? [out.lastBody, out.lastHit, out.lastStruck] : null;
    if (!given) {
    out.fired++;
    flashAge = 0;
    // this shot's own flash: which burst, how big, how hot, a little off the bore
    flashSprite.material.map = flashMaps[Math.floor(Math.random() * flashMaps.length)];
    flashSprite.material.rotation = rand(0, 6.283);
    const big = Math.random() < 0.25 ? rand(0.3, 0.55) : rand(0.75, 1.35);
    flashNow = big * rand(0.8, 1.2);
    flashSprite.scale.set(0.15 * big * rand(0.75, 1.3), 0.15 * big * rand(0.75, 1.3), 1);
    const hot = Math.random();
    flashTint.set(1, 0.68 + 0.2 * hot, 0.3 + 0.35 * hot);
    flashSprite.material.color.setRGB(5 * flashNow, (2.6 + 1.4 * hot) * flashNow, (0.9 + 1.2 * hot) * flashNow);
    flashOff.copy(right).multiplyScalar(rand(-0.02, 0.02)).addScaledVector(up, rand(-0.015, 0.025));
    }
    // where it went
    ray.set(muzzle, dir);
    ray.far = 120;
    let h = ray.intersectObjects(shells, false)[0];
    out.lastHit = null;
    out.lastStruck = null;
    // the course stands in front of the walls: steel stops the round, cardboard does not
    out.zombies?.heard();
    const body = given ? given.body : out.zombies?.strike(muzzle, dir, h ? h.distance : 120) ?? null;
    const struck = targets?.strike(muzzle, dir, body ? body.distance : h ? h.distance : 120) ?? [];
    let spent = false;
    for (const t of struck) {
      out.lastStruck = { distance: t.distance, steel: t.steel, stop: t.stop };
      const lit = [Math.max(t.light.x, 2e-4), Math.max(t.light.y, 2e-4), Math.max(t.light.z, 2e-4)];
      if (t.steel) {
        // lead dust, and a few sparks off the plate
        for (let i = 0; i < 6; i++) {
          const b = bit();
          b.s.position.copy(t.point).addScaledVector(t.normal, 0.015);
          b.v.copy(t.normal).multiplyScalar(rand(0.3, 1.2)).add(tmp.set(rand(-1.2, 1.2), rand(-0.6, 1.2), rand(-1.2, 1.2)));
          Object.assign(b, { age: 0, life: rand(0.35, 0.8), from: rand(0.02, 0.04), to: rand(0.14, 0.26), strength: rand(0.14, 0.26), drag: 6, fall: 0.3 });
          b.s.material.color.setRGB(lit[0] * 1.3, lit[1] * 1.3, lit[2] * 1.35);
          b.s.material.rotation = rand(0, 6.283);
          b.s.visible = true;
        }
        for (let i = 0; i < 5; i++) {
          const b = bit();
          b.s.position.copy(t.point).addScaledVector(t.normal, 0.01);
          // (the splash goes out along the plate, not back at the shooter)
          b.v.copy(t.normal).multiplyScalar(rand(0.2, 1.0)).add(tmp.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).projectOnPlane(t.normal).normalize().multiplyScalar(rand(3, 7)));
          Object.assign(b, { age: 0, life: rand(0.08, 0.2), from: rand(0.006, 0.011), to: 0.004, strength: 1, drag: 2, fall: 6 });
          const hot = Math.max(lit[0], lit[1], lit[2]) * 30 + 0.004;
          b.s.material.color.setRGB(hot, hot * 0.72, hot * 0.34);
          b.s.visible = true;
        }
      } else if (t.stand) {
        const hole = holes[holeAt++ % holes.length];
        hole.position.copy(t.point).addScaledVector(t.normal, 0.002);
        hole.quaternion.setFromUnitVectors(Z, t.normal);
        hole.rotateZ(rand(0, 6.283));
        hole.scale.setScalar(rand(0.022, 0.03));
        hole.material.color.setRGB(lit[0] * 0.9, lit[1] * 0.85, lit[2] * 0.75);
        hole.visible = true;
      } else {
        // a puff of paper dust out of the back of the board
        for (let i = 0; i < 3; i++) {
          const b = bit();
          b.s.position.copy(t.point).addScaledVector(dir, 0.02);
          b.v.copy(dir).multiplyScalar(rand(0.6, 1.8)).add(tmp.set(rand(-0.3, 0.3), rand(-0.1, 0.4), rand(-0.3, 0.3)));
          Object.assign(b, { age: 0, life: rand(0.3, 0.6), from: 0.015, to: rand(0.08, 0.14), strength: rand(0.1, 0.18), drag: 6, fall: 0.3 });
          b.s.material.color.setRGB(lit[0] * 1.6, lit[1] * 1.4, lit[2] * 1.1);
          b.s.visible = true;
        }
      }
      if (t.stop) {
        h = null;
        spent = true;
      }
    }
    out.lastBody = null;
    if (body && !spent) {
      // A figure: the round stays in it. Where it goes in there is a wet burst for an instant, and blood is thrown
      // out: some back toward the gun, more on through and out behind, most of all from a head. It is drops, deep
      // red, lit by what light is on them and no brighter (bright, it was pink). It lands on the wall behind, if
      // one is near, and on the floor under; and it is heard, a round in the head as bone.
      out.zombies.hit(body);
      out.lastBody = { distance: body.distance, head: body.head, who: body.z.who, killed: body.z.state === 'dead', part: body.part ?? null };
      L.copy(radiance(tmp.copy(body.point), tmp.clone().copy(dir).negate()));
      const lit = Math.min(Math.max(L.x, L.y, L.z, 4e-4) + torchOn(body.point), 0.09) * 0.2;
      {
        const b = burst();
        b.s.position.copy(body.point).addScaledVector(dir, -0.04);
        b.v.copy(dir).multiplyScalar(-0.5);
        Object.assign(b, { age: 0, life: 0.17, from: 0.07, to: body.head ? 0.5 : 0.3, strength: 0.95, drag: 4, fall: 0 });
        b.s.material.color.setRGB(lit * 1.2, lit * 1.2, lit * 1.2);
        b.s.material.rotation = rand(0, 6.283);
        b.s.visible = true;
      }
      const much = body.head ? 20 : 11;
      for (let i = 0; i < much; i++) {
        const b = red();
        const back = i < much * 0.3;
        b.s.position.copy(body.point);
        b.v.copy(dir).multiplyScalar(back ? rand(-1.8, -0.4) : rand(1.0, body.head ? 5.5 : 3.6)).add(tmp.set(rand(-1.1, 1.1), rand(-0.2, 1.5), rand(-1.1, 1.1)));
        Object.assign(b, { age: 0, life: rand(0.4, 0.8), from: rand(0.06, 0.12), to: rand(0.24, body.head ? 0.6 : 0.42), strength: 1, drag: 1.6, fall: 8 });
        b.s.material.color.setRGB(lit, lit, lit);
        b.s.material.rotation = rand(0, 6.283);
        b.s.visible = true;
      }
      const when = body.distance / 340;
      if (h && h.distance - body.distance < 3.2) {
        n.copy(h.face.normal).transformDirection(h.object.matrixWorld);
        if (n.dot(dir) > 0) n.negate();
        stain(h.point, n, (body.head ? rand(0.7, 1.1) : rand(0.4, 0.7)) * (1 - 0.18 * (h.distance - body.distance)));
      }
      // (and on the floor under it: from a head, or a round that kills, always; from any other, as often as not)
      if (body.head || out.lastBody.killed || Math.random() < 0.5) {
        ray.set(tmp.copy(body.point), DOWN);
        ray.far = 2.4;
        const f = ray.intersectObjects(shells, false)[0];
        if (f) {
          const spot = f.point.clone().addScaledVector(dir, rand(0.1, 0.5));
          spot.y = f.point.y;
          stain(spot, UPWARD, body.head ? rand(0.7, 1.1) : rand(0.35, 0.6));
          audio?.at('splat', spot.x, spot.y, spot.z, 0.7, { when: when + 0.16, ref: 2 });
        }
      }
      audio?.at('flesh', body.point.x, body.point.y, body.point.z, 1.25, { when, ref: 2.5 });
      audio?.at('meat', body.point.x, body.point.y, body.point.z, 0.9, { when, ref: 2.5 });
      if (body.head) audio?.at('gore', body.point.x, body.point.y, body.point.z, 1.5, { when, ref: 3.5 });
      h = null;
    }
    if (h) {
      n.copy(h.face.normal).transformDirection(h.object.matrixWorld);
      if (n.dot(dir) > 0) n.negate();
      L.copy(radiance(tmp.copy(h.point).addScaledVector(n, 0.04), tmp.clone().copy(n).negate()));
      const lit = [Math.max(L.x, 2e-4), Math.max(L.y, 2e-4), Math.max(L.z, 2e-4)];
      const hole = holes[holeAt++ % holes.length];
      hole.position.copy(h.point).addScaledVector(n, 0.003);
      hole.quaternion.setFromUnitVectors(Z, n);
      hole.rotateZ(rand(0, 6.283));
      hole.scale.setScalar(rand(0.055, 0.085));
      hole.material.color.setRGB(lit[0] * 1.5, lit[1] * 1.5, lit[2] * 1.5); // (fresh plaster: paler than the wall, not white)
      hole.visible = true;
      // dust: blown out of the wall along its face, hanging and thinning
      for (let i = 0; i < 9; i++) {
        const b = bit();
        b.s.position.copy(h.point).addScaledVector(n, 0.02);
        b.v.copy(n).multiplyScalar(rand(0.5, 2.4)).add(tmp.set(rand(-0.5, 0.5), rand(-0.2, 0.6), rand(-0.5, 0.5)));
        Object.assign(b, { age: 0, life: rand(0.7, 1.6), from: rand(0.03, 0.06), to: rand(0.22, 0.42), strength: rand(0.2, 0.36), drag: 5, fall: 0.25 });
        b.s.material.color.setRGB(lit[0] * 2.4, lit[1] * 2.4, lit[2] * 2.4);
        b.s.material.rotation = rand(0, 6.283);
        b.s.visible = true;
      }
      // and bits of it, thrown out and falling
      for (let i = 0; i < 7; i++) {
        const b = bit();
        b.s.position.copy(h.point).addScaledVector(n, 0.01);
        b.v.copy(n).multiplyScalar(rand(0.8, 3.2)).add(tmp.set(rand(-1.3, 1.3), rand(-0.4, 1.8), rand(-1.3, 1.3)));
        Object.assign(b, { age: 0, life: rand(0.35, 0.7), from: rand(0.008, 0.018), to: 0.006, strength: 1, drag: 0.6, fall: 9.8 });
        b.s.material.color.setRGB(lit[0] * 2.0, lit[1] * 2.0, lit[2] * 2.0);
        b.s.visible = true;
      }
      const late = h.distance / 340;
      audio?.at('impact', h.point.x, h.point.y, h.point.z, 0.7, { when: late });
      audio?.at('chip', h.point.x, h.point.y, h.point.z, 0.3, { when: late + 0.03, rate: rand(1.1, 1.5) });
      out.lastHit = { distance: h.distance, point: h.point.toArray(), normal: n.toArray(), light: lit };
    }
    if (given) {
      [out.lastBody, out.lastHit, out.lastStruck] = kept;
      return;
    }
    out.onFire?.(muzzle, dir, out.lastBody ? body : null);
    // the case: out to the right and up, a little back, tumbling
    const c = cases[caseAt++ % cases.length];
    c.m.position.copy(muzzle).addScaledVector(dir, -0.1).addScaledVector(up, -0.005).addScaledVector(right, 0.02);
    c.v.copy(vel).addScaledVector(right, rand(1.5, 2.4)).addScaledVector(up, rand(1.3, 2.1)).addScaledVector(dir, rand(-0.7, 0.1));
    c.spin.set(rand(-30, 30), rand(-30, 30), rand(-30, 30));
    c.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    c.live = true;
    c.bounces = 0;
    c.m.visible = true;
  };

  /** Each frame: `muzzle` and `dir` are where the gun is now (the flash stays on it). */
  /** Nothing of a round's marks is left within these bounds (a door there has opened: they were on it). */
  out.wipe = (x0, x1, z0, z1) => {
    for (const m of [...holes, ...stains]) if (m.visible && m.position.x > x0 && m.position.x < x1 && m.position.z > z0 && m.position.z < z1 && m.position.y > 0.05) m.visible = false;
  };
  out.update = (dt, muzzle, dir) => {
    flashAge += dt;
    // (a flash lasts a couple of thousandths of a second: one frame has it, the next has a trace, and it is gone)
    const power = flashAge < 0.02 ? 1 : flashAge < 0.04 ? 0.1 : 0;
    flashSprite.visible = flashAge < 0.02;
    flashSprite.position.copy(muzzle).addScaledVector(dir, 0.06).add(flashOff);
    world.flash.uFlashPos.value.copy(muzzle).addScaledVector(dir, 0.1).add(flashOff);
    world.flash.uFlashDir.value.copy(dir);
    world.flash.uFlashCol.value.copy(flashTint).multiplyScalar(FLASH * power * flashNow);
    flashLamp.position.copy(world.flash.uFlashPos.value);
    flashLamp.intensity = FLASH * Math.PI * power * flashNow * 0.2; // (less on the hands: sleeves lit from a hand's breadth off come out striped white)
    out.flash = power;

    for (const b of bits) {
      if (!b.s.visible) continue;
      b.age += dt;
      const t = b.age / b.life;
      if (t >= 1) {
        b.s.visible = false;
        continue;
      }
      b.v.multiplyScalar(Math.exp(-dt * b.drag));
      b.v.y -= b.fall * dt;
      b.s.position.addScaledVector(b.v, dt);
      b.s.scale.setScalar(b.from + (b.to - b.from) * (1 - (1 - t) ** 2));
      b.s.material.opacity = b.strength * (1 - t) ** 1.5;
    }

    for (const c of cases) {
      if (!c.live) continue;
      c.v.y -= 9.8 * dt;
      c.m.position.addScaledVector(c.v, dt);
      const w = c.spin.length();
      if (w > 1e-3) c.m.quaternion.premultiply(spinQ.setFromAxisAngle(tmp.copy(c.spin).divideScalar(w), w * dt));
      if (c.v.y < 0) {
        const ground = rig.groundAt(c.m.position.x, c.m.position.y, c.m.position.z);
        if (ground !== null && c.m.position.y < ground + 0.006) {
          c.m.position.y = ground + 0.006;
          if (c.bounces === 0) audio?.at('casing', c.m.position.x, c.m.position.y, c.m.position.z, 0.5);
          c.bounces++;
          if (c.v.y > -0.9 || c.bounces > 3) {
            // it lies where it is, on its side
            c.live = false;
            c.m.rotation.set(Math.PI / 2, 0, rand(0, 6.283));
          } else {
            c.v.y *= -0.34;
            c.v.x = c.v.x * 0.5 + rand(-0.4, 0.4);
            c.v.z = c.v.z * 0.5 + rand(-0.4, 0.4);
            c.spin.multiplyScalar(0.6);
          }
        } else if (c.m.position.y < -5) {
          c.live = false;
          c.m.visible = false;
        }
      }
    }
  };
  return out;
}
