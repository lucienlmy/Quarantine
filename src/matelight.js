// The others' torches (with others in the building: coop.js). Each of them carries the same torch you do, and in the
// dark it is how you know where they are: a beam across a doorway, a bright patch climbing a wall, their shadow
// thrown down the corridor ahead of you.
//
// Every surface's shader works the torch out for itself (MOVING in world.js). For the others' it is told up to three
// more of them (`MATES`): where each is, which way it points, how strong, and the place drawn from it (depth only, at
// half the size of your own torch's and once a frame), so that their beams stop at walls as yours does. Alone the
// shaders are built without any of it (`MATES` is not set, and that part of them is left out), so nothing here costs
// the game alone anything: `enable(true)` builds it in when a run with others begins, and `enable(false)` takes it
// out again.
import * as THREE from 'three';

const SIZE = 1024;
const MOST = 3;
const POWER = 1.7; // (as your own: torch.js)
const TINT = [1.0, 0.96, 0.87];

export function createMateLights({ renderer, world }) {
  const targets = [], eyes = [];
  const u = {
    uMatePos: { value: [] }, uMateDir: { value: [] }, uMateCol: { value: [] }, uMateMat: { value: [] },
    tMate0: { value: null }, tMate1: { value: null }, tMate2: { value: null },
  };
  for (let i = 0; i < MOST; i++) {
    u.uMatePos.value.push(new THREE.Vector3());
    u.uMateDir.value.push(new THREE.Vector3(0, 0, -1));
    u.uMateCol.value.push(new THREE.Vector3());
    u.uMateMat.value.push(new THREE.Matrix4());
  }
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  const look = new THREE.Vector3();
  const lights = { on: false, uniforms: u, count: 0 };
  let changed = [];

  /** Builds the others' torches into every surface that takes yours (or takes them out again). A moment's work, once. */
  lights.enable = (on) => {
    if (on === lights.on) return;
    lights.on = on;
    if (on) {
      for (let i = 0; i < MOST; i++) {
        if (!targets[i]) {
          const t = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: true });
          t.depthTexture = new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType);
          t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter;
          targets[i] = t;
          const eye = new THREE.PerspectiveCamera(90, 1, world.flash.uTorchNF.value.x, world.flash.uTorchNF.value.y);
          eyes[i] = eye;
          u[`tMate${i}`].value = t.depthTexture;
        }
      }
      const seen = new Set();
      world.scene.traverse((o) => {
        const list = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of list) {
          if (seen.has(m) || !m.isShaderMaterial || !m.uniforms?.uTorchPos || !/movingLight|movingGlow/.test(m.fragmentShader)) continue;
          seen.add(m);
          Object.assign(m.uniforms, u);
          m.defines = { ...(m.defines ?? {}), MATES: MOST };
          m.needsUpdate = true;
          changed.push(m);
        }
      });
    } else {
      for (const m of changed) {
        delete m.defines.MATES;
        m.needsUpdate = true;
      }
      changed = [];
      for (const c of u.uMateCol.value) c.set(0, 0, 0);
    }
  };

  /**
   * Once a frame: the others' torches as they are now, [{ pos, dir, power (0 to 1) }], nearest first. Those beyond
   * the third are left out.
   */
  lights.update = (list) => {
    if (!lights.on) return;
    lights.count = 0;
    const background = world.scene.background;
    for (let i = 0; i < MOST; i++) {
      const l = list[i];
      if (!l || l.power <= 0.01) {
        u.uMateCol.value[i].set(0, 0, 0);
        continue;
      }
      lights.count++;
      u.uMatePos.value[i].copy(l.pos);
      u.uMateDir.value[i].copy(l.dir);
      u.uMateCol.value[i].set(TINT[0], TINT[1], TINT[2]).multiplyScalar(POWER * l.power);
      const eye = eyes[i];
      eye.position.copy(l.pos);
      eye.lookAt(look.copy(l.pos).add(l.dir));
      eye.updateMatrixWorld();
      eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
      u.uMateMat.value[i].multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
      world.scene.background = null;
      world.scene.overrideMaterial = depthOnly;
      renderer.setRenderTarget(targets[i]);
      renderer.clear();
      renderer.render(world.scene, eye);
    }
    renderer.setRenderTarget(null);
    world.scene.overrideMaterial = null;
    world.scene.background = background;
  };
  return lights;
}
