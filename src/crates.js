// The crates the pistol's improvements are kept in (tools/build_scene.py puts them in the place, `crates` in
// meta.json): an army crate each, shut and latched. Paid for (game.js), its latches are thrown and its lid goes up
// and stays up; a new game shuts them all again. Each lid and each set of latches is a thing of its own in the place,
// lit shut where it stands; here each is hung on its hinge.
import * as THREE from 'three';

const UP = 100; // how far a lid opens (degrees)
const THROWN = 115; // ... and its latches
const ease = (k) => k * k * (3 - 2 * k);

export function createCrates({ world, audio }) {
  const crates = { list: [], byId: {} };
  for (const c of world?.meta.crates ?? []) {
    const lid = world.scene.getObjectByName(c.lid), latch = world.scene.getObjectByName(c.latch);
    if (!lid?.isMesh) continue; // (a place built before its crates were)
    const middle = new THREE.Vector3(c.at[0], c.at[1], c.at[2]);
    const hang = (mesh, at, axis, want) => {
      // (its points are told from its hinge, and it is turned about the hinge's line: which way round is "open" is
      // found by trying it, so that nothing here depends on how the crate was turned when it was set down)
      const h = new THREE.Vector3(...at), a = new THREE.Vector3(...axis).normalize();
      mesh.geometry.computeBoundingBox();
      const c0 = mesh.geometry.boundingBox.getCenter(new THREE.Vector3()).sub(h);
      mesh.geometry.translate(-h.x, -h.y, -h.z);
      mesh.position.copy(h);
      mesh.frustumCulled = false;
      const tried = c0.clone().applyAxisAngle(a, 0.3);
      return { mesh, axis: a, sign: want(tried, c0) ? 1 : -1 };
    };
    // a lid goes up; latches go out from the crate, and down
    const parts = [{ ...hang(lid, c.hinge, c.axis, (to, from) => to.y > from.y), by: UP, from: 0.22, till: 0.8 }];
    if (latch?.isMesh) {
      const out = new THREE.Vector3(c.catch[0] - middle.x, 0, c.catch[2] - middle.z).normalize();
      parts.push({ ...hang(latch, c.catch, c.axis, (to, from) => to.dot(out) > from.dot(out)), by: THROWN, from: 0, till: 0.2 });
    }
    const crate = { id: c.id, at: c.at, parts, open: false, t: 9 };
    crates.list.push(crate);
    crates.byId[c.id] = crate;
  }
  const set = (crate) => {
    for (const p of crate.parts) {
      const k = crate.open ? ease(THREE.MathUtils.clamp((crate.t - p.from) / (p.till - p.from), 0, 1)) : 0;
      p.mesh.quaternion.setFromAxisAngle(p.axis, p.sign * THREE.MathUtils.degToRad(p.by) * k);
    }
  };
  /** Opens one (now: at once and without a sound, for putting a place as it should be). */
  crates.open = (id, now = false) => {
    const crate = crates.byId[id];
    if (!crate || crate.open) return false;
    crate.open = true;
    crate.t = now ? 9 : 0;
    if (!now) audio?.at?.('crate', crate.at[0], crate.at[1], crate.at[2], 1.0, { ref: 2.5 });
    set(crate);
    return true;
  };
  crates.reset = () => {
    for (const crate of crates.list) {
      crate.open = false;
      crate.t = 9;
      set(crate);
    }
  };
  crates.update = (dt) => {
    for (const crate of crates.list) {
      if (!crate.open || crate.t > 1) continue;
      crate.t += dt;
      set(crate);
    }
  };
  return crates;
}
