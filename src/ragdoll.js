// A killed creature, gone limp: from the round that kills it, its body is no longer a recording but eleven weights
// joined as a body is (hips, chest, head, upper arms, forearms, thighs, shins), falling under gravity in the building
// as it stands. It keeps most of the speed it was going at, and takes a shove from the round where the round went in.
//
// The weights are made where its bones are at that moment, so nothing jumps. Each is a rod with rounded ends lying
// along its bone (the head a ball). Each weight then turns its bone: only turns it, since a skeleton's bones keep
// their lengths whatever a solver does, and only the hips are also moved.
//
// What keeps it a body and not a bag of parts (the usual three things):
//   limits   elbows and knees only bend, the way they bend, from straight to fully folded (the library's own hinges).
//            The neck, the waist, the shoulders and the hips turn any way, but only so far: each has a cone its bone
//            may lie within (a neck, a waist and a hip: two hinges in a row), set where that joint's range really is (a thigh's cone leans forward: a leg goes far
//            further forward than back), and a limit on how far it may twist about its own length. These are measured
//            against how the body stands in its file, not against how it happened to be when it died. Past a limit it
//            is pushed back, firmly but not at a stroke, and never harder than a set amount. A joint that is already
//            past its limit at the moment of death (a recording may hold a body so) is let be where it is and only
//            kept from going further: pushed straight back, a
//            body killed mid-stride was thrown about by its own joints. (The library has ready limits for hinges
//            only: these are worked out here, each step.)
//   tone     a body just killed is not yet slack. For the first two thirds of a second every joint is pulled, weakly,
//            toward how it was at the moment of death, less and less; a trace of that is left after. So it sags and
//            crumples where it would have flopped, and nothing whips.
//   speed    nothing may spin faster than a body's parts can.
//
// The physics is a library (Rapier). The building is given to it once, as one fixed mesh of everything a walker is
// stopped by. A body's weights do not knock against each other (limbs may pass through their own trunk; it settles
// far more calmly), but do against the building and against other bodies. Once a body has lain still, or after nine
// seconds, its weights are taken away and it stays as it lies.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

