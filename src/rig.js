// The wearer and the camera on their chest. You steer the body; the camera is strapped to it, so it lags a turn,
// overshoots a little, dips with every footfall and rolls from foot to foot. That motion, more than any shader, is
// what makes the picture read as worn footage.
import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);
const ray = new THREE.Raycaster();
ray.firstHitOnly = true;

export function createRig(camera, solid, { start, yaw = 0, things = null }) {
  const rig = {
    pos: new THREE.Vector3(start[0], start[1], start[2]), // the feet
    vel: new THREE.Vector3(),
    yaw: THREE.MathUtils.degToRad(yaw),
    pitch: 0,
    // where the camera actually points: chases yaw and pitch on a loose spring
    camYaw: THREE.MathUtils.degToRad(yaw),
    camPitch: 0,
    yawVel: 0,
    pitchVel: 0,
    roll: 0,
    stride: 0,
    kick: 0,
    kickVel: 0,
    /** the floor shaken under the wearer: a short shudder of the camera (radians of tip) */
    quake: 0,
    quakeVel: 0,
    quakeSide: 1,
    grounded: true,
    /** how far the torso leans over, -1 (left) to 1 (right), and how much of the walking is sideways (the same) */
    lean: 0,
    leanVel: 0,
    /** what the hands ask for: lean (-1, 0, 1), a stick's push (x right, y ahead; up to 1), hurrying */
    leanInput: 0,
    stick: { x: 0, y: 0 },
    run: false,
    strafe: 0,
    vy: 0,
    height: 1.42,
    keys: new Set(),
    /** A fixed view for stills: { x, y, z, yaw, pitch } in degrees, or null. */
    view: null,
    /** The camera set down somewhere and not worn (the title): { pos, quat, mix } where mix 1 is wholly there, 0 worn. */
    set: null,
    /** How much of the wearer's movement the picture shows, 0 to 1 (a setting: the sway, the dip at each step, the shudders). */
    motion: 1,
    /** Killed (game.js): nothing the hands ask for is done, and the camera goes down to the floor with the body. */
    dead: false,
    down: 0,
    /** Where the feet may not go, if anywhere: (x, z, the floor's height there) => true to refuse the step. */
    shut: null,
  };

  const hit = (origin, dir, far) => {
    ray.set(origin, dir);
    ray.far = far;
    const h = ray.intersectObjects(solid, false);
    return h.length ? h[0] : null;
  };
  const o = new THREE.Vector3();
  const d = new THREE.Vector3();
  const n = new THREE.Vector3();
  const groundAt = (x, y, z) => {
    const h = hit(o.set(x, y + 0.55, z), DOWN, 3);
    return h ? h.point.y : null;
  };
  rig.groundAt = groundAt;

  /** Moves the feet by (dx, dz), sliding along whatever is in the way. */
  function move(dx, dz) {
    // (furniture and piles first: on the ground floor, only as much of the step as keeps a body's half width off them)
    if (things && rig.pos.y < 0.35) [dx, dz] = things.hold(rig.pos.x, rig.pos.z, dx, dz, 0.24);
    for (let pass = 0; pass < 3; pass++) {
      const len = Math.hypot(dx, dz);
      if (len < 1e-6) return;
      d.set(dx / len, 0, dz / len);
      let blocked = null;
      for (const h of [0.42, 1.0, 1.55]) {
        const got = hit(o.set(rig.pos.x, rig.pos.y + h, rig.pos.z), d, len + 0.32);
        if (got && (!blocked || got.distance < blocked.distance)) blocked = got;
      }
      if (!blocked) {
        rig.pos.x += dx;
        rig.pos.z += dz;
        return;
      }
      const free = Math.max(0, blocked.distance - 0.32);
      rig.pos.x += d.x * free;
      rig.pos.z += d.z * free;
      // what is left of the step, with the part going into the wall taken out
      n.copy(blocked.face.normal).transformDirection(blocked.object.matrixWorld);
      n.y = 0;
      if (n.lengthSq() < 1e-6) return;
      n.normalize();
      const rest = len - free;
      const rx = d.x * rest;
      const rz = d.z * rest;
      const into = rx * n.x + rz * n.z;
      dx = rx - n.x * into;
      dz = rz - n.z * into;
    }
  }

  /**
   * Something heavy has come down on the floor nearby (`level` 0 to 1): the camera shudders, three quarters of a degree
   * at the very most (your own running step rolls it twice that) and gone in a fifth of a second, tipping to one side and then the other at each.
   */
  rig.shake = (level) => {
    rig.quakeVel -= 1.0 * Math.min(1, level);
    rig.quakeSide = -rig.quakeSide;
  };
  rig.update = (dt) => {
    const k = rig.keys;
    const run = k.has('ShiftLeft') || k.has('ShiftRight') || rig.run;
    // Leaning (Q and E, or a pad's shoulder buttons): the torso tips over from the hips to look round a corner, feet where they are. The camera
    // is on that torso, so it swings out to the side, drops a little and rolls. A wall on that side stops the lean
    // short (nobody leans into plaster), and there is no leaning at a run.
    const want = run ? 0 : Math.sign(rig.leanInput);
    let room = 1;
    if (want) {
      const got = hit(o.set(rig.pos.x, rig.pos.y + 1.25, rig.pos.z), n.set(Math.cos(rig.yaw) * want, 0, -Math.sin(rig.yaw) * want), 0.8);
      if (got) room = Math.max(0, Math.min(1, (got.distance - 0.3) / 0.28));
    }
    if (want !== rig.leanWant) {
      rig.leanWant = want;
      if (want) rig.onLean?.();
    }
    rig.leanVel += ((want * room - rig.lean) * 121 - rig.leanVel * 18.5) * dt;
    rig.lean += rig.leanVel * dt;
    // (hurrying is a run of 4.4 m/s as measured, tools/run-speed.mjs: faster than everything that comes at you but the
    // sprint. It was 3.6, slower than all of them. Backward it is 0.6 of that, and sideways 0.85: nobody runs backward.)
    let speed = (run ? 4.1 : 1.55) * (1 - 0.3 * Math.abs(rig.lean));
    let fx = 0;
    let fz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fz -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) fx += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) fx -= 1;
    fx += rig.stick.x;
    fz += rig.stick.y;
    if (rig.dead) {
      // (down: the body goes where it is pushed, and looks where it fell)
      fx = fz = 0;
      rig.deadLook ??= [rig.yaw, rig.pitch];
      [rig.yaw, rig.pitch] = rig.deadLook;
    } else rig.deadLook = null;
    rig.down += ((rig.dead ? 1 : 0) - rig.down) * (1 - Math.exp(-dt * (rig.dead ? 3.2 : 30)));
    const len = Math.max(1, Math.hypot(fx, fz)); // (a stick pushed part of the way walks slower)
    if (run) speed *= fz < -0.1 ? 0.6 : fz < 0.1 && Math.abs(fx) > 0.1 ? 0.85 : 1;
    const sy = Math.sin(rig.yaw);
    const cy = Math.cos(rig.yaw);
    // yaw 0 looks down -z; +yaw turns left
    const wantX = ((-sy * fz + cy * fx) / len) * speed;
    const wantZ = ((-cy * fz - sy * fx) / len) * speed;
    const grip = 1 - Math.exp(-dt * 9);
    rig.vel.x += (wantX - rig.vel.x) * grip;
    rig.vel.z += (wantZ - rig.vel.z) * grip;
    const before = rig.pos.clone();
    move(rig.vel.x * dt, rig.vel.z * dt);
    let ground = groundAt(rig.pos.x, rig.pos.y, rig.pos.z);
    if (rig.shut && ground !== null && rig.shut(rig.pos.x, rig.pos.z, ground)) {
      // (a step onto what is shut is not taken)
      rig.pos.x = before.x;
      rig.pos.z = before.z;
      rig.vel.x = rig.vel.z = 0;
      ground = groundAt(rig.pos.x, rig.pos.y, rig.pos.z);
    }
    if (ground !== null && rig.pos.y - ground < 0.3 && rig.vy <= 0) {
      // feet on something: follow it, quickly up a step and a touch slower down one
      const to = ground - rig.pos.y;
      rig.pos.y += to * (1 - Math.exp(-dt * (to > 0 ? 22 : 16)));
      rig.vy = 0;
      rig.grounded = true;
    } else {
      rig.vy -= 9.8 * dt;
      rig.pos.y += rig.vy * dt;
      rig.grounded = false;
      if (ground !== null && rig.pos.y < ground) {
        rig.pos.y = ground;
        rig.kickVel -= Math.min(3, -rig.vy) * 0.9;
        rig.vy = 0;
      }
      if (rig.pos.y < -20) rig.pos.set(start[0], start[1], start[2]);
    }
    const moved = Math.hypot(rig.pos.x - before.x, rig.pos.z - before.z);
    const pace = moved / Math.max(dt, 1e-5);
    // footfalls: each one drops the camera and throws it a little forward
    // sideways and backwards the steps are shorter: a side step is a shuffle, not a stride
    const side = (rig.vel.x * cy - rig.vel.z * sy) / 1.55;
    const ahead = -(rig.vel.x * sy + rig.vel.z * cy) / 1.55;
    const sideShare = Math.abs(side) / (Math.abs(side) + Math.abs(ahead) + 0.05);
    rig.strafe += (Math.max(-1, Math.min(1, side)) - rig.strafe) * (1 - Math.exp(-dt * 7));
    const stepLength = (run ? 1.05 : 0.72) * (1 - 0.3 * sideShare) * (ahead < -0.2 ? 0.85 : 1);
    const was = Math.floor(rig.stride);
    if (rig.grounded) rig.stride += moved / stepLength;
    if (Math.floor(rig.stride) !== was) {
      rig.kickVel -= (run ? 1.5 : 0.75) * Math.min(1, pace / 1.2);
      rig.footfall?.(run ? 0.5 : 0.3);
    }
    rig.kickVel += (-rig.kick * 140 - rig.kickVel * 13) * dt;
    rig.kick += rig.kickVel * dt;
    // (the shudder: eight to the second, lightly damped; stepped finely, being quick for a frame)
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      rig.quakeVel += (-rig.quake * 2500 - rig.quakeVel * 22) * h;
      rig.quake += rig.quakeVel * h;
    }

    // the camera chases the body on a spring: quick, not quite damped
    const spring = (value, vel, target, w, z) => {
      const a = (target - value) * w * w - vel * 2 * z * w;
      vel += a * dt;
      return [value + vel * dt, vel];
    };
    [rig.camYaw, rig.yawVel] = spring(rig.camYaw, rig.yawVel, rig.yaw, 17, 0.62);
    [rig.camPitch, rig.pitchVel] = spring(rig.camPitch, rig.pitchVel, rig.pitch, 15, 0.6);

    if (rig.view) {
      const v = rig.view;
      camera.position.set(v.x, v.y, v.z);
      camera.rotation.set(THREE.MathUtils.degToRad(v.pitch ?? 0), THREE.MathUtils.degToRad(v.yaw ?? 0), 0, 'YXZ');
      camera.updateMatrixWorld();
      return;
    }
    const amount = Math.min(1, pace / 1.5) * rig.motion;
    const phase = rig.stride * Math.PI;
    const time = performance.now() / 1000;
    const sway = Math.sin(phase) * 0.018 * amount * (run ? 1.6 : 1);
    // lowest as each foot lands, highest in mid-step, and round at both ends: with a corner in it (as it had, at the
    // top of every step) the whole picture trots
    const bob = -(0.5 + 0.5 * Math.cos(phase * 2)) * 0.017 * amount * (run ? 1.6 : 1);
    const breath = Math.sin(time * 1.6) * 0.004;
    // a chest only tips part of the way the eyes do
    const pitch = rig.camPitch * 0.72 + (rig.kick * 0.06 + rig.quake) * rig.motion + breath * 0.6 + Math.sin(phase * 2) * 0.004 * amount;
    const yaw = rig.camYaw + Math.sin(phase) * 0.012 * amount;
    rig.roll += ((Math.sin(phase) * 0.016 * amount * (run ? 1.7 : 1) - rig.yawVel * 0.012) - rig.roll) * (1 - Math.exp(-dt * 12));
    const right = d.set(Math.cos(yaw), 0, -Math.sin(yaw));
    // (killed, the chest it is strapped to goes down onto the floor, on its side)
    const fell = rig.down * rig.down * (3 - 2 * rig.down);
    camera.position.set(rig.pos.x, rig.pos.y + rig.height * (1 - 0.84 * fell) + (bob + (rig.kick * 0.05 + rig.quake * 1.2) * rig.motion + breath) * (1 - fell), rig.pos.z).addScaledVector(right, sway);
    // (the lens sits a hand's breadth in front of the spine)
    camera.position.x += -Math.sin(yaw) * 0.12;
    camera.position.z += -Math.cos(yaw) * 0.12;
    // the lean: the camera half a metre up a torso tipped over from the hips, which shift a little the same way.
    // And into a side step the body tips a touch, as it does to push off.
    const tip = rig.lean * 0.34;
    camera.position.x += Math.cos(yaw) * (Math.sin(tip) * 0.5 + rig.lean * 0.09);
    camera.position.z += -Math.sin(yaw) * (Math.sin(tip) * 0.5 + rig.lean * 0.09);
    camera.position.y -= (1 - Math.cos(tip)) * 0.5 + Math.abs(rig.lean) * 0.015;
    rig.bodyRoll = -tip * 0.85 - rig.strafe * 0.016 * amount;
    camera.rotation.set(pitch * (1 - fell) + 0.16 * fell, yaw, rig.roll + rig.bodyRoll + rig.quake * 0.5 * rig.quakeSide * rig.motion * (1 - fell) + 1.18 * fell, 'YXZ');
    if (rig.set) {
      camera.position.lerp(rig.set.pos, rig.set.mix);
      camera.quaternion.slerp(rig.set.quat, rig.set.mix);
    }
    camera.updateMatrixWorld();
  };
  return rig;
}
