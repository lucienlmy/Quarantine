// The game (?game): waves of the pale one, at night, in the corridor as it stands.
//
// They come out of the dark from places you cannot see, each wave more of them than the last and more of them at
// once. The first three waves come only from the side you are facing; after that they come from anywhere. A round in the body staggers one and three put it down; one in the head kills. Each time one of them gets a
// blow in you are hurt: you cry out, the camera is knocked, red comes into the picture from the side the blow came
// from and stays at its edge while you are hurt, the picture loses its colour, and when one more blow will kill you
// your heart is heard. The third blow kills you; a blow is got
// over if you are left alone for a while. Dead, the camera goes down with you, the picture goes, and what is left is
// the wave you got to. X (d-pad down) starts over.
//
// The stairs are shut in the game: nothing that hunts you can climb them yet, so they would be a place to stand and
// never be reached.
import * as THREE from 'three';
import { label } from './device.js';
import { createCrates } from './crates.js';

const rand = (a, b) => a + Math.random() * (b - a);
const BLOWS = 3; // how many it takes
const MEND = 6; // seconds left alone before one blow is got over (it was 11: too long to live through at one blow from dead)

// Which ways they come, wave by wave: [name in GAITS (zombies.js), how often, the first wave it is seen in].
const WAYS = [
  ['walk', 3.5, 1],
  ['zombie run', 3, 1],
  ['low crawl', 2, 1],
  ['zombie crawl', 1.5, 1],
  ['zombie running', 3, 2],
  ['running crawl', 2, 2],
  ['sprint', 2.5, 3],
];
const wayFor = (wave) => {
  // (the sprint is the only way of coming that is faster than you can run. It is rare until the sixth wave: about one
  // in thirty-five; from there it is as common as it was at the third, and more so each wave. the designer, 2026-11-22: "can
  // we make the fastest zombies also much less common for the first like 5 waves")
  const list = WAYS.filter((w) => w[2] <= wave).map(([name, often]) => [name, name === 'sprint' ? (wave <= 5 ? 0.5 : often + 0.5 * (wave - 6)) : often]);
  let at = Math.random() * list.reduce((n, w) => n + w[1], 0);
  for (const [name, often] of list) if ((at -= often) <= 0) return name;
  return list[0][0];
};
// Long waves of few at a time (the designer, 2026-11-21: "this is so hard ... I still want this feeling of you can't
// chill, but I want to be able to progress through the map too ... draw out the waves with more but more spread
// zombies, not like so many at once, this way I can also get more points"). They were 2, 3, 4 ... with up to five
// together from the seventh: by the fifth wave some 2,000 points had been earned, the doors to the power cost 3,000,
// and the back rooms are no place to meet five at once.
const countFor = (wave) => 2 + 2 * wave; // four in the first wave, two more each wave
const atOnce = (wave) => Math.min(5, 2 + Math.floor((wave - 1) / 3)); // how many of a wave are after you together: two, three from the fourth wave, four from the seventh, five from the tenth
const gapFor = (wave) => Math.max(0.7, 3.2 - 0.3 * wave) * rand(0.7, 1.3); // seconds from one coming to the next
// With others in the building (coop.js) there are more of them: half as many again for each of you beyond the first,
// one more at once for each, and they come that much closer together.
const MORE = [1, 1, 1.5, 2, 2.5]; // (by how many of you there are)

