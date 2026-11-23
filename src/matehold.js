// How one of the others holds their pistol (mates.js shows them; tools/hands.html looks at their hands closely, in
// plain light, with this same code).
//
// The figure's recordings have the arms about where a pistol held in both hands would have them, and no more: the
// fingers are half open, the thumb stands where the slide is, and the left hand cups under the right. So the
// recordings say where the pistol is, roughly, and everything else is made here, each frame, after the recording has
// been applied:
//   - the pistol sits in the right hand as that hand is in the recording, turned to point exactly where its owner is
//     pointing it (its rounds and its torch go that way); aiming, it is brought up to the eye;
//   - a round kicks it up and back; a reload tips it over and brings it in;
//   - both arms are then bent (shoulder and elbow) so that each hand is on the pistol where a hand goes: the right on
//     the grip, the left wrapped round the right from the other side. In a reload the left hand goes to the belt for
//     a magazine and brings it up into the grip;
//   - the fingers are closed round the grip: three of the right hand's on the front of it and the first along the
//     frame (on the trigger when aiming or firing), the left hand's over them, both thumbs forward along the left side.
import * as THREE from 'three';

const D = Math.PI / 180;
// Which way the right hand points a pistol, in the hand's own frame (wrist to knuckles is its +Y, the thumb's side its
// +X, the palm faces its +Z): measured on the figure standing with it raised (tools/rig_mate.py's report).
const MOUNT_F = new THREE.Vector3(-0.069, 0.975, 0.213).normalize(), MOUNT_U = new THREE.Vector3(0.998, 0.07, 0.004).normalize();

/** Everything that was set by looking (tools/hands.html, tools/hands-shots.mjs). Metres and degrees. */
export const HOLD = {
  // the pistol's middle, in the right hand's frame
  mount: [0.01, 0.128, 0.03],
  // and turned from how the hand points it: about its own right (muzzle up), its own up (muzzle left), its barrel
  mountTurn: [0, 0, 0],
  // the fingers: for each joint from the knuckle out, how far it is closed (and, for the first, spread)
  right: {
    index: [[6, 0, -2], [10, 0, 0], [6, 0, 0]], trigger: [[38, 0, 2], [55, 0, 0], [12, 0, 0]],
    middle: [[62, 0, 2], [88, 0, 0], [38, 0, 0]], ring: [[66, 0, 0], [88, 0, 0], [40, 0, 0]], pinky: [[70, 0, -3], [84, 0, 0], [42, 0, 0]],
    // (the thumb: which way each of its joints lies, in the pistol's frame: its right, its up, back along its barrel)
    thumb: [[-0.93, 0.2, 0.25], [-0.3, 0.05, -0.95], [0, 0, -1]],
  },
  left: {
    // the left wrist, in the pistol's frame (its right, its up, back along its barrel), and which way that hand's
    // fingers and palm face there
    at: [-0.078, -0.075, 0.1], fingers: [0.5, 0.42, -0.76], palm: [0.85, 0.2, 0.48],
    index: [[58, 0, 0], [70, 0, 0], [30, 0, 0]], middle: [[60, 0, 0], [72, 0, 0], [30, 0, 0]], ring: [[62, 0, 0], [72, 0, 0], [30, 0, 0]], pinky: [[64, 0, 0], [70, 0, 0], [30, 0, 0]],
    thumb: [[-0.3, 0.25, -0.9], [0, 0.1, -1], [0.05, 0, -1]],
    // (closed on a magazine it is carrying)
    fist: [[74, 0, 0], [84, 0, 0], [40, 0, 0]],
    // a magazine pushed home: the wrist behind and under the grip, the palm up under the magazine's foot. It comes up
    // to there along the grip, from so far below
    magAt: [-0.035, -0.1, 0.135], magFingers: [0.35, 0.25, -0.9], magPalm: [0, 1, 0.15], travel: 0.11,
    // and at the belt for it, from the hips (to its left, up, ahead): fingers down, palm in toward the body
    pouch: [0.19, 0.15, 0.12], pouchFingers: [0.1, -0.95, 0.25], pouchPalm: [-0.5, 0, -0.85],
  },
  // aiming: the pistol's middle from the eye that sights it (ahead, below), and how far toward that it comes
  eye: [0.36, 0.078], raise: 1,
  // a round: how far the muzzle flips up, the pistol comes back and rises
  kick: [11, 0.014, 0.004],
  // a reload: the pistol tipped (muzzle up, rolled over to the left), brought back and in
  tip: [28, -35], draw: [0.09, -0.02, 0.03],
};

