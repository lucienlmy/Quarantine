// The game with others in the building: up to four of you, each with a camera of their own.
//
// Nothing of the game alone is changed by any of this: alone, none of it is made (main.js makes it only where Patch
// gives the page rooms), and what the rest of the game asks of it (`game.coop`, `zombies.prey` ...) is unset.
//
// How it is shared. Every page plays its own player there and then, as alone: nobody's own walking, looking or
// shooting waits on anyone. Every page also moves its own copy of each of the creatures, by the same rules as alone,
// each after whichever of you it is said to be after. So the creatures cost nothing to keep in step but agreeing on
// a few things, which are said (net.js):
//   - each page, twenty times a second: where its player is, which way they look, what they are doing
//   - when it happens: a round fired (from where, which way, which of them it went into and where), a door paid for,
//     the power thrown, a crate opened, somebody down, somebody got up
//   - the host's page alone puts creatures in (game.js's waves) and says so; and ten times a second says where each
//     of its own copies is, how hurt, and whom it is after. The other pages ease their copies toward that, put in
//     any they lack and put down any that should be gone. The host is whoever Patch says: if they leave, the page
//     that is host next carries on from its own copies, which were never far off.
// A round that goes into one of them takes off what it takes off on every page (each hears of it), so who is hurt
// how much needs no keeper. A blow is felt only by whoever it lands on, on their own page.
//
// Down, not dead: the third blow puts you on the floor with your camera, as it does alone, but with any of the
// others still on their feet you are not dead. One of them standing over you for three seconds gets you up, as does
// the end of the wave. With all of you on the floor it is over.
import * as THREE from 'three';

const BEHIND = 0.12; // seconds behind what was last heard that the others are shown, so that they move evenly
// Where each of you begins: metres ahead of the start, and to its right. In the clear middle of the corridor: a pace
// to the right of the start there is a lump of plaster that a body cannot walk through, and the second of you began
// behind it.
const SEATS = [[0, 0], [0.6, -0.35], [-0.6, -0.2], [0.6, 0.3]];
const r2 = (v) => Math.round(v * 100) / 100;