// [its name, the bone it turns, the bone its far end is at (none: a ball), how thick for a body 1.8 m tall (m), kg,
//  what it hangs from, how it is joined]
const PARTS = [
  ['hips', 'Hips', 'Spine', 0.1, 9, null, null],
  ['chest', 'Spine', 'Neck', 0.115, 14, 'hips', 'waist'],
  ['head', 'Head', null, 0.095, 4, 'chest', 'neck'],
  ['armL', 'LeftArm', 'LeftForeArm', 0.042, 1.6, 'chest', 'shoulder'],
  ['foreL', 'LeftForeArm', 'LeftHand', 0.036, 1.3, 'armL', 'elbow'],
  ['armR', 'RightArm', 'RightForeArm', 0.042, 1.6, 'chest', 'shoulder'],
  ['foreR', 'RightForeArm', 'RightHand', 0.036, 1.3, 'armR', 'elbow'],
  ['thighL', 'LeftUpLeg', 'LeftLeg', 0.062, 6, 'hips', 'hip'],
  ['shinL', 'LeftLeg', 'LeftFoot', 0.046, 3.6, 'thighL', 'knee'],
  ['thighR', 'RightUpLeg', 'RightLeg', 0.062, 6, 'hips', 'hip'],
  ['shinR', 'RightLeg', 'RightFoot', 0.046, 3.6, 'thighR', 'knee'],
];
const FOLD = { elbow: 2.5, knee: 2.45 }; // how far each folds from straight (radians)
// The joints that turn any way. `swing`: how far its bone may lie from the middle of its range (radians); `twist`: how
// far it may turn about its own length, either way. Where the middle of its range is: `lean` radians forward of how
// the bone lies in the file (the trunk bends forward more than back, a leg far more); `hang`: for an arm, down and a
// little forward of the body, whichever way the file holds it out.
const LOOSE = {
  waist: { lean: 0.25, swing: 0.75, twist: 0.55 },
  neck: { lean: 0, swing: 0.8, twist: 0.9 },
  shoulder: { hang: true, swing: 1.8, twist: 1.3 },
  hip: { lean: 0.6, swing: 1.35, twist: 0.75 },
};
const STIFF = 22; // how hard a shoulder's or a hip's limit pushes back (the rate, rad/s, of the spring it is)
const PUSH = 350; // and the most it may push, whatever the joint is doing (rad/s2)
// The neck, the waist and the hips are not held by a push but by the library's own hinges, two in a row with a small
// weight between. A head is light and ends up under the weight of the body, and no push that a light head can take
// without being thrown about will hold it there: it was found turned right round, and a thigh turned back to front.
// Each: the weight between (kg), then the two hinges: the line each turns about (`along` the bone's own length,
// `side` from the body's right to its left, `fore` square to both) and how far it may go either way (radians). About
// `side` that is counted from how the body stands in its file, so a body that died bent has less left to bend (it was
// folding up at the hips, thigh to chest, when the count was from how it died); the others from how it was at death.
// The right-hand way about `side` takes a hanging bone backward: so a thigh goes far further the other way, and a
// trunk or a head, which stand up from their joint, the opposite.
//   neck, waist   turn about the spine; bend forward and back (they do not tip sideways)
//   hip           swing forward and back; spread a little (a thigh does not turn about its own length)
const HINGED = {
  neck: { kg: 3, first: ['along', -0.8, 0.8], second: ['side', -0.6, 0.7] },
  waist: { kg: 7, first: ['along', -0.4, 0.4], second: ['side', -0.3, 0.75] },
  hip: { kg: 3, first: ['side', -1.55, 0.35], second: ['fore', -0.5, 0.5] },
};
const TONE = 8; // and the pull toward how it died, at the moment of death
const SPIN = { hips: 8, chest: 8 }; // the fastest a part may turn (rad/s): the trunk; anything else,
const SPIN_LIMB = 13;