const merge = (into, from) => {
  for (const [k, v] of Object.entries(from)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && into[k]) merge(into[k], v);
    else into[k] = v;
  }
  return into;
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * For bones that are turned further each frame from where a recording left them. A recording only writes a bone when
 * its value for it has changed, so on a frame where it has not (a clip held at its end, a clock that has stopped) the
 * bone still has last frame's turn on it, and turning it again would add to that. `keeper.fresh()` goes before the
 * turning (and says whether anything had to be put back), `keeper.done()` after it.
 */
export function keep(bones) {
  const list = bones.filter(Boolean).map((bone) => ({ bone, was: bone.quaternion.clone(), wrote: null }));
  return {
    fresh() {
      let any = false;
      for (const k of list) {
        if (k.wrote && k.bone.quaternion.equals(k.wrote)) {
          k.bone.quaternion.copy(k.was);
          any = true;
        } else k.was.copy(k.bone.quaternion);
      }
      return any;
    },
    done() {
      for (const k of list) (k.wrote ??= new THREE.Quaternion()).copy(k.bone.quaternion);
    },
  };
}

/**
 * `model`: the figure (its bones named mixamorig<Name>). `gun`: the pistol, its barrel along its own -Z, its middle at
 * its origin (it is put in the world, not on the figure). `mag`: the part of it that is its magazine, if it has one to
 * show leaving and coming back.
 */