export function createCoop({ net, rig, vm, game, audio, world, camera, doors, again, makeFigure = null, lights = null, onChange = () => {} }) {
  const zs = vm.zombies;
  const coop = { active: false, host: false, mates: new Map(), n: 0, said: 0 };
  const yaw0 = THREE.MathUtils.degToRad(world.meta.startYaw);
  const F = new THREE.Vector3(-Math.sin(yaw0), 0, -Math.cos(yaw0)), R = new THREE.Vector3(Math.cos(yaw0), 0, -Math.sin(yaw0));
  const now = () => performance.now() / 1000;
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  let snap = null, snapAt = 0, sent = 0, retarget = 0, wasDeath = null;

  // ---- who is here ----
  const standing = () => [...coop.mates.values()].filter((m) => m.live && !m.down && !m.quiet);
  const everyone = () => [rig, ...[...coop.mates.values()].filter((m) => m.live)];
  /** The others, as the room has them now: any who have come are made, any who have gone are taken away. */
  const roster = () => {
    const here = new Set();
    net.state.players.forEach((p, i) => {
      if (p.me) return void (coop.unit = i + 1);
      here.add(p.id);
      let m = coop.mates.get(p.id);
      if (!m) {
        m = { id: p.id, name: p.name.toUpperCase().slice(0, 14), unit: i + 1, pos: new THREE.Vector3(0, -50, 0), yaw: 0, pitch: 0, flags: 0, down: false, live: false, buf: [], figure: null };
        coop.mates.set(p.id, m);
      }
      m.unit = i + 1;
      m.name = p.name.toUpperCase().slice(0, 14);
    });
    for (const [id, m] of coop.mates) {
      if (here.has(id)) continue;
      m.figure?.dispose();
      coop.mates.delete(id);
      // (what was after them is after whoever is nearest now: the host says who, and until it does, you)
      for (const z of zs.all) if (z.prey === m) z.prey = null;
    }
    onChange();
  };

  // ---- what this page says of its own player ----
  const mine = () => {
    const flags = (rig.aiming ? 1 : 0) | (vm.torch.on ? 2 : 0) | (game.down || game.dead ? 4 : 0) | (vm.reloading ? 8 : 0) | (rig.run || rig.keys.has('ShiftLeft') || rig.keys.has('ShiftRight') ? 16 : 0) | (game.raising ? 32 : 0);
    return [Math.round(rig.pos.x * 100), Math.round(rig.pos.y * 100), Math.round(rig.pos.z * 100), Math.round(rig.yaw * 1000), Math.round(rig.pitch * 1000), flags, game.kills];
  };
  const heard = (m, p) => {
    const s = { t: now(), x: p[0] / 100, y: p[1] / 100, z: p[2] / 100, yaw: p[3] / 1000, pitch: p[4] / 1000, flags: p[5] };
    m.buf.push(s);
    m.kills = p[6] ?? 0;
    if (m.buf.length > 12) m.buf.shift();
    if (!m.live) {
      m.live = true;
      m.pos.set(s.x, s.y, s.z);
      m.yaw = s.yaw;
      onChange();
    }
    // (one just got up may be heard of as down once more, from before they knew: not believed for a second)
    const down = !!(s.flags & 4) && now() - (m.upAt ?? -9) > 1;
    if (down !== m.down) {
      m.down = down;
      onChange();
    }
  };
  /** Each of the others, put where they were a moment ago: between the two tellings either side of that moment. */
  const show = (dt) => {
    const t = now() - BEHIND;
    for (const m of coop.mates.values()) {
      const b = m.buf;
      if (!b.length) continue;
      let i = b.length - 1;
      while (i > 0 && b[i - 1].t > t) i--;
      const a = b[Math.max(0, i - 1)], c = b[i];
      const k = c.t > a.t ? THREE.MathUtils.clamp((t - a.t) / (c.t - a.t), 0, 1.25) : 1;
      m.pos.set(a.x + (c.x - a.x) * k, a.y + (c.y - a.y) * k, a.z + (c.z - a.z) * k);
      let turn = c.yaw - a.yaw;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      m.yaw = a.yaw + turn * k;
      m.pitch = a.pitch + (c.pitch - a.pitch) * k;
      m.flags = c.flags;
      // (nothing heard of them for some seconds: their page is hidden or gone, and they are not shown)
      m.quiet = now() - b[b.length - 1].t > 4;
      if (!m.figure && makeFigure) m.figure = makeFigure(m);
      m.figure?.update(dt, m);
    }
    // (their torches: the nearest three, for everything in the place to be lit by)
    if (lights) {
      const list = [...coop.mates.values()].filter((m) => m.figure && m.figure.power > 0).map((m) => ({ pos: m.figure.muzzle, dir: m.figure.aim, power: m.figure.power, far: m.figure.muzzle.distanceTo(camera.position) })).sort((a, b) => a.far - b.far);
      lights.update(list);
    }
  };

  // ---- the host's: whom each of them is after, and how they all stand ----
  const preyOf = (id) => (id === net.me ? null : coop.mates.get(id) ?? null);
  const idOf = (z) => (z.prey ? z.prey.id : net.me);
  /** Whom the next one put in is after: whoever of you on their feet has the fewest after them. */
  const pick = () => {
    const up = [];
    if (!game.down && !game.dead) up.push(null);
    for (const m of standing()) up.push(m);
    if (!up.length) return null;
    const count = (who) => zs.all.filter((z) => z.state !== 'gone' && z.state !== 'dead' && (z.prey ?? null) === who).length;
    let best = [], least = 99;
    for (const who of up) {
      const n = count(who);
      if (n < least) [least, best] = [n, [who]];
      else if (n === least) best.push(who);
    }
    return best[Math.floor(Math.random() * best.length)];
  };
  /** Now and then: one after somebody who is down or gone turns to whoever is nearest, as does one with somebody else much nearer. */
  const turnThem = () => {
    const up = [];
    if (!game.down && !game.dead) up.push(rig);
    for (const m of standing()) up.push(m);
    if (!up.length) return;
    for (const z of zs.all) {
      if (z.state === 'gone' || z.state === 'dead') continue;
      const who = z.prey ?? rig, pos = z.group.position;
      const far = (o) => Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) + Math.abs(o.pos.y - pos.y) * 3;
      const nearest = up.reduce((a, b) => (far(b) < far(a) ? b : a));
      const lost = !up.includes(who);
      if (lost || (nearest !== who && far(nearest) < 5 && far(nearest) < far(who) * 0.55)) {
        z.prey = nearest === rig ? null : nearest;
        z.route = null;
      }
    }
  };
  const pack = () => {
    const ids = [net.me, ...[...coop.mates.keys()]];
    const list = [];
    for (const z of zs.all) {
      if (z.state === 'gone' || z.state === 'dead') continue;
      const p = z.group.position;
      list.push([z.index, r2(p.x), r2(p.z), r2(z.group.rotation.y), z.hp, Math.max(0, ids.indexOf(idOf(z))), Math.max(0, zs.gaits(z.who).indexOf(z.style?.name)), Math.round(z.speed * 10) / 10]);
    }
    const s = { i: ids, w: game.wave, l: [game.left, game.heavies ?? 0], z: list };
    if (game.dead) s.o = 1; // (it is over: whoever comes now finds it so)
    // (every so often, how the place stands: whoever has just come is told by it, and nobody stays wrong for long)
    if (sent++ % 15 === 0) s.g = [game.power ? 1 : 0, (doors?.list ?? []).filter((d) => d.open).map((d) => d.id), game.crates.list.filter((c) => c.open).map((c) => c.id)];
    return s;
  };

  // ---- everyone else's: their copies kept by the host's ----
  const follow = (dt) => {
    if (!snap) return;
    const age = Math.min(0.5, now() - snapAt);
    const said = new Set();
    for (const [i, x, zz, yaw, hp, who, gait, speed] of snap.z) {
      const z = zs.all[i];
      if (!z) continue;
      said.add(i);
      z.saidAt = zs.clock;
      const prey = preyOf(snap.i[who]);
      if (z.state === 'gone' || z.state === 'dead') {
        // (one this page lacks: put in, unless it is one that has only just been put down here and the host has not heard)
        if (zs.clock - (z.fellAt ?? -9) > 2) zs.place(i, zs.gaits(z.who)[gait], x, zz, yaw, prey);
        continue;
      }
      if ((z.prey ?? null) !== prey) {
        z.prey = prey;
        z.route = null;
      }
      if (hp < z.hp) z.hp = hp;
      // (where the host's is by now, going on as it was)
      zs.adopt(z, x + Math.sin(yaw) * speed * age, zz + Math.cos(yaw) * speed * age, yaw, dt);
    }
    // (one the host no longer has, still up here: put down)
    for (const z of zs.all) {
      if (z.state === 'gone' || z.state === 'dead' || said.has(z.index)) continue;
      if (zs.clock - (z.saidAt ?? z.putAt ?? zs.clock) > 1.5) {
        z.hp = 0;
        zs.hit({ z, head: false, point: z.hips.getWorldPosition(new THREE.Vector3()), dir: null, heavier: false });
      }
    }
    if (snap.o && !game.dead) game.lost();
    if (snap.w > game.wave) newWave(snap.w);
    // (how much of the wave is still to come: kept, for if this page has to carry on putting them in)
    [game.left, game.heavies] = snap.l;
    if (snap.g) {
      if (snap.g[0]) game.theirs.power();
      for (const id of snap.g[1]) game.theirs.door(id);
      for (const id of snap.g[2]) game.theirs.crate(id);
      snap.g = null;
    }
  };
  const newWave = (n) => {
    game.wave = n;
    // (the end of a wave gets everyone up)
    if (game.down) game.raised();
  };

  // ---- what is heard from the others ----
  const happened = (e, from) => {
    const m = coop.mates.get(from);
    switch (e[0]) {
      case 'f': {
        // a round of theirs: from where, which way, and what it went into
        const muzzle = v.set(e[1], e[2], e[3]).clone(), dir = w.set(e[4], e[5], e[6]).clone();
        let body = null;
        const z = e[7] >= 0 ? zs.all[e[7]] : null;
        if (z && z.state !== 'gone' && z.state !== 'dead') {
          const point = new THREE.Vector3(e[9], e[10], e[11]);
          body = { z, head: !!e[8], point, distance: point.distanceTo(muzzle), dir, heavier: !!e[12], part: null };
        }
        vm.shots.fire(muzzle, dir, R, THREE.Object3D.DEFAULT_UP, v.set(0, 0, 0), { body });
        m?.figure?.fired();
        const off = muzzle.distanceTo(camera.position);
        // (heard from where they are: through a wall it is dull, and far off it is mostly what the place gives back)
        const hid = blocked(muzzle);
        audio.at?.('shot', muzzle.x, muzzle.y, muzzle.z, hid ? 1.3 : 2.4, { ref: 4, dull: hid ? 900 : 0, echo: 0.8, when: off / 340 });
        audio.at?.('tail', muzzle.x, muzzle.y, muzzle.z, hid ? 0.9 : 0.7, { ref: 7, dull: hid ? 1400 : 3200, echo: 1, when: off / 340 + 0.012 });
        break;
      }
      case 'n':
        // (the host has put one in: here too, the same one, in the same place)
        if (from === net.hostId) {
          const z = zs.place(e[1], e[2], e[3], e[4], e[5], preyOf(e[6]));
          if (z) z.saidAt = zs.clock;
        }
        break;
      case 'd': game.theirs.door(e[1]); break;
      case 'w': game.theirs.power(); break;
      case 'c': game.theirs.crate(e[1]); break;
      case 'x':
        if (m) {
          m.down = true;
          m.upAt = undefined; // (down again since they were got up: believed)
          audio.at?.('pain', m.pos.x, 1.2, m.pos.z, 1.2, { ref: 4 });
          onChange();
        }
        break;
      case 'u':
        // (somebody has been got up: you, if it is you)
        if (e[1] === net.me) game.raised();
        break;
      case 'v': if (from === net.hostId && e[1] > game.wave) newWave(e[1]); break;
      case 'o': game.lost(); break;
      default: break;
    }
  };
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const blocked = (from) => {
    w.copy(camera.position).sub(from);
    const far = w.length();
    if (far < 0.5) return false;
    ray.set(from, w.multiplyScalar(1 / far));
    ray.far = far - 0.3;
    return ray.intersectObjects(world.solid, false).length > 0;
  };

  // ---- what the game asks of it (see game.js) ----
  const forGame = {
    get host() { return net.isHost; },
    get count() { return 1 + [...coop.mates.values()].filter((m) => m.live).length; },
    prey: () => pick(),
    alone: () => standing().length === 0,
    /** One of you on the floor within reach (near(x, z) says whether a spot is), or null. */
    fallen: (near) => [...coop.mates.values()].find((m) => m.live && m.down && !m.quiet && near(m.pos.x, m.pos.z)) ?? null,
    tell: (e) => net.event(e),
    /** Whether one of the others is beside you getting you up. */
    helped: () => [...coop.mates.values()].some((m) => m.live && !m.down && m.flags & 32 && Math.hypot(m.pos.x - rig.pos.x, m.pos.z - rig.pos.z) < 2.4),
    down: () => net.event(['x']),
    over: () => net.event(['o']),
    raise: (m) => {
      net.event(['u', m.id]);
      m.down = false;
      m.upAt = now();
      audio.one?.('gear', 0.5);
      onChange();
    },
    wave: (n) => {
      net.event(['v', n]);
      if (game.down) game.raised();
    },
  };

  // ---- a run ----
  /** A run begins (the room says so): everyone at the start, nobody in the building. */
  coop.begin = (n) => {
    coop.n = n;
    snap = null;
    for (const z of zs.all) z.fellAt = z.saidAt = z.putAt = undefined;
    again();
    roster();
    for (const m of coop.mates.values()) {
      m.down = false;
      m.buf.length = 0;
    }
    // (each of you in a place of your own by the start)
    const [ahead, right] = SEATS[(coop.unit - 1) % SEATS.length];
    const x = world.meta.start[0] + F.x * ahead + R.x * right, z = world.meta.start[2] + F.z * ahead + R.z * right;
    const at = zs.nav?.nearest(x, z) ?? [x, z];
    rig.pos.set(at[0], world.meta.start[1], at[1]);
    if (!coop.active) {
      coop.active = true;
      lights?.enable(true);
      game.coop = forGame;
      vm.shots.onFire = (muzzle, dir, body) => {
        const p = body?.point;
        net.event(['f', r2(muzzle.x), r2(muzzle.y), r2(muzzle.z), Math.round(dir.x * 1000) / 1000, Math.round(dir.y * 1000) / 1000, Math.round(dir.z * 1000) / 1000,
          body ? body.z.index : -1, body?.head ? 1 : 0, p ? r2(p.x) : 0, p ? r2(p.y) : 0, p ? r2(p.z) : 0, zs.heavier ? 1 : 0]);
      };
      zs.onSpawn = (z) => {
        z.putAt = zs.clock;
        if (net.isHost) net.event(['n', z.index, z.style.name, r2(z.group.position.x), r2(z.group.position.z), r2(z.group.rotation.y), idOf(z)]);
      };
      // (a blow landed on one of the others: heard from where they are)
      zs.onBlowOther = (z) => audio.at?.('bite', z.group.position.x, 1.2, z.group.position.z, 0.8, { ref: 2.5 });
      wasDeath = zs.onDeath;
      zs.onDeath = (z) => {
        z.fellAt = zs.clock;
        wasDeath?.(z);
      };
    }
    onChange();
  };
  /** The run is left (the room is left, or it is back to waiting in it): the game is as it is alone again. */
  coop.end = () => {
    if (!coop.active) return;
    coop.active = false;
    game.coop = null;
    vm.shots.onFire = null;
    zs.onSpawn = null;
    zs.onBlowOther = null;
    zs.onDeath = wasDeath;
    zs.others = zs.eyes = null;
    for (const z of zs.all) z.prey = null;
    for (const m of coop.mates.values()) m.figure?.dispose();
    coop.mates.clear();
    snap = null;
    onChange();
  };

  // ---- from the room (net.js) ----
  coop.onMessage = (m, from, fromHost) => {
    const mate = coop.mates.get(from);
    if (m.p && mate) heard(mate, m.p);
    if (!coop.active) return;
    if (m.e) for (const e of m.e) happened(e, from);
    if (m.s && fromHost && !net.isHost) {
      snap = m.s;
      snapAt = now();
    }
  };
  coop.onPlayers = () => {
    // (in a room: the others' torches are built into everything now, while there is nothing to miss, and taken out
    // again when the room is left)
    lights?.enable(net.state.phase === 'lobby' || net.state.phase === 'play');
    roster();
  };
  coop.onHost = (mine) => {
    // (this page is the one that puts them in now: it goes on from the wave as it stands here)
    if (mine && coop.active && !game.dead) {
      game.left = Math.max(game.left, 0);
      game.next = 1.5;
      snap = null;
    }
    onChange();
  };

  /** Once a frame, while a run is on. */
  coop.frame = (dt) => {
    if (!coop.active) return;
    show(dt);
    const up = everyone().filter((o) => o === rig || !o.down);
    zs.others = everyone();
    zs.eyes = up.length ? up : [rig];
    if (net.isHost) {
      if ((retarget -= dt) <= 0) {
        retarget = 0.5;
        turnThem();
        // (two of you can go down in the same moment, each taking the other for still standing: the host settles it)
        if (game.down && !game.dead && standing().length === 0) {
          forGame.over();
          game.lost();
        }
      }
    } else follow(dt);
    net.frame(() => {
      coop.said++;
      const m = { p: mine() };
      if (net.isHost && coop.said % 2 === 0) m.s = pack();
      return m;
    });
  };
  coop.forGame = forGame;
  return coop;
}
