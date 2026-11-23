// Doors that are shut until they are opened: wooden doors with boards nailed across them, a steel door, and two steel
// shutters that wait for the power. They are built and lit with the place (DOORS in tools/build_scene.py), each leaf,
// shutter and set of boards a thing of its own, and the place's meta.json says where each hangs and what it costs.
//
// Shut, a door stops you (an unseen wall stands in its doorway), stops a round and a look (its leaf is one of the
// things those are tried against: viewmodel.js), and is a thing standing in the way to whatever hunts you (the floor
// map is told: nav.js, once `doors.nav` is set). Opened, the boards are torn off and fall, the leaf swings back
// against the wall or the shutter runs up into its head, and all of that is taken away.
//
// Made before anything that keeps a copy of the place's shapes (the leaves are hung at their hinges here).
import * as THREE from 'three';

export function createDoors({ world, audio = null }) {
  const doors = { list: [], byId: {}, nav: null, changed: null, opened: null };
  const wallMat = new THREE.MeshBasicMaterial({ visible: false });
  for (const d of world.meta.doors ?? []) {
    const parts = [];
    for (const p of d.parts) {
      const mesh = world.scene.getObjectByName(p.name);
      if (!mesh) continue;
      if (p.hinge) {
        // (it is hung at its hinge: its own points are told from there, so that turning it turns it about the hinge)
        mesh.geometry.translate(-p.hinge[0], 0, -p.hinge[2]);
        mesh.position.set(p.hinge[0], 0, p.hinge[2]);
      }
      mesh.frustumCulled = false;
      const part = { mesh, swing: p.open !== undefined ? THREE.MathUtils.degToRad(p.open) : 0, rise: p.rise ?? 0, y0: mesh.position.y, stands: null };
      if (part.swing && !/_iron$/.test(p.name)) {
        // (where its leaf stands once open: x from, x to, z from, z to)
        mesh.rotation.y = part.swing;
        mesh.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(mesh);
        part.stands = [b.min.x - 0.03, b.max.x + 0.03, b.min.z - 0.03, b.max.z + 0.03];
        mesh.rotation.y = 0;
        mesh.updateMatrixWorld(true);
      }
      parts.push(part);
    }
    const bars = (d.bars ?? []).map((name) => world.scene.getObjectByName(name)).filter(Boolean).map((mesh) => {
      mesh.geometry.computeBoundingBox();
      const c = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
      mesh.geometry.translate(-c.x, -c.y, -c.z);
      mesh.position.copy(c);
      mesh.frustumCulled = false;
      return { mesh, at: c.clone(), v: new THREE.Vector3(), spin: new THREE.Vector3() };
    });
    if (!parts.length) continue; // (a place built before its doors were)
    // what stops you while it is shut
    const [x0, x1, z0, z1] = d.rect;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, d.tall ?? 2.1, z1 - z0), wallMat);
    wall.position.set((x0 + x1) / 2, (d.tall ?? 2.1) / 2, (z0 + z1) / 2);
    wall.name = `collide_door_${d.id}`;
    world.scene.add(wall);
    wall.updateMatrixWorld(true);
    const steel = d.kind === 'shutter' || /steel/.test(parts[0].mesh.material?.name ?? '') || d.steel;
    const door = { id: d.id, cost: d.cost ?? 0, power: !!d.power, wired: !!d.power, kind: d.kind, steel: !!steel, at: d.at, rect: d.rect, parts, bars, wall, open: false, k: 0, t: 0 };
    doors.list.push(door);
    doors.byId[d.id] = door;
  }
  const set = (door) => {
    const e = door.k * door.k * (3 - 2 * door.k);
    for (const p of door.parts) {
      p.mesh.rotation.y = p.swing * e;
      p.mesh.position.y = p.y0 + p.rise * e;
      p.mesh.updateMatrixWorld(true);
    }
  };
  const shut = (door) => {
    door.open = false;
    door.power = door.wired;
    door.k = door.t = 0;
    set(door);
    for (const b of door.bars) {
      b.mesh.visible = true;
      b.mesh.position.copy(b.at);
      b.mesh.rotation.set(0, 0, 0);
    }
    if (!world.solid.includes(door.wall)) world.solid.push(door.wall);
    for (const p of door.parts) {
      const i = world.solid.indexOf(p.mesh);
      if (i >= 0) world.solid.splice(i, 1);
    }
  };
  // (swung right back, a leaf stops you as a wall does)
  const stood = (door) => {
    for (const p of door.parts) if (p.stands && !world.solid.includes(p.mesh)) world.solid.push(p.mesh);
  };
  // (the floor map is worked out afresh once for however many doors changed, not once a door)
  const tell = () => {
    const gates = {};
    for (const door of doors.list) {
      gates[door.id] = door.open ? null : door.rect;
      door.parts.forEach((p, i) => { if (p.stands) gates[`${door.id}:${i}`] = door.open ? p.stands : null; });   // (and its open leaf, to them)
    }
    doors.nav?.shut(gates);
    doors.changed?.();
  };
  /** Open it: at once (`now`), or as it would open in front of you. */
  doors.open = (id, now = false, quiet = false) => {
    const door = doors.byId[id];
    if (!door || door.open) return false;
    door.open = true;
    const i = world.solid.indexOf(door.wall);
    if (i >= 0) world.solid.splice(i, 1);
    doors.opened?.(door);
    if (!quiet) tell();
    if (now) {
      door.k = 1;
      door.t = 9;
      set(door);
      stood(door);
      for (const b of door.bars) b.mesh.visible = false;
      return true;
    }
    for (const b of door.bars) {
      // (torn off: each set of boards is thrown down and out from the wall, turning)
      b.v.set((Math.random() - 0.5) * 1.6, 1.2 + Math.random(), (Math.random() - 0.5) * 1.6);
      b.spin.set((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 5);
    }
    const [x, z] = door.at;
    if (door.bars.length) audio?.at('boards', x, 1.1, z, 1.0, { ref: 3 });
    audio?.at(door.kind === 'shutter' ? 'shutter' : door.steel ? 'steeldoor' : 'creak', x, 1.2, z, 1.0, { ref: 3.5, when: door.bars.length ? 0.25 : 0 });
    return true;
  };
  /** All of them shut again (a game started over), or all of them open (no game: the place as it stands). */
  doors.reset = (open = false) => {
    for (const door of doors.list) {
      shut(door);
      if (open) doors.open(door.id, true, true);
    }
    tell();
  };
  doors.update = (dt) => {
    for (const door of doors.list) {
      if (!door.open || door.t > 4) continue;
      door.t += dt;
      const wait = door.bars.length ? 0.3 : 0; // (the boards first)
      const long = door.kind === 'shutter' ? 2.6 : door.steel ? 1.5 : 1.1;
      door.k = Math.min(1, Math.max(0, (door.t - wait) / long));
      set(door);
      if (door.k >= 1) stood(door);
      for (const b of door.bars) {
        if (!b.mesh.visible) continue;
        b.v.y -= 9.8 * dt;
        b.mesh.position.addScaledVector(b.v, dt);
        b.mesh.rotation.x += b.spin.x * dt;
        b.mesh.rotation.y += b.spin.y * dt;
        b.mesh.rotation.z += b.spin.z * dt;
        if (b.mesh.position.y < -0.6) b.mesh.visible = false;
      }
    }
  };
  /** The shut door nearest a spot, within reach of it (and, if `fit` is given, one it says yes to): or null. */
  doors.near = (x, z, reach = 1.9, fit = null) => {
    let best = null, by = reach;
    for (const door of doors.list) {
      if (door.open || (fit && !fit(door))) continue;
      const d = Math.hypot(door.at[0] - x, door.at[1] - z);
      if (d < by) [best, by] = [door, d];
    }
    return best;
  };
  for (const door of doors.list) shut(door);
  return doors;
}