// Points: what a round that goes home is worth, and what a kill is on top of it (more for one in the head). They are
// what doors are opened with. You start with a little.
const START = 500, HIT = 10, KILL = 60, HEAD = 100, HEAVY = 250;
// Ammunition: what you carry beside the magazine in the pistol (three more of them), and what filling that up costs at
// one of the steel tins. A tin sells what you are short of, or as much of it as your points buy. There is none where you
// begin: one stands beyond each of the three doors out of there, so that running low is a reason to move.
// Now and then one that dies leaves a tin where it fell (more often the less you have): walked over, it fills you up.
const AMMO = 250;
const EACH = AMMO / 45; // points a round
const priceOf = (rounds) => Math.ceil((rounds * EACH) / 10) * 10;
const DROP = { first: 2, lasts: 30, near: 0.85 }; // the first wave a tin may be left in, how long it lies (s), how near you pick it up (m)
// The pistol, made better: three things, each bought once from the crate it is kept in. A longer magazine (and three
// of those carried, in place of three of the short ones); a reload that goes by faster; heavier rounds, which take one
// more out of whatever they hit (two in the body puts a pale one down in place of three). Dearer the deeper in the
// building its crate stands.
const BETTER = {
  mag: { text: 'LONG MAGAZINE', cost: 1000, rounds: 21 },
  reload: { text: 'FAST RELOAD', cost: 1500, quick: 1.7 }, // (1.4 s with rounds left, 1.6 s from empty)
  rounds: { text: 'HEAVY ROUNDS', cost: 2500 },
};
const MAGS = 3; // magazines carried beside the one in the pistol
const RAISE = 3; // (with others) seconds beside one of you on the floor to get them up
// The heavy one: none before the third wave, then one in every odd wave (two from the ninth), put in half way through it.
const heaviesFor = (wave) => (wave < 3 || wave % 2 === 0 ? 0 : wave >= 9 ? 2 : 1);

// (how much of the light that falls on the floor a tin lying there is lit by, in the scans' own measure: found by
// setting the tins the bake lit beside the floor they stand over, tools/ammo-check.mjs)
const LIT = Number(new URLSearchParams(location.search).get('lit') ?? 1);