const rag = {};
export async function createRagdolls({ solid }) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.integrationParameters.numSolverIterations = 12; // (a body is a chain of joints under its own weight: at the usual four they stretch)
  // the building: every triangle a walker is stopped by, as one fixed mesh
  {
    const points = [];
    const corners = [];
    const v = new THREE.Vector3();
    for (const mesh of solid) {
      const at = mesh.geometry.attributes.position;
      const index = mesh.geometry.index;
      const first = points.length / 3;
      mesh.updateWorldMatrix(true, false);
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
        points.push(v.x, v.y, v.z);
      }
      if (index) for (let i = 0; i < index.count; i++) corners.push(first + index.getX(i));
      else for (let i = 0; i < at.count; i++) corners.push(first + i);
    }
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(points), new Uint32Array(corners)).setFriction(0.95).setCollisionGroups(0x0001ffff));
    // (and under it all a floor that nothing gets through, whatever the mesh lets by)
    world.createCollider(RAPIER.ColliderDesc.cuboid(60, 0.5, 60).setTranslation(0, -0.62, 0).setFriction(0.95).setCollisionGroups(0x0001ffff));
    rag.triangles = corners.length / 3;
  }
  const live = new Set();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const u = new THREE.Vector3();
  const w = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const torque = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const pq = new THREE.Quaternion();
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const qc = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const xyz = (p) => ({ x: p.x, y: p.y, z: p.z });
  const bone = (model, n) => model.getObjectByName(`mixamorig${n}`);

  /**
   * How a creature's loose joints lie as it stands in its file, taken once when it is made (before any recording has
   * moved it, and with it facing along +z at the middle of the world): what their limits are measured against.
   */
  function rest(model) {
    model.updateWorldMatrix(true, true);
    const out = {};
    const fwd = new THREE.Vector3(0, 0, 1);
    for (const [name, turns, end, , , from, how] of PARTS) {
      const L = LOOSE[how];
      if (!L) continue;
      const cb = bone(model, turns), pb = bone(model, PARTS.find((p) => p[0] === from)[1]), eb = end ? bone(model, end) : null;
      if (!cb || !pb || (end && !eb)) return;
      const at = cb.getWorldPosition(new THREE.Vector3());
      const lies = eb ? eb.getWorldPosition(new THREE.Vector3()).sub(at).normalize() : at.clone().sub(cb.parent.getWorldPosition(new THREE.Vector3())).normalize();
      const qp = pb.getWorldQuaternion(new THREE.Quaternion());
      const qcb = cb.getWorldQuaternion(new THREE.Quaternion());
      let middle = lies.clone();
      if (L.lean) {
        const across = fwd.clone().addScaledVector(lies, -fwd.dot(lies)).normalize();
        middle = lies.clone().multiplyScalar(Math.cos(L.lean)).addScaledVector(across, Math.sin(L.lean));
      }
      if (L.hang) middle = lies.clone().multiplyScalar(0.45).add(new THREE.Vector3(0, -0.65, 0.45)).normalize();
      out[name] = {
        straight: lies.clone().applyQuaternion(qp.clone().invert()), // (how the bone lies, standing; and the middle of its range: both told in the frame of the bone it hangs from)
        middle: middle.applyQuaternion(qp.clone().invert()),
        rel: qp.clone().invert().multiply(qcb), // how the bone is turned against the one it hangs from, standing
        along: lies.clone().applyQuaternion(qcb.clone().invert()), // its own length, told in its own frame
        swing: L.swing,
        twist: L.twist,
      };
    }
    model.userData.limp = out;
  }

  /**
   * The creature `z` goes limp as it is at this moment. `speed`: what it was going at (a vector, m/s). `shove`: where
   * a round went in, which way it was going, and how hard (kg m/s). Returns the body, or null if the creature has not
   * the bones for one (then it dies by a recording, as before).
   */
  function make(z, { speed, shove = null, slot = 0 }) {
    z.group.updateMatrixWorld(true);
    const size = (z.tall ?? 1.8) / 1.8;
    const stood = z.model.userData.limp ?? {};
    const parts = {};
    const order = [];
    const extra = []; // (the small weights between the two hinges of a neck and of a waist)
    // (each body's weights are one set to the physics: they knock against the building and other bodies, not each other)
    const mine = 1 << (1 + (slot % 15));
    const groups = ((mine << 16) | (0xffff & ~mine)) >>> 0;
    for (const [name, turns, end, thick, kg, from, how] of PARTS) {
      const bn = bone(z.model, turns);
      const en = end ? bone(z.model, end) : null;
      if (!bn || (end && !en)) {
        for (const p of order) world.removeRigidBody(p.body);
        for (const x of extra) world.removeRigidBody(x);
        return null;
      }
      const origin = bn.getWorldPosition(new THREE.Vector3());
      a.copy(origin);
      const r = thick * size;
      let lies;
      if (en) {
        en.getWorldPosition(b);
        lies = b.clone().sub(a).normalize();
      } else {
        // (the head: a ball above where the neck meets it, the way the neck points)
        bn.parent.getWorldPosition(b);
        lies = a.clone().sub(b).normalize();
        b.copy(lies).multiplyScalar(r * 1.1).add(a);
        a.copy(b);
      }
      const long = a.distanceTo(b);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const mass = kg * size ** 3;
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(mid.x, mid.y, mid.z).setLinvel(speed.x * 0.85, speed.y, speed.z * 0.85).setLinearDamping(0.4).setAngularDamping(name === 'hips' || name === 'chest' ? 2.2 : 3.2).setCcdEnabled(true),
      );
      const shape = long > 2 * r + 0.01 ? RAPIER.ColliderDesc.capsule(long / 2 - r, r) : RAPIER.ColliderDesc.ball(Math.max(r, long / 2));
      if (long > 1e-4) q.setFromUnitVectors(UP, u.subVectors(b, a).normalize()); // (a rod is made upright: it is turned to lie along the bone)
      else q.identity();
      world.createCollider(shape.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setMass(mass).setFriction(0.9).setRestitution(0.02).setCollisionGroups(groups), body);
      const reach = Math.max(long, 0.16);
      const part = {
        name, how, body, bone: bn, mid, kg: mass, origin, lies,
        turn0: bn.getWorldQuaternion(new THREE.Quaternion()),
        off: origin.clone().sub(mid),
        far: en ? en.getWorldPosition(new THREE.Vector3()) : null,
        hangs: from ? parts[from] : null,
        loose: stood[name] ?? null,
        heavy: (mass * reach * reach) / 3, // (how hard it is to turn about its joint: a rod about its end)
        spin: SPIN[name] ?? SPIN_LIMB,
      };
      parts[name] = part;
      order.push(part);
      if (!from) continue;
      // joined to what it hangs from, at this bone's own beginning (told to each of the two from its own middle;
      // every weight is made square to the world, so a direction is the same told to either)
      const p = parts[from];
      const at1 = origin.clone().sub(p.mid);
      const at2 = origin.clone().sub(mid);
      if (HINGED[how]) {
        const H = HINGED[how];
        // (the line it bends about: across the body, from its right side to its left, square to its own length. Turning
        // the right-hand way about that line is bending forward.)
        bone(z.model, how === 'neck' ? 'LeftArm' : 'LeftUpLeg').getWorldPosition(u);
        bone(z.model, how === 'neck' ? 'RightArm' : 'RightUpLeg').getWorldPosition(w);
        axis.subVectors(u, w);
        axis.addScaledVector(lies, -axis.dot(lies));
        if (axis.lengthSq() < 1e-6) axis.set(Math.cos(z.group.rotation.y), 0, -Math.sin(z.group.rotation.y));
        axis.normalize();
        const link = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(origin.x, origin.y, origin.z).setLinvel(speed.x * 0.85, speed.y, speed.z * 0.85).setAngularDamping(3));
        world.createCollider(RAPIER.ColliderDesc.ball(0.03).setMass(H.kg * size ** 3).setCollisionGroups(0), link); // (it has weight, and touches nothing)
        extra.push(link);
        const lines = { along: lies, side: axis.clone(), fore: new THREE.Vector3().crossVectors(axis, lies).normalize() };
        // (how far it is bent about `side` already, against standing: that much of its range is used. It is never
        // held to less than how it is now.)
        let bent = 0;
        if (stood[name]) {
          u.copy(stood[name].straight).applyQuaternion(p.turn0);
          bent = Math.atan2(w.crossVectors(u, lies).dot(axis), u.dot(lies));
        }
        const range = ([line, lo, hi]) => (line === 'side' ? [Math.min(lo - bent, -0.05), Math.max(hi - bent, 0.05)] : [lo, hi]);
        const turn = world.createImpulseJoint(RAPIER.JointData.revolute(xyz(at1), { x: 0, y: 0, z: 0 }, xyz(lines[H.first[0]])), p.body, link, true);
        turn.setLimits(...range(H.first));
        const bend = world.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, xyz(at2), xyz(lines[H.second[0]])), link, body, true);
        bend.setLimits(...range(H.second));
        part.bent = bent;
        turn.setContactsEnabled(false);
        bend.setContactsEnabled(false);
        part.hinges = [turn, bend];
        continue;
      }
      let joint;
      if (LOOSE[how]) joint = world.createImpulseJoint(RAPIER.JointData.spherical(xyz(at1), xyz(at2)), p.body, body, true);
      else {
        // an elbow or a knee: it bends about one line only, from straight to folded. The line is square to the two
        // bones if they are bent already; if they are straight, it is the line that folds a knee backward and an
        // elbow forward. How far it is bent now is counted in what it has left either way.
        u.copy(p.lies); // (the bone above, the way it runs)
        w.copy(lies); // (this bone)
        let bent = Math.acos(THREE.MathUtils.clamp(u.dot(w), -1, 1));
        if (bent > 0.15) axis.crossVectors(u, w).normalize();
        else {
          const fwd = a.set(Math.sin(z.group.rotation.y), 0, Math.cos(z.group.rotation.y));
          axis.crossVectors(u, how === 'knee' ? fwd.negate() : fwd);
          if (axis.lengthSq() < 1e-4) axis.set(Math.cos(z.group.rotation.y), 0, -Math.sin(z.group.rotation.y));
          axis.normalize();
          bent = 0;
        }
        joint = world.createImpulseJoint(RAPIER.JointData.revolute(xyz(at1), xyz(at2), xyz(axis)), p.body, body, true);
        joint.setLimits(-bent, FOLD[how] - bent);
        part.hinge = joint;
      }
      joint.setContactsEnabled(false);
    }
    if (shove) {
      // (the round goes into whichever weight is nearest where it went in, and no harder than that weight can take
      // without being thrown across the room)
      let near = order[0], by = Infinity;
      for (const p of order) {
        const d = p.mid.distanceToSquared(shove.point);
        if (d < by) [near, by] = [p, d];
      }
      const hard = Math.min(shove.hard, 4.2 * near.kg);
      near.body.applyImpulseAtPoint({ x: shove.dir.x * hard, y: shove.dir.y * hard + 0.1 * hard, z: shove.dir.z * hard }, xyz(shove.point), true);
    }
    const doll = { z, parts: order, extra, t: 0, done: false, most: {} };
    doll.began = () => Object.fromEntries(order.filter((p) => p.began).map((p) => [p.name, p.began]));
    live.add(doll);
    return doll;
  }
  /** Its weights taken away: it stays as it lies (or is about to be stood up again). */
  function free(doll) {
    if (!doll || doll.done) return;
    for (const p of doll.parts) world.removeRigidBody(p.body);
    for (const x of doll.extra) world.removeRigidBody(x);
    doll.done = true;
    live.delete(doll);
  }
  /**
   * What holds a body together besides its joints, for a moment `dt` long: each loose joint pushed back inside its
   * limits, every joint pulled toward how it was at death by what tone is left, and nothing let spin too fast.
   */
  function hold(doll, dt) {
    const tone = 0.05 + 0.95 * Math.max(0, 1 - doll.t / 0.67) ** 2;
    for (const p of doll.parts) {
      const P = p.hangs;
      const rc = p.body.rotation();
      const wc = p.body.angvel();
      if (P) {
        const rp = P.body.rotation();
        const wp = P.body.angvel();
        qa.set(rp.x, rp.y, rp.z, rp.w); // how what it hangs from has turned since death
        qb.set(rc.x, rc.y, rc.z, rc.w); // and how it has
        w.set(wc.x - wp.x, wc.y - wp.y, wc.z - wp.z); // how fast it is turning against what it hangs from
        torque.set(0, 0, 0);
        if (p.loose) {
          const L = p.loose;
          const hard = p.heavy * STIFF * STIFF, slow = 2 * p.heavy * STIFF;
          // (where the middle of its range now points, and where its bone does)
          pq.copy(qa).multiply(P.turn0);
          a.copy(L.middle).applyQuaternion(pq);
          b.copy(p.lies).applyQuaternion(qb);
          const out = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
          // (how it was at death, and how much of that is still allowed beyond the true limit)
          const still = 1; // (for good: closing it to the true limit pushed a crawler's arms, stretched out ahead of it, down into the floor, and it never lay still)
          if (!p.began) p.began = [out, 0];
          const may = L.swing + Math.max(0, p.began[0] + 0.06 - L.swing) * still;
          if (out > may) {
            axis.crossVectors(a, b);
            if (axis.lengthSq() > 1e-8) {
              axis.normalize();
              torque.addScaledVector(axis, Math.max(-p.heavy * PUSH, -hard * (out - may) - slow * Math.max(0, w.dot(axis))));
            }
          }
          // (how far it is turned about its own length, against how it stands in the file)
          qc.copy(qb).multiply(p.turn0); // its bone now
          q.copy(pq).invert().multiply(qc); // against the bone it hangs from
          q.premultiply(pq.copy(L.rel).invert()); // and that against standing
          if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          const twisted = 2 * Math.atan2(q.x * L.along.x + q.y * L.along.y + q.z * L.along.z, q.w);
          if (p.began[1] === 0) p.began[1] = twisted || 1e-6;
          const round = L.twist + Math.max(0, Math.abs(p.began[1]) + 0.06 - L.twist) * still;
          if (Math.abs(twisted) > round) {
            const way = Math.sign(twisted);
            torque.addScaledVector(b, -way * Math.min(p.heavy * PUSH, hard * (Math.abs(twisted) - round) + slow * Math.max(0, way * w.dot(b))));
          }
          doll.most[p.name] = [Math.max(doll.most[p.name]?.[0] ?? 0, out), Math.max(doll.most[p.name]?.[1] ?? 0, Math.abs(twisted))];
          // tone: toward how it was turned against what it hangs from when it died (then, not at all)
          q.copy(qa).invert().multiply(qb);
          if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          const s = Math.hypot(q.x, q.y, q.z);
          if (s > 1e-5) {
            const turned = 2 * Math.atan2(s, q.w);
            axis.set(q.x / s, q.y / s, q.z / s).applyQuaternion(qa);
            torque.addScaledVector(axis, -p.heavy * TONE * TONE * tone * turned);
          }
          torque.addScaledVector(w, -1.6 * p.heavy * TONE * tone);
          if (p.hinges) {
            // (a neck or a waist: the hinges hold it, and their own springs are its tone. It is only measured here.)
            for (const hinge of p.hinges) hinge.configureMotorPosition(0, TONE * TONE * tone, 1.6 * TONE * tone);
          } else {
            p.body.applyTorqueImpulse({ x: torque.x * dt, y: torque.y * dt, z: torque.z * dt }, true);
            P.body.applyTorqueImpulse({ x: -torque.x * dt, y: -torque.y * dt, z: -torque.z * dt }, true);
          }
        } else if (p.hinge) p.hinge.configureMotorPosition(0, TONE * TONE * tone, 1.6 * TONE * tone); // (an elbow or a knee: the hinge's own spring)
      }
      const fast = Math.hypot(wc.x, wc.y, wc.z);
      if (fast > p.spin) p.body.setAngvel({ x: (wc.x * p.spin) / fast, y: (wc.y * p.spin) / fast, z: (wc.z * p.spin) / fast }, true);
    }
  }
  /** The bones of a body, turned as its weights now are. */
  function pose(doll) {
    for (const p of doll.parts) {
      const t = p.body.translation();
      const r = p.body.rotation();
      q.set(r.x, r.y, r.z, r.w);
      if (p.name === 'hips') {
        a.copy(p.off).applyQuaternion(q).add(t);
        p.bone.parent.updateWorldMatrix(true, false);
        p.bone.position.copy(p.bone.parent.worldToLocal(a));
      }
      q.multiply(p.turn0); // (the weight was made square to the world: its turning since, on top of how the bone was turned then)
      p.bone.parent.getWorldQuaternion(pq);
      p.bone.quaternion.copy(pq.invert().multiply(q));
    }
  }
  /** Time goes by for every body that is still falling or settling (in pieces no longer than a ninetieth of a second). */
  function step(dt) {
    if (!live.size) return;
    const n = Math.max(1, Math.min(4, Math.ceil(dt / (1 / 90))));
    const h = Math.max(dt, 1e-4) / n;
    for (let i = 0; i < n; i++) {
      for (const doll of live) hold(doll, h);
      world.timestep = h;
      world.step();
    }
    for (const doll of live) {
      doll.t += dt;
      pose(doll);
      if (doll.t > 9 || (doll.t > 1.5 && doll.parts.every((p) => p.body.isSleeping()))) free(doll);
    }
  }
  rag.rest = rest;
  rag.make = make;
  rag.free = free;
  rag.step = step;
  rag.live = live;
  return rag;
}