export function createHold({ model, gun, mag = null, spare = null, set = null }) {
  const P = merge(JSON.parse(JSON.stringify(HOLD)), set ?? {});
  const bone = (n) => model.getObjectByName('mixamorig' + n);
  const arms = {};
  for (const side of ['Right', 'Left']) {
    arms[side] = {
      upper: bone(side + 'Arm'), lower: bone(side + 'ForeArm'), hand: bone(side + 'Hand'),
      fingers: Object.fromEntries(['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].map((f) => [f.toLowerCase(), [1, 2, 3].map((i) => bone(`${side}Hand${f}${i}`))])),
    };
  }
  const R = arms.Right, L = arms.Left;
  const hips = bone('Hips'), eyes = [bone('RightEye'), bone('LeftEye')], head = bone('Head');
  const ok = !!(R.upper && R.lower && R.hand && L.upper && L.lower && L.hand);
  const kept = keep([R.upper, R.lower, R.hand, L.upper, L.lower, L.hand]);
  // how each bone lies when nothing has turned it (the fingers are closed from there)
  const rest = new Map();
  {
    const world = new Map();
    model.traverse((o) => {
      if (o.isSkinnedMesh) o.skeleton.bones.forEach((b, i) => world.has(b) || world.set(b, o.skeleton.boneInverses[i].clone().invert()));
    });
    const p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const [b, m] of world) {
      const pw = world.get(b.parent), q = new THREE.Quaternion();
      (pw ? pw.clone().invert().multiply(m) : m).decompose(p, q, s);
      rest.set(b, q);
    }
  }
  const e = new THREE.Euler(), qe = new THREE.Quaternion();
  const close = (bones, turns, more = null, k = 0) => {
    for (let i = 0; i < 3; i++) {
      const b = bones[i], r = rest.get(b);
      if (!b || !r) continue;
      const t = turns[i], u = more ? more[i] : t;
      e.set((t[0] + (u[0] - t[0]) * k) * D, (t[1] + (u[1] - t[1]) * k) * D, (t[2] + (u[2] - t[2]) * k) * D, 'ZXY');
      b.quaternion.copy(r).multiply(qe.setFromEuler(e));
    }
  };

  /** A thumb laid joint by joint along `dirs` (in the pistol's frame), by the least turn from how each joint lies at rest. `toHand` turns the pistol's frame into the hand's. */
  const cand = new THREE.Quaternion(), parentQ = new THREE.Quaternion(), y0 = new THREE.Vector3(), d0 = new THREE.Vector3(), qt = new THREE.Quaternion();
  const lay = (bones, dirs, toHand) => {
    parentQ.identity();
    for (let i = 0; i < 3; i++) {
      const b = bones[i], r = rest.get(b);
      if (!b || !r) return;
      cand.copy(parentQ).multiply(r);
      y0.set(0, 1, 0).applyQuaternion(cand);
      d0.fromArray(dirs[i]).normalize().applyQuaternion(toHand);
      cand.premultiply(qt.setFromUnitVectors(y0, d0));
      b.quaternion.copy(parentQ).invert().multiply(cand);
      parentQ.copy(cand);
    }
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3();
  const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  /** Turns a bone by `turn`, a turn in the world. */
  const turnBone = (bn, turn) => {
    bn.parent.getWorldQuaternion(pq);
    bn.quaternion.premultiply(q2.copy(pq).invert().multiply(turn).multiply(pq));
    bn.updateWorldMatrix(false, true);
  };
  /** Bends an arm at the elbow and swings it at the shoulder until its wrist is at `to`, then turns the hand to `face`. */
  const reach = (arm, to, face) => {
    arm.upper.getWorldPosition(a);
    arm.lower.getWorldPosition(b);
    arm.hand.getWorldPosition(c);
    const la = a.distanceTo(b), lb = b.distanceTo(c);
    const want = THREE.MathUtils.clamp(a.distanceTo(to), Math.abs(la - lb) + 0.01, (la + lb) * 0.995);
    // the elbow: opened or closed, in the plane the arm is already bent in
    v.copy(a).sub(b).normalize();
    w.copy(c).sub(b).normalize();
    const now = Math.acos(THREE.MathUtils.clamp(v.dot(w), -1, 1));
    const then = Math.acos(THREE.MathUtils.clamp((la * la + lb * lb - want * want) / (2 * la * lb), -1, 1));
    n.crossVectors(v, w);
    if (n.lengthSq() < 1e-8) n.set(0, 1, 0);
    turnBone(arm.lower, q.setFromAxisAngle(n.normalize(), then - now));
    // the shoulder: the wrist swung onto the line to where it is wanted
    arm.hand.getWorldPosition(c);
    v.copy(c).sub(a).normalize();
    w.copy(to).sub(a).normalize();
    turnBone(arm.upper, q.setFromUnitVectors(v, w));
    // the hand
    arm.hand.parent.getWorldQuaternion(pq);
    arm.hand.quaternion.copy(pq.invert().multiply(face));
    arm.hand.updateWorldMatrix(false, true);
  };

  const hold = {
    P, ok, hand: R.hand, at: new THREE.Vector3(), forward: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0), muzzle: new THREE.Vector3(),
    aimed: 0, loading: 0,
  };
  const mount = new THREE.Matrix4(), unmount = new THREE.Matrix4(), G = new THREE.Matrix4(), M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const gp = new THREE.Vector3(), gq = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), tq = new THREE.Quaternion(), tp = new THREE.Vector3();
  const lp = new THREE.Vector3(), lq = new THREE.Quaternion(), mp = new THREE.Vector3(), mq = new THREE.Quaternion(), bp = new THREE.Vector3(), bq = new THREE.Quaternion();
  const gf = new THREE.Vector3(), gu = new THREE.Vector3(), gs = new THREE.Vector3(), eye = new THREE.Vector3();
  /** A hand's place and facing from the pistol: `at` in the pistol's frame, its fingers along `fingers`, its palm facing `palm`. */
  const handAt = (at, fingers, palm, outP, outQ, leftHanded) => {
    Y.fromArray(fingers).normalize();
    Z.fromArray(palm);
    Z.addScaledVector(Y, -Z.dot(Y)).normalize();
    X.crossVectors(Y, Z);
    M.makeBasis(X, Y, Z);
    outQ.setFromRotationMatrix(M).premultiply(gq);
    outP.fromArray(at).applyQuaternion(gq).add(gp);
    return leftHanded;
  };
  let magOut = false, carried = false;
  /** Nothing in hand any more (they are down): the pistol whole again, no magazine on its way. */
  hold.drop = () => {
    if (mag && magOut) mag.visible = !(magOut = false);
    carried = false;
    if (spare) spare.visible = false;
    hold.aimed = 0;
  };
  /** (for whoever is setting it by looking) */
  hold.set = (more) => merge(P, more);

  /**
   * After the recording has put the figure's bones where this frame has them (and its world matrices are up to date).
   * `aim`: which way they point it, in the world. `aiming`: whether they are sighting along it. `shot`: seconds since
   * their last round, or null. `reload`: seconds into a reload, or null. `empty`: that reload began with none left.
   */
  hold.update = ({ aim = null, aiming = false, shot = null, reload = null, dt = 0, plain = false, apart = false } = {}) => {
    if (!ok) return false;
    if (kept.fresh()) {
      R.upper.updateWorldMatrix(false, true);
      L.upper.updateWorldMatrix(false, true);
    }
    // where the recording has the pistol: in its right hand
    gf.copy(MOUNT_F);
    gu.copy(MOUNT_U).addScaledVector(gf, -MOUNT_U.dot(gf)).normalize();
    gs.crossVectors(gf, gu);
    mount.makeBasis(gs, gu, v.copy(gf).negate());
    if (P.mountTurn[0] || P.mountTurn[1] || P.mountTurn[2]) mount.multiply(M.makeRotationFromEuler(e.set(P.mountTurn[0] * D, P.mountTurn[1] * D, P.mountTurn[2] * D, 'YXZ')));
    mount.setPosition(P.mount[0], P.mount[1], P.mount[2]);
    unmount.copy(mount).invert();
    G.multiplyMatrices(R.hand.matrixWorld, mount);
    G.decompose(gp, gq, v);
    if (plain) {
      // (the recording as it is, the pistol in its right hand and nothing else done: to see what is being put right)
      gun?.position.copy(gp);
      gun?.quaternion.copy(gq);
      hold.at.copy(gp);
      hold.forward.set(0, 0, -1).applyQuaternion(gq);
      hold.up.set(0, 1, 0).applyQuaternion(gq);
      kept.done();
      return true;
    }
    // pointed where they point it
    if (aim) {
      v.set(0, 0, -1).applyQuaternion(gq);
      gq.premultiply(q.setFromUnitVectors(v, aim));
      // (about the wrist that holds it, which so stays where the recording has it: within the arm's reach)
      R.hand.getWorldPosition(w);
      gp.sub(w).applyQuaternion(q).add(w);
    }
    gf.set(0, 0, -1).applyQuaternion(gq);
    gu.set(0, 1, 0).applyQuaternion(gq);
    gs.set(1, 0, 0).applyQuaternion(gq);
    const busy = reload !== null && !apart ? smooth(0, 0.22, reload) * (1 - smooth(1.5, 1.95, reload)) : 0;
    hold.loading = busy;
    // brought up to the eye to sight along it
    const k = 1 - Math.exp(-dt * 9);
    hold.aimed += ((aiming && reload === null ? 1 : 0) - hold.aimed) * (dt > 0 ? k : 1);
    const up = hold.aimed * hold.aimed * (3 - 2 * hold.aimed) * P.raise;
    if (up > 0.001 && (eyes[0] || head)) {
      if (eyes[0] && eyes[1]) eyes[0].getWorldPosition(eye).lerp(eyes[1].getWorldPosition(w), 0.25);
      else head.getWorldPosition(eye).addScaledVector(gf, 0.09).y += 0.04;
      // (below the line of sight, squarely: not below in the world, or looking up would put it in the face)
      w.set(0, 1, 0).addScaledVector(gf, -gf.y).normalize();
      eye.addScaledVector(gf, P.eye[0]).addScaledVector(w, -P.eye[1]);
      gp.lerp(eye, up);
    }
    // a round's kick
    if (shot !== null && shot >= 0 && shot < 0.5) {
      const t = shot / 0.04, r = t * Math.exp(1 - t) * (1 - busy);
      gq.multiply(q.setFromAxisAngle(X.set(1, 0, 0), P.kick[0] * D * r));
      gp.addScaledVector(gf, -P.kick[1] * r).addScaledVector(gu, P.kick[2] * r);
    }
    // a reload: tipped up and over, and brought in
    if (busy > 0) {
      gp.addScaledVector(gf, -P.draw[0] * busy).addScaledVector(gu, P.draw[1] * busy).addScaledVector(gs, P.draw[2] * busy);
      gq.multiply(q.setFromEuler(e.set(P.tip[0] * D * busy, 0, P.tip[1] * D * busy, 'XYZ')));
    }
    gf.set(0, 0, -1).applyQuaternion(gq);
    gu.set(0, 1, 0).applyQuaternion(gq);
    G.compose(gp, gq, ONE);

    // the fingers
    const away = reload !== null && !apart ? smooth(0.3, 0.5, reload) * (1 - smooth(1.1, 1.3, reload)) : 0;
    const pull = Math.max(hold.aimed, shot !== null && shot < 0.3 ? 1 : 0) * (1 - busy);
    for (const f of ['middle', 'ring', 'pinky']) close(R.fingers[f], P.right[f]);
    close(R.fingers.index, P.right.index, P.right.trigger, pull);
    for (const f of ['index', 'middle', 'ring', 'pinky']) close(L.fingers[f], P.left[f], P.left.fist, away);

    // the right hand: where the pistol now is
    M.multiplyMatrices(G, unmount).decompose(tp, tq, v);
    reach(R, tp, tq);
    lay(R.fingers.thumb, P.right.thumb, q.copy(tq).invert().multiply(gq));
    // the left: on the pistol, or away for a magazine
    handAt(P.left.at, P.left.fingers, P.left.palm, lp, lq);
    lay(L.fingers.thumb, P.left.thumb, q.copy(lq).invert().multiply(gq));
    if ((reload !== null || apart) && hips) {
      if (apart) reload = 0;
      handAt(P.left.magAt, P.left.magFingers, P.left.magPalm, mp, mq);
      const home = smooth(0.9, 1.06, reload);
      mp.addScaledVector(v.set(0, 0.96, -0.28).applyQuaternion(gq), -P.left.travel * (1 - home));
      hips.getWorldQuaternion(q);
      bp.fromArray(P.left.pouch).applyQuaternion(q).add(hips.getWorldPosition(v));
      Y.fromArray(P.left.pouchFingers).applyQuaternion(q).normalize();
      Z.fromArray(P.left.pouchPalm).applyQuaternion(q);
      Z.addScaledVector(Y, -Z.dot(Y)).normalize();
      X.crossVectors(Y, Z);
      bq.setFromRotationMatrix(M.makeBasis(X, Y, Z));
      const down = apart ? 1 : smooth(0.08, 0.45, reload) * (1 - smooth(0.6, 0.9, reload)); // to the belt and back up
      const under = smooth(0.6, 0.9, reload) * (1 - smooth(1.12, 1.5, reload)); // under the grip, pushing it home
      lp.lerp(mp, under).lerp(bp, down);
      lq.slerp(mq, under).slerp(bq, down);
      const outNow = reload > 0.39 && reload < 1.06;
      if (mag && outNow !== magOut) mag.visible = !(magOut = outNow);
      carried = !apart && reload > 0.5 && reload < 1.06;
    } else {
      if (mag && magOut) mag.visible = !(magOut = false);
      carried = false;
    }
    reach(L, lp, lq);
    kept.done();
    // the magazine being brought: it rides in the left hand, where it would be were that hand pushing it home
    if (spare) {
      spare.visible = carried;
      if (carried) {
        Y.fromArray(P.left.magFingers).normalize();
        Z.fromArray(P.left.magPalm);
        Z.addScaledVector(Y, -Z.dot(Y)).normalize();
        X.crossVectors(Y, Z);
        q.setFromRotationMatrix(M.makeBasis(X, Y, Z)).invert();
        L.hand.getWorldQuaternion(spare.quaternion).multiply(q);
        L.hand.getWorldPosition(spare.position).sub(v.fromArray(P.left.magAt).applyQuaternion(spare.quaternion));
      }
    }

    hold.at.copy(gp);
    hold.forward.copy(gf);
    hold.up.copy(gu);
    hold.muzzle.copy(gp).addScaledVector(gf, 0.12);
    if (gun) {
      gun.position.copy(gp);
      gun.quaternion.copy(gq);
    }
    return true;
  };
  return hold;
}