export function createGame({ rig, vm, audio, lens, end, doors = null, world = null }) {
  const zombies = vm.zombies;
  const colour = lens.uniforms.grade.uSat.value;
  const noise = lens.uniforms.grade.uNoise.value;
  let best = 0;
  try {
    best = Number(localStorage.getItem('stairwell.best')) || 0;
  } catch {}
  const game = { wave: 0, left: 0, pause: 4, next: 0, hurt: 0, since: 0, dead: false, deadFor: 0, killed: 0, kills: 0, best, flash: 0, from: lens.uniforms.grade.uHurtDir.value, points: START, power: false, offer: null, refused: 0 };
  // With others in the building, `game.coop` is what coop.js gives it: { host, count (how many of you), prey() (whom
  // the next one put in is after), alone() (nobody else is on their feet), fallen(near) (one of you on the floor
  // within reach), tell(event), down(), over() }. Alone it is never set, and none of what asks for it is done.
  game.coop = null;
  const more = () => MORE[Math.min(4, game.coop?.count ?? 1)];
  const most = (wave) => atOnce(wave) + (game.coop ? Math.min(3, game.coop.count - 1) : 0);
  const powerAt = world?.meta.power?.at ?? null; // (where the power is thrown: x, y, z)
  const tins = world?.meta.ammo ?? []; // (where ammunition stands: the middle of each tin, x, y, z)
  const crates = createCrates({ world, audio });
  // The power's switch: a box on the chamber's wall with a red handle, hung on a pin through its two ends (`power` in
  // meta.json: which thing it is, where the pin is and which way it runs). It hangs down round OFF until the power is
  // thrown, then swings out, over and up round ON: a third of a second, with the clack it already had.
  const lever = (() => {
    const p = world?.meta.power, mesh = p?.lever ? world.scene.getObjectByName(p.lever) : null;
    if (!mesh?.isMesh) return null; // (a place built before its switch could be thrown)
    const pin = new THREE.Vector3(...p.pin), axis = new THREE.Vector3(...p.axis).normalize();
    mesh.geometry.computeBoundingBox();
    const c0 = mesh.geometry.boundingBox.getCenter(new THREE.Vector3()).sub(pin);
    mesh.geometry.translate(-pin.x, -pin.y, -pin.z);
    mesh.position.copy(pin);
    mesh.frustumCulled = false;
    // (which way round is out from the wall, toward whoever throws it, is found by trying it)
    const out = new THREE.Vector3(p.at[0] - pin.x, 0, p.at[2] - pin.z).normalize();
    return { mesh, axis, sign: c0.clone().applyAxisAngle(axis, 0.3).dot(out) > c0.dot(out) ? 1 : -1, k: 1 }; // (k: 1 down round OFF, 0 up round ON)
  })();
  const setLever = () => {
    const k = lever.k * lever.k * (3 - 2 * lever.k);
    lever.mesh.quaternion.setFromAxisAngle(lever.axis, lever.sign * Math.PI * k);
  };
  if (lever) setLever();
  game.crates = crates;
  const stock = { mag: vm.mag, quick: vm.quick }; // (the pistol as it comes)
  /** The pistol as it comes, with a full magazine and three more. */
  const plain = () => {
    game.has = {};
    vm.mag = stock.mag;
    vm.quick = stock.quick;
    zombies.heavier = false;
    game.most = MAGS * vm.mag; // (the most you can carry beside the magazine)
    vm.ammo = vm.mag;
    vm.reserve = game.most;
    crates.reset();
  };
  plain();
  // The tin that is left on the floor: one of the place's own, lit by what falls on the floor where it lies (the
  // others were lit where they stand, by the bake).
  const drop = { mesh: null, live: false, wait: 0, t: 0, at: new THREE.Vector3(), turn: 0 };
  const stood = world?.scene.getObjectByName('scan_ammo');
  if (stood?.isMesh) {
    stood.updateMatrixWorld(true);
    const geo = stood.geometry.clone().applyMatrix4(stood.matrixWorld);
    geo.computeBoundingBox();
    const b = geo.boundingBox;
    geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    const m = stood.material;
    drop.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ glslVersion: m.glslVersion, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, uniforms: { ...m.uniforms, uOver: { value: new THREE.Vector4(0, 0, 0, 1) } } }));
    drop.mesh.visible = false;
    drop.mesh.frustumCulled = false;
    world.scene.add(drop.mesh);
  }
  const light = new THREE.Vector3();
  const lie = () => {
    drop.live = true;
    drop.t = DROP.lasts;
    drop.mesh.position.copy(drop.at);
    drop.mesh.rotation.y = drop.turn;
    vm.fallsOn(drop.at.x, drop.at.y, drop.at.z, light);
    drop.mesh.material.uniforms.uOver.value.set(light.x * LIT, light.y * LIT, light.z * LIT, 1);
    drop.mesh.visible = true;
    audio.at?.('tin', drop.at.x, drop.at.y + 0.1, drop.at.z, 0.9, { ref: 3 });
  };
  const gone = () => {
    drop.live = false;
    drop.wait = 0;
    if (drop.mesh) drop.mesh.visible = false;
  };
  game.drop = drop;
  /** One has died: now and then it leaves a tin (where it fell, a little toward you so that it does not lie under it). */
  const leaves = (z) => {
    if (!drop.mesh || drop.live || drop.wait > 0 || game.wave < DROP.first || !z) return;
    const have = vm.ammo + vm.reserve;
    const chance = Number(new URLSearchParams(location.search).get('drops') ?? (have <= vm.mag ? 0.35 : vm.reserve <= game.most / 3 ? 0.12 : 0.04));
    if (Math.random() >= chance) return;
    const p = z.group.position, dx = rig.pos.x - p.x, dz = rig.pos.z - p.z, d = Math.hypot(dx, dz) || 1, by = Math.min(0.6, d * 0.4);
    const open = zombies.nav?.isOpen(p.x + (dx / d) * by, p.z + (dz / d) * by);
    drop.at.set(p.x + (open ? (dx / d) * by : 0), p.y, p.z + (open ? (dz / d) * by : 0));
    drop.turn = rand(0, 6.283);
    drop.wait = 0.9; // (it is on the floor when the body is)
  };
  // the place's map is not the same once a door has opened: where they can be put in is looked for again
  if (doors) doors.changed = () => zombies.respot?.();
  /** What a round did (shots.js's lastBody, or null): it is paid for. */
  game.scored = (b) => {
    if (!b || game.dead) return;
    game.points += HIT + (b.killed ? (b.who === 'heavy' ? HEAVY : b.head ? HEAD : KILL) : 0);
    if (b.killed) game.kills++; // (how many your own rounds put down: told at the end, with others)
  };
  // What is in front of you to be used: a shut door within reach that you are turned toward, or the power's switch.
  const facing = (x, z, reach) => {
    const dx = x - rig.pos.x, dz = z - rig.pos.z, d = Math.hypot(dx, dz);
    return d < reach && (d < 0.5 || (-dx * Math.sin(rig.yaw) - dz * Math.cos(rig.yaw)) / d > 0.35);
  };
  const offered = () => {
    if (game.coop) {
      // (one of you on the floor, within reach: got up by standing over them a while)
      if (game.raising) return { raising: true, text: `GETTING ${game.raising.name} UP ${'\u25ae'.repeat(Math.ceil((1 - game.raising.left / RAISE) * 6))}${'\u25af'.repeat(6 - Math.ceil((1 - game.raising.left / RAISE) * 6))}` };
      const mate = game.coop.fallen((x, z) => facing(x, z, 1.7));
      if (mate) return { mate, text: `${label('use')} \u00b7 GET ${mate.name} UP` };
    }
    if (powerAt && !game.power && facing(powerAt[0], powerAt[2], 1.7)) return { power: true, text: `${label('use')} · POWER` };
    // (the nearest of the doors you are turned toward: two can be within reach of one spot)
    const door = doors?.near(rig.pos.x, rig.pos.z, 2.0, (d) => facing(d.at[0], d.at[1], 2.0));
    if (door) return door.power ? { door, text: 'NO POWER' } : { door, text: `${label('use')} · OPEN · ${door.cost}` };
    const tin = tins.find((t) => facing(t.at[0], t.at[2], 1.5));
    if (tin) {
      const short = game.most - vm.reserve;
      if (short <= 0) return { tin, rounds: 0, text: 'AMMO · FULL' };
      // (all you are short of, or as many rounds as your points buy)
      const rounds = priceOf(short) <= game.points ? short : Math.floor((Math.floor(game.points / 10) * 10) / EACH);
      return rounds > 0 ? { tin, rounds, cost: Math.min(game.points, priceOf(rounds)), text: `${label('use')} · AMMO · ${Math.min(game.points, priceOf(rounds))}` } : { tin, rounds: 0, text: `${label('use')} · AMMO · ${priceOf(short)}` };
    }
    // (a crate that has not been opened)
    // (with others, a crate one of you has opened still has yours in it)
    const crate = crates.list.find((c) => (game.coop ? !game.has[c.id] : !c.open) && facing(c.at[0], c.at[2], 1.6));
    if (crate && BETTER[crate.id]) return { crate, text: `${label('use')} · ${BETTER[crate.id].text} · ${BETTER[crate.id].cost}` };
    return null;
  };
  /**
   * The use key (E; on a controller Square or X, which is also its reload). True if something was done with it: with
   * nothing in front of you to use, or nothing you can pay for, it is false, and a controller reloads.
   */
  game.use = () => {
    const o = game.offer;
    if (game.dead || !o) return false;
    const before = game.refused;
    game.refused = 0;
    used(o);
    if (game.refused > 0) return false;
    game.refused = before;
    return true;
  };
  const used = (o) => {
    if (o.raising) return true;
    if (o.mate) {
      game.raising = { mate: o.mate, name: o.mate.name, left: RAISE };
      return true;
    }
    if (o.power) {
      game.coop?.tell(['w']);
      game.power = true;
      audio.at?.('lever', powerAt[0], powerAt[1], powerAt[2], 1.0, { ref: 3 });
      audio.at?.('power', powerAt[0], powerAt[1] + 0.6, powerAt[2], 0.8, { ref: 5, when: 0.25 });
      game.powered = 0.9; // (the shutters answer a moment after)
    } else if (o.crate) {
      const b = BETTER[o.crate.id];
      if (game.points >= b.cost) {
        game.points -= b.cost;
        game.has[o.crate.id] = true;
        crates.open(o.crate.id);
        game.coop?.tell(['c', o.crate.id]);
        if (b.rounds) {
          // (the longer magazine goes in full, and you carry three of them)
          vm.mag = b.rounds;
          vm.ammo = vm.mag;
          vm.reloading = false;
          game.most = MAGS * vm.mag;
          vm.reserve = Math.min(game.most, vm.reserve + MAGS * (b.rounds - stock.mag));
        }
        if (b.quick) vm.quick = b.quick;
        if (o.crate.id === 'rounds') zombies.heavier = true;
        game.took = 0.9;
        game.note = { text: `${b.text} \u00b7 TAKEN`, left: 2.6 }; // (said, as well as shown in the crate: nobody should wonder whether they got it)
        audio.one?.('slide', 0.5, { when: 0.95 }); // (and the pistol is made ready with it, once the lid is up)
      } else game.refused = 0.5;
    } else if (o.tin) {
      if (o.rounds > 0) {
        game.points -= o.cost;
        vm.reserve += o.rounds;
        game.took = 0.7;
        audio.one?.('ammo', 0.75);
      } else game.refused = 0.5; // (you have all you can carry, or nothing to pay with)
    } else if (!o.door.power && game.points >= o.door.cost) {
      game.points -= o.door.cost;
      doors.open(o.door.id);
      game.coop?.tell(['d', o.door.id]);
    } else game.refused = 0.5; // (not enough, or no power: the line says so for a moment)
    return true;
  };

  /** (With others.) What one of the others did to the place, done here as it was there. */
  game.theirs = {
    door: (id) => doors?.open(id),
    crate: (id) => crates.open(id),
    power: () => {
      if (game.power || !powerAt) return;
      game.power = true;
      audio.at?.('lever', powerAt[0], powerAt[1], powerAt[2], 1.0, { ref: 3 });
      audio.at?.('power', powerAt[0], powerAt[1] + 0.6, powerAt[2], 0.8, { ref: 5, when: 0.25 });
      game.powered = 0.9;
    },
  };
  /** (With others.) Got up again by one of them: on your feet, one blow from the floor, and left alone for a moment. */
  game.raised = () => {
    if (!game.down || game.dead) return;
    game.down = false;
    rig.dead = false;
    game.hurt = BLOWS - 1;
    game.since = 0;
    game.safe = 2.5;
  };
  /** (With others.) All of you are on the floor: it is over, as it is alone when you are killed. */
  game.lost = () => {
    if (game.dead) return;
    game.down = false;
    game.dead = true;
    game.deadFor = 0;
    rig.dead = true;
    rig.aiming = false;
    if (game.wave > game.best) {
      game.best = game.wave;
      try {
        localStorage.setItem('stairwell.best', String(game.best));
      } catch {}
    }
    end.querySelector('#end-wave').textContent = `WAVE ${game.wave}`;
    end.querySelector('#end-best').textContent = `BEST ${game.best}`;
  };
  // the stairs, shut: no step that would put your feet on them
  rig.shut = (x, z, ground) => x > 14.3 && ground > 0.12;

  zombies.onDeath = (z) => {
    game.killed++;
    leaves(z);
  };
  zombies.onBlow = (z) => {
    if (game.dead || game.down || game.safe > 0) return;
    game.hurt++;
    game.since = 0;
    audio.strain?.(0.55 + 0.2 * game.hurt);
    audio.knock?.(1); // (the camera takes it: a hard knock in the microphone, and it is muffled for a moment)
    audio.pain?.(1); // (and you cry out)
    // Where the blow came from, as the picture has it (x to the right, y up): red comes in from that side. One on
    // the floor is at your feet; one behind you is told as below, since the picture has no behind.
    if (z) {
      const dx = z.group.position.x - rig.pos.x, dz = z.group.position.z - rig.pos.z, d = Math.hypot(dx, dz) || 1;
      const ahead = (-dx * Math.sin(rig.yaw) - dz * Math.cos(rig.yaw)) / d;
      const right = (dx * Math.cos(rig.yaw) - dz * Math.sin(rig.yaw)) / d;
      game.from.set(right, z.style?.low ? -1 : ahead < -0.3 ? -0.7 : 0); // (from in front: no side more than another)
      if (game.from.length() > 1) game.from.normalize();
      // (the body takes it too: thrown off its line, away from the blow)
      rig.kickVel -= z.who === 'heavy' ? 3.0 : 1.8; // (the heavy one's blow throws you further)
      rig.yaw -= right * 0.07;
      rig.pitch += z.style?.low ? -0.06 : 0.04;
    }
    game.flash = 1;
    if (game.hurt >= BLOWS && game.coop && !game.coop.alone()) {
      // (with others still on their feet you are not dead but down: on the floor until one of them gets you up)
      game.down = true;
      game.raising = null;
      rig.dead = true;
      rig.aiming = false;
      game.coop.down();
    } else if (game.hurt >= BLOWS) {
      game.coop?.over();
      game.dead = true;
      game.deadFor = 0;
      rig.dead = true;
      rig.aiming = false;
      if (game.wave > game.best) {
        game.best = game.wave;
        try {
          localStorage.setItem('stairwell.best', String(game.best));
        } catch {}
      }
      end.querySelector('#end-wave').textContent = `WAVE ${game.wave}`;
      end.querySelector('#end-best').textContent = `BEST ${game.best}`;
    }
  };

  /** From the top: nobody in the building, you unhurt, the first wave a few seconds off. */
  game.restart = () => {
    Object.assign(game, { wave: 0, left: 0, pause: 4, next: 0, hurt: 0, since: 0, dead: false, deadFor: 0, killed: 0, kills: 0, flash: 0, points: START, power: false, offer: null, refused: 0, powered: 0, down: false, safe: 0, raising: null });
    doors?.reset();
    plain();
    gone();
    game.took = 0;
    game.note = null;
    if (lever) {
      lever.k = 1;
      setLever();
    }
    rig.dead = false;
    rig.down = 0;
    end.classList.remove('shown');
  };

  game.update = (dt) => {
    // what being hurt does to the picture: its colour goes, and its grain comes up
    const hurt = game.dead || game.down ? 1 : game.hurt / BLOWS;
    game.shown = (game.shown ?? 0) + (hurt - (game.shown ?? 0)) * Math.min(1, dt * 5);
    lens.uniforms.grade.uSat.value = colour * (1 - 0.75 * game.shown);
    lens.uniforms.grade.uNoise.value = noise * (1 + 1.6 * game.shown);
    // (and how it tells you: a red flash from where the blow came, red that stays at the edge while you are hurt,
    // and your heart heard when one more will kill)
    game.flash *= Math.exp(-dt * 2.6);
    lens.uniforms.grade.uHurt.value = game.flash;
    lens.uniforms.grade.uWound.value = game.dead || game.down ? 0.9 : Math.max(0, game.shown - 0.12) * 0.9;
    if (game.hold) return; // (the title: nobody is in the building and nothing is counted until the game is begun)
    audio.heart?.(game.dead ? 0 : game.down || game.hurt >= BLOWS - 1 ? 1 : game.hurt > 0 ? 0.3 : 0);
    doors?.update(dt);
    crates.update(dt);
    if (game.safe > 0) game.safe -= dt;
    if (game.raising) {
      // (getting one of you up: it takes a few seconds beside them, and is given up by walking off or going down yourself)
      const m = game.raising.mate;
      if (game.down || game.dead || !m.down || Math.hypot(m.pos.x - rig.pos.x, m.pos.z - rig.pos.z) > 2.1) game.raising = null;
      else if ((game.raising.left -= dt) <= 0) {
        game.coop?.raise(m);
        game.raising = null;
      }
    }
    game.offer = game.dead || game.down ? null : offered();
    game.refused = Math.max(0, game.refused - dt);
    game.took = Math.max(0, (game.took ?? 0) - dt);
    if (game.note && (game.note.left -= dt) <= 0) game.note = null;
    if (lever) {
      const to = game.power ? 0 : 1;
      if (lever.k !== to) {
        lever.k = to < lever.k ? Math.max(to, lever.k - dt / 0.3) : Math.min(to, lever.k + dt / 0.3);
        setLever();
      }
    }
    // the tin left on the floor: it lies a while; walked over by someone short of rounds, it is emptied
    if (drop.wait > 0 && (drop.wait -= dt) <= 0) lie();
    if (drop.live) {
      if (!game.dead && vm.reserve < game.most && Math.hypot(rig.pos.x - drop.at.x, rig.pos.z - drop.at.z) < DROP.near) {
        vm.reserve = game.most;
        game.took = 0.7;
        audio.one?.('pickup', 0.8);
        gone();
      } else if ((drop.t -= dt) <= 0) gone();
    }
    if (game.powered > 0 && (game.powered -= dt) <= 0) for (const door of doors?.list ?? []) if (door.power) { door.power = false; doors.open(door.id); }
    if (game.dead) {
      game.deadFor += dt;
      if (game.deadFor > 2.4) end.classList.add('shown');
      return;
    }
    if (!game.down && game.hurt > 0 && (game.since += dt) > MEND) {
      game.hurt--;
      game.since = 0;
    }
    if (game.coop && !game.coop.host) return; // (with others, one page puts them in: the host's. The rest are told.)
    const alive = zombies.alive();
    if (game.left === 0 && alive === 0) {
      // (quiet: the next wave is a few seconds off)
      if ((game.pause -= dt) <= 0) {
        game.wave++;
        game.left = Math.round(countFor(game.wave) * more());
        game.coop?.wave(game.wave);
        game.heavies = heaviesFor(game.wave);
        game.next = 0;
        game.pause = 6;
      }
    } else if (game.left > 0 && alive < most(game.wave) && (game.next -= dt) <= 0) {
      // (the first three waves come only from the side you are facing; after that, from anywhere)
      const heavy = game.heavies > 0 && game.left <= Math.ceil((countFor(game.wave) * more()) / 2);
      if (heavy && zombies.spawn('lumber', { prey: game.coop?.prey() })) {
        game.heavies--;
        game.left--;
        game.next = gapFor(game.wave) / more();
      } else if (zombies.spawn(wayFor(game.wave), { ahead: game.wave <= 3, prey: game.coop?.prey() })) {
        game.left--;
        game.next = gapFor(game.wave) / more();
      } else game.next = 0.4; // (nowhere to put one out of your sight at this moment: soon)
    }
  };
  /** The line under the camera's stamp. */
  game.line = () => (game.wave ? `WAVE ${game.wave}` : '');
  /** What the use key would do here, if anything. */
  // (what was just taken is said only while nothing else is offered: it never stands in the way of the next thing)
  game.noted = () => !!game.note && !game.down && !game.offer;
  game.prompt = () => (game.down ? (game.coop?.helped() ? 'BEING GOT UP' : 'YOU ARE DOWN') : game.offer?.text ?? game.note?.text ?? '');
  return game;
}
