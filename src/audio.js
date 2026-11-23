// What the camera's microphone hears. A body camera has one cheap microphone and a circuit that turns the level up
// whenever it is quiet: so the room's own hiss swells between footsteps and ducks under each one, nothing has any bass,
// loud things clip, and every space rings in its own way (a tiled corridor, a small room, a stairwell two storeys high).
//   steps: boots on a hard floor or on rubble, by where the feet are, with the gear on the chest moving at each one
//   the place: a derelict site's air, wind at each window, water dripping in the stairwell, a creak once in a long while
// And the camera's own noises, which are made here and not recorded (after the makers of a body camera game, who
// rebuilt their sound on the thought that such footage never hears the world directly, only through the camera):
//   bumps    each footfall comes up through the body and the chest rig into the microphone: a small dull knock, a
//            harder one at a run, and a hard one when something strikes the wearer
//   wind     air over the microphone as the camera is swung round: on the side it is swung toward, more the faster it
//            turns and the faster the wearer is going, and little of it, since this is indoors
//   covered  struck, or lying on it, the camera is muffled: the top of everything goes for a moment (or for good)
// The sounds are cut by tools/sounds.py into public/audio/. With no such folder the page is simply silent.
const ZONES = {
  // x from, x to, z from, z to (the page's axes: x along the corridor, z toward the rooms), and how long each rings.
  // Also: how much of the site's air is heard there (`site`), how much wind crosses the microphone when the camera is
  // swung (`air`), how wide the rubble lies along its walls (`rubble`, m), and how much a shot's tail it gives (`big`).
  corridor: { box: [0, 14, -1.2, 1.2], ring: 1.3, site: 1, air: 0.5, rubble: 0.6, big: 0.55 },
  roomA: { box: [1.5, 6, 1.5, 5], ring: 0.8, site: 0.4, air: 0.35, rubble: 1.3, big: 0.3 },
  roomB: { box: [7, 11.5, 1.5, 4.5], ring: 0.8, site: 0.4, air: 0.35, rubble: 1.3, big: 0.3 },
  well: { box: [14.3, 19.3, -3, 3], ring: 2.6, site: 0.85, air: 0.65, rubble: 0.8, big: 1 },
  // the back wing
  back: { box: [-2.6, 19.3, 5.3, 7.5], ring: 1.5, site: 0.8, air: 0.45, rubble: 0.6, big: 0.6 },
  passage: { box: [-2.6, -0.4, -1.2, 5.3], ring: 1.0, site: 0.8, air: 0.45, rubble: 0.6, big: 0.45 },
  link: { box: [14.3, 15.5, 3.3, 5.3], ring: 0.6, site: 0.5, air: 0.3, rubble: 0.4, big: 0.3 },
  ward: { box: [2, 9.5, 7.8, 11.3], ring: 1.1, site: 0.6, air: 0.4, rubble: 1.0, big: 0.45 },
  chamber: { box: [9.8, 13.8, 7.8, 11.3], ring: 0.7, site: 0.25, air: 0.15, rubble: 1.0, big: 0.3 },
  // out of doors: little comes back, the site's air is all round you, and a shot goes off into it
  yard: { box: [-0.6, 19.3, -8.5, -1.55], ring: 0.4, site: 1.5, air: 1.0, rubble: 0.5, big: 1.1 },
};
const THUD = Number(new URLSearchParams(location.search).get('thud') ?? 0.42); // how loud a footfall through the floor is at its nearest
const inside = (b, x, z) => Math.min(x - b[0], b[1] - x, z - b[2], b[3] - z); // how far inside a box (negative: outside)

export function createAudio(rig, camera) {
  const audio = { ready: false, running: false, muted: false, steps: 0, level: () => 0, update() {}, resume() {}, toggle() {} };
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return audio;
  const ctx = new AC({ latencyHint: 'interactive' });
  ctx.suspend(); // (silent until a press, wherever the page is opened: some browsers would let it start at once)
  audio.ctx = ctx;
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---- the microphone: everything passes through it ----
  const bus = ctx.createGain();
  const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 170, Q: 0.7 });
  const presence = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 2900, Q: 0.8, gain: 5 });
  const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 6400, Q: 0.7 });
  // the level circuit: fast down, slow up
  // (the browser's compressor already turns its output up to make good what it takes off, by a great deal at these
  // settings: `makeup` here brings that back down to where a quiet room is quiet and a footstep is not)
  const agc = new DynamicsCompressorNode(ctx, { threshold: -36, knee: 12, ratio: 3, attack: 0.006, release: 0.45 });
  const makeup = new GainNode(ctx, { gain: 0.7 });
  audio.makeup = makeup;
  const clip = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i / 511.5 - 1) * 1.6;
    curve[i] = Math.max(-0.92, Math.min(0.92, x - (x * x * x) / 9)); // straight, then it flattens, then it stops
  }
  clip.curve = curve;
  // one small capsule: very little left and right
  const split = ctx.createChannelSplitter(2);
  const merge = ctx.createChannelMerger(2);
  const out = new GainNode(ctx, { gain: 0.85 });
  bus.connect(hp).connect(presence).connect(lp).connect(agc).connect(makeup).connect(clip).connect(split);
  for (const [from, to, g] of [[0, 0, 0.72], [1, 0, 0.28], [0, 1, 0.28], [1, 1, 0.72]]) {
    const k = new GainNode(ctx, { gain: g });
    split.connect(k, from);
    k.connect(merge, 0, to);
  }
  merge.connect(out).connect(ctx.destination);
  const meter = new AnalyserNode(ctx, { fftSize: 2048 });
  out.connect(meter);
  const samples = new Float32Array(2048);
  audio.level = () => {
    meter.getFloatTimeDomainData(samples);
    let s = 0;
    let peak = 0;
    for (const v of samples) {
      s += v * v;
      peak = Math.max(peak, Math.abs(v));
    }
    return { rms: Math.sqrt(s / samples.length), peak };
  };

  // its own hiss, which the level circuit brings up in a silence
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  // ---- the camera's own noises: made inside the microphone, so they go in after the filter that takes the bass off
  // what comes through the air, and before the level circuit, which they duck like anything loud ----
  const within = new GainNode(ctx, { gain: 1 });
  within.connect(agc);
  /** A knock in the microphone: `level` 0 to 1. */
  const bump = (level, when = 0) => {
    if (!audio.running || level <= 0) return;
    const t0 = ctx.currentTime + when;
    const src = new AudioBufferSourceNode(ctx, { buffer: noise, playbackRate: rand(0.7, 1.1) });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(level * 2.4, t0 + 0.004);
    g.gain.setTargetAtTime(0, t0 + 0.006, 0.022 + 0.03 * level);
    src.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: rand(110, 170), Q: 0.9 })).connect(g).connect(within);
    src.start(t0, Math.random());
    src.stop(t0 + 0.4);
    audio.bumps = (audio.bumps ?? 0) + 1;
  };
  // wind over the microphone
  const windSrc = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true, playbackRate: 0.6 });
  const windLow = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 300, Q: 0.6 });
  const windGain = new GainNode(ctx, { gain: 0 });
  const windPan = new StereoPannerNode(ctx, { pan: 0 });
  windSrc.connect(windLow).connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 70 })).connect(windGain).connect(windPan).connect(within);
  windSrc.start();
  audio.wind = { amount: 0, side: 0 };
  let lookWas = null;
  let turning = 0;
  // covered
  let cover = 0;
  /** How hard the wearer's heart is heard going: 0 not at all, 1 when one more blow will kill. */
  let hearts = 0;
  audio.heart = (level) => {
    hearts = Math.max(0, Math.min(1, level));
  };
  /** The wearer cries out, struck. */
  audio.pain = (level = 1) => {
    if (audio.ready && audio.running && buffers.pain) audio.pains = (audio.pains ?? 0) + 1;
    audio.one('pain', 1.1 * level, { rate: rand(0.94, 1.04) });
  };
  /** Something has struck the wearer: a hard knock in the microphone, and the camera muffled for a moment. */
  audio.knock = (level = 1) => {
    cover = Math.max(cover, 0.92 * level);
    bump(0.75 * level);
  };
  /**
   * Something heavy has come down on the floor near the wearer: it comes through the floor and up through the boots
   * into the microphone, so no wall is in its way and the filter that takes the bass off the air does not touch it. A
   * low knock (a recording, where there is one) and the microphone's own. `level` 0 to 1.
   */
  audio.thud = (level) => {
    if (!audio.ready || !audio.running || level < 0.02) return;
    if (buffers.thud) {
      const src = new AudioBufferSourceNode(ctx, { buffer: pick('thud'), playbackRate: rand(0.9, 1.1) });
      src.connect(new GainNode(ctx, { gain: THUD * level })).connect(within);
      src.start();
    }
    bump(0.4 * level, 0.008);
    audio.thuds = (audio.thuds ?? 0) + 1;
  };
  const hiss = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
  hiss.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 900 })).connect(new GainNode(ctx, { gain: 0.0035 })).connect(bus);
  hiss.start();

  // ---- how each space rings: made here, a burst of noise dying away, duller as it goes ----
  const ringOf = (seconds) => {
    const n = Math.floor(ctx.sampleRate * seconds * 1.15);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / ctx.sampleRate;
        const keep = 0.5 * Math.exp(-t * 3.2 / seconds) + 0.08; // the lowpass closes as the tail goes on
        low += (Math.random() * 2 - 1 - low) * keep;
        // a few hard early echoes (the far wall, the ceiling), then the wash
        const early = i > 0 && i % Math.floor(ctx.sampleRate * (0.011 + 0.006 * ch + 0.004 * seconds)) === 0 && t < 0.09 ? 0.9 : 0;
        d[i] = (low * 2.2 + early) * Math.exp(-6.9 * t / seconds);
      }
    }
    return b;
  };
  const rings = {};
  const sends = {}; // what of the wearer's own sounds goes to each space's ring
  const own = ctx.createGain();
  own.connect(new GainNode(ctx, { gain: 0.9 })).connect(bus);
  for (const [name, z] of Object.entries(ZONES)) {
    rings[name] = new ConvolverNode(ctx, { buffer: ringOf(z.ring) });
    rings[name].connect(new GainNode(ctx, { gain: name === 'well' ? 0.85 : 0.6 })).connect(bus);
    sends[name] = new GainNode(ctx, { gain: 0 });
    own.connect(sends[name]).connect(rings[name]);
  }

  // ---- the files ----
  const buffers = {};
  let loops = {};
  const weights = Object.fromEntries(Object.keys(ZONES).map((name) => [name, name === 'corridor' ? 1 : 0]));
  const weighed = (what) => Object.keys(ZONES).reduce((sum, name) => sum + weights[name] * ZONES[name][what], 0);
  const placed = [];
  (async () => {
    const manifest = await fetch('./audio/manifest.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!manifest) return;
    await Promise.all(
      Object.entries(manifest).flatMap(([group, files]) =>
        files.map(async (file, i) => {
          const data = await (await fetch(`./audio/${file}`)).arrayBuffer();
          (buffers[group] ??= [])[i] = await ctx.decodeAudioData(data);
          buffers[file.replace('.ogg', '')] = buffers[group][i];
        }),
      ),
    );
    // beds heard everywhere, more or less by where you stand
    const bed = (name, gain, lowpass) => {
      const src = new AudioBufferSourceNode(ctx, { buffer: buffers[name], loop: true });
      const g = new GainNode(ctx, { gain });
      src.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: lowpass })).connect(g).connect(bus);
      src.start(0, Math.random() * buffers[name].duration);
      return g;
    };
    loops = { site: bed('site', 0.42, 2200), breath: new GainNode(ctx, { gain: 0 }) };
    const breath = new AudioBufferSourceNode(ctx, { buffer: buffers.breath, loop: true });
    breath.connect(loops.breath).connect(own);
    breath.start();
    loops.breathRate = breath.playbackRate;
    // a heartbeat, for when one more blow will kill: felt more than heard, so it goes in past the filter that takes
    // the bass off what comes through the air
    if (buffers.heart) {
      const beat = new AudioBufferSourceNode(ctx, { buffer: buffers.heart[0], loop: true });
      loops.heart = new GainNode(ctx, { gain: 0 });
      beat.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1500 })).connect(loops.heart).connect(within);
      beat.start();
      loops.heartRate = beat.playbackRate;
    }
    // things with a place: wind at the windows, water in the stairwell
    const place = (name, zone, x, y, z, gain, rate = 1) => {
      const src = new AudioBufferSourceNode(ctx, { buffer: buffers[name], loop: true, playbackRate: rate });
      const g = new GainNode(ctx, { gain });
      const pan = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 1.6, rolloffFactor: 1.3, positionX: x, positionY: y, positionZ: z });
      src.connect(g).connect(pan).connect(bus);
      g.connect(new GainNode(ctx, { gain: 0.25 })).connect(rings[zone]);
      src.start(0, Math.random() * buffers[name].duration);
      placed.push({ g, zone, gain });
    };
    place('wind', 'corridor', 3.1, 1.8, -1.4, 0.9);
    place('wind', 'corridor', 6.7, 1.8, -1.4, 0.6, 1.12);
    place('wind', 'corridor', 10.3, 1.8, -1.4, 0.8, 0.93);
    place('wind', 'well', 19.5, 3.9, -1.65, 0.9, 0.82);
    place('wind', 'well', 16.2, 4.8, -3.1, 0.7, 1.07);
    place('wind', 'back', 16.0, 1.8, 7.7, 0.7, 0.9);
    place('wind', 'back', -0.8, 1.8, 7.7, 0.6, 1.1);
    place('wind', 'ward', 4.5, 1.7, 11.5, 0.7, 0.95);
    place('wind', 'ward', 7.5, 1.7, 11.5, 0.5, 1.15);
    place('wind', 'passage', -2.8, 1.8, 2.3, 0.6, 1.05);
    place('drips', 'chamber', 11.8, 0.1, 9.6, 0.8, 0.9);
    place('drips', 'well', 17.6, 0.1, 1.9, 0.9);
    place('drips', 'roomB', 9.3, 0.1, 3.4, 0.6, 1.1);
    audio.ready = true;
  })();

  const last = {};
  const pick = (group) => {
    const list = buffers[group];
    let i;
    do i = Math.floor(Math.random() * list.length);
    while (list.length > 2 && (i === last[group] || i === last[`${group}2`]));
    last[`${group}2`] = last[group];
    last[group] = i;
    return list[i];
  };
  const shot = (buffer, gain, rate = 1, pan = 0, when = 0, to = own) => {
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
    src.connect(new GainNode(ctx, { gain })).connect(new StereoPannerNode(ctx, { pan })).connect(to);
    src.start(ctx.currentTime + when);
  };

  // ---- steps ----
  let effort = 0;
  let foot = 1;
  rig.footfall = (strength) => {
    if (!audio.ready || !audio.running) return;
    audio.steps++;
    const { x, y, z } = rig.pos;
    let zone = 'corridor';
    let deep = -9;
    for (const [name, zn] of Object.entries(ZONES)) {
      const d = inside(zn.box, x, z);
      if (d > deep) [deep, zone] = [d, name];
    }
    // on a flight of stairs the feet are between storeys
    const onStairs = zone === 'well' && Math.min(Math.abs(y), Math.abs(y - 1.6), Math.abs(y - 3.2)) > 0.06;
    // rubble lies deep along the walls and all over the side rooms; down the middle the floor is bare
    const reach = ZONES[zone].rubble;
    const onRubble = !onStairs && deep < reach * rand(0.75, 1.15);
    const loud = (strength > 0.4 ? 1.0 : 0.72) * rand(0.8, 1);
    foot = -foot;
    if (onRubble) {
      shot(pick('rubble'), loud * 0.9, rand(0.92, 1.08), foot * 0.12);
      shot(pick('hard'), loud * 0.22, rand(0.9, 1.0), foot * 0.12);
      if (Math.random() < 0.09) shot(pick('kick'), rand(0.25, 0.5), rand(0.9, 1.2), -foot * 0.3, rand(0.05, 0.15));
    } else {
      shot(pick('hard'), loud * (onStairs ? 0.95 : 0.8), rand(0.93, 1.05) * (onStairs ? 0.94 : 1), foot * 0.12);
      if (Math.random() < 0.3) shot(pick('rubble'), loud * 0.16, rand(1.0, 1.2), foot * 0.12); // grit under the sole
    }
    shot(pick('gear'), rand(0.16, 0.3) * (strength > 0.4 ? 1.5 : 1), rand(0.95, 1.08), 0, rand(0.01, 0.05));
    effort = Math.min(1, effort + (onStairs ? 0.05 : 0.012) * (strength > 0.4 ? 2.2 : 1));
    bump((strength > 0.4 ? 0.2 : 0.07) * rand(0.7, 1.1), rand(0.004, 0.012)); // (the step, come up through the body into the microphone)
  };

  // ---- the building, now and then ----
  let next = rand(30, 70);
  const FAR = [[17, 3.6, 2.4, 'well'], [9.3, 1.2, 3.6, 'roomB'], [3.2, 1.0, 3.8, 'roomA'], [18.5, 5.5, -2.0, 'well'], [0.6, 2.6, 0.0, 'corridor']];
  const settle = () => {
    const [x, y, z, zone] = FAR[Math.floor(Math.random() * FAR.length)];
    const src = new AudioBufferSourceNode(ctx, { buffer: pick('far'), playbackRate: rand(0.8, 1.05) });
    const g = new GainNode(ctx, { gain: rand(0.12, 0.25) });
    src.connect(g).connect(new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 2.5, rolloffFactor: 1, positionX: x, positionY: y, positionZ: z })).connect(bus);
    g.connect(rings[zone]);
    src.start();
  };

  const L = ctx.listener;
  audio.update = (dt) => {
    if (!audio.ready) return;
    const p = camera.position;
    const e = camera.matrixWorld.elements;
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = -e[8]; L.forwardY.value = -e[9]; L.forwardZ.value = -e[10];
      L.upX.value = e[4]; L.upY.value = e[5]; L.upZ.value = e[6];
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]);
    }
    // which space you are in, eased so a doorway is a passage and not a switch
    let sum = 0;
    const want = {};
    for (const [name, zn] of Object.entries(ZONES)) sum += want[name] = Math.max(0, Math.min(1, (inside(zn.box, rig.pos.x, rig.pos.z) + 0.9) / 1.2));
    const k = 1 - Math.exp(-dt * 4);
    const t = ctx.currentTime;
    for (const name of Object.keys(ZONES)) {
      weights[name] += ((sum > 0 ? want[name] / sum : name === 'corridor' ? 1 : 0) - weights[name]) * k;
      sends[name].gain.setTargetAtTime(weights[name] * (name === 'well' ? 0.55 : 0.4), t, 0.05);
    }
    // a wall between you and a sound takes most of it
    for (const s of placed) s.g.gain.setTargetAtTime(s.gain * (0.22 + 0.78 * weights[s.zone]), t, 0.08);
    loops.site.gain.setTargetAtTime(0.42 * weighed('site'), t, 0.2);
    // breath: barely there standing still, plain after the stairs
    effort = Math.max(0, effort - dt * 0.035);
    loops.breath.gain.setTargetAtTime(0.05 + 0.5 * effort * effort, t, 0.4);
    loops.breathRate.setTargetAtTime(1 + 0.3 * effort, t, 0.6);
    // wind over the microphone: by how fast the camera is being swung round and how fast the wearer is going
    const look = Math.atan2(-e[8], -e[10]);
    const swing = lookWas === null || dt <= 0 ? 0 : Math.atan2(Math.sin(look - lookWas), Math.cos(look - lookWas)) / dt; // (rad/s; a turn to the left is positive)
    lookWas = look;
    turning += (swing - turning) * (1 - Math.exp(-dt * 12));
    const going = Math.hypot(rig.vel.x, rig.vel.z);
    // (indoors there is little of it: most in the hall with its two storeys of open windows, least in the side rooms)
    const air = weighed('air');
    const blow = Math.min(1, Math.max(0, Math.abs(turning) - 0.7) / 4.5) ** 1.3 + 0.16 * Math.min(1, going / 3.4) ** 2;
    const gust = 0.72 + 0.28 * Math.sin(t * 23.1) * Math.sin(t * 6.7); // (never even)
    const amount = audio.running ? Math.min(1, blow) * air : 0;
    windGain.gain.setTargetAtTime(amount * gust * 0.55, t, 0.04);
    windLow.frequency.setTargetAtTime(240 + 900 * amount, t, 0.06);
    const side = Math.max(-1, Math.min(1, -turning / 2.5)); // (swung to the left, it is on the left)
    windPan.pan.setTargetAtTime(side * 0.9, t, 0.05);
    audio.wind.amount = amount;
    audio.wind.side = side;
    // covered: struck, it clears in a second; lying on it, it stays
    cover = Math.max(rig.dead ? 0.85 : 0, cover - dt * 1.1);
    lp.frequency.setTargetAtTime(6400 * 0.1 ** cover, t, 0.03);
    presence.gain.setTargetAtTime(5 * (1 - cover), t, 0.03);
    audio.cover = cover;
    if (loops.heart) {
      loops.heart.gain.setTargetAtTime(audio.running ? 2.4 * hearts : 0, t, 0.35);
      loops.heartRate.setTargetAtTime(1 + 0.45 * hearts, t, 0.5); // (a heart at rest, in the recording: faster the nearer you are to dead)
    }
    if (audio.running && (next -= dt) < 0) {
      next = rand(50, 140);
      settle();
    }
  };
  // ---- the pistol, and whatever else wants a sound ----
  /** A sound of the wearer's own, close to the microphone (so it rings in whichever space they stand in). */
  audio.one = (group, gain = 1, { rate = 1, when = 0, pan = 0 } = {}) => {
    if (audio.ready && audio.running && buffers[group]) shot(pick(group), gain, rate * rand(0.97, 1.03), pan, when);
  };
  /** A sound at a place in the building. */
  /**
   * `ref`: how far off it is still at its full level (a scream carries further than a chip of plaster). `dull`: it
   * comes round a corner or through a wall, and has lost what is above this many hertz. `echo`: how much of it goes to
   * the ring of the space it is in (more of what is heard from another room is that room). `same`: this recording
   * and no other of the group (what `at` returned for the same sound's other way to you). Returns the recording.
   */
  /** Whether there are recordings of that name. */
  audio.has = (group) => !!buffers[group];
  audio.at = (group, x, y, z, gain = 1, { rate = 1, when = 0, ref = 1.2, dull = 0, echo = 0.5, same = null } = {}) => {
    if (!audio.ready || !audio.running || !buffers[group]) return null;
    let zone = 'corridor';
    let deep = -9;
    for (const [name, zn] of Object.entries(ZONES)) {
      const d = inside(zn.box, x, z);
      if (d > deep) [deep, zone] = [d, name];
    }
    const buffer = same ?? pick(group);
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate * (same ? 1 : rand(0.95, 1.05)) });
    const g = new GainNode(ctx, { gain });
    const from = dull ? src.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: dull, Q: 0.5 })) : src;
    from.connect(g).connect(new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: ref, rolloffFactor: 1.1, positionX: x, positionY: y, positionZ: z })).connect(bus);
    g.connect(new GainNode(ctx, { gain: echo })).connect(rings[zone]);
    src.start(ctx.currentTime + when);
    audio.heard = (audio.heard ?? 0) + 1;
    (audio.groups ??= {})[group] = (audio.groups[group] ?? 0) + 1;
    if (dull) audio.dulled = (audio.dulled ?? 0) + 1;
    return buffer;
  };
  /** The wearer is hurt or frightened: their breath is heard at once, as after a climb. */
  audio.strain = (level) => {
    effort = Math.max(effort, Math.min(1, level));
  };
  /**
   * Struck steel: a plate rings at a few notes that are not multiples of one another, the high ones dying first.
   * `note` is its lowest, `hang` how long that lasts.
   */
  audio.ring = (x, y, z, note, hang = 0.5, gain = 0.3, when = 0) => {
    if (!audio.ready || !audio.running) return;
    let zone = 'corridor';
    let deep = -9;
    for (const [name, zn] of Object.entries(ZONES)) {
      const d = inside(zn.box, x, z);
      if (d > deep) [deep, zone] = [d, name];
    }
    const t0 = ctx.currentTime + when;
    const sum = new GainNode(ctx, { gain });
    for (const [ratio, level, life] of [[1, 1, 1], [1.006, 0.6, 0.9], [2.32, 0.55, 0.6], [3.9, 0.4, 0.38], [5.71, 0.28, 0.24], [8.2, 0.16, 0.14]]) {
      const f = note * ratio * rand(0.995, 1.005);
      if (f > 15000) continue;
      const osc = new OscillatorNode(ctx, { type: 'sine', frequency: f });
      const g = new GainNode(ctx, { gain: 0 });
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(level, t0 + 0.002);
      g.gain.setTargetAtTime(0, t0 + 0.002, (hang * life) / 3);
      osc.connect(g).connect(sum);
      osc.start(t0);
      osc.stop(t0 + hang * life * 2.5 + 0.1);
    }
    sum.connect(new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 1.2, rolloffFactor: 1.1, positionX: x, positionY: y, positionZ: z })).connect(bus);
    sum.connect(new GainNode(ctx, { gain: 0.5 })).connect(rings[zone]);
  };
  /** The shot timer's start signal: a hard, high tone worn on the belt. */
  audio.beep = (secs = 0.32) => {
    if (!audio.ready || !audio.running) return;
    const t0 = ctx.currentTime;
    const osc = new OscillatorNode(ctx, { type: 'square', frequency: 2850 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0.11, t0);
    g.gain.setValueAtTime(0.11, t0 + secs);
    g.gain.linearRampToValueAtTime(0, t0 + secs + 0.01);
    osc.connect(g).connect(bus);
    osc.start(t0);
    osc.stop(t0 + secs + 0.05);
    audio.beeps = (audio.beeps ?? 0) + 1;
  };
  /**
   * A shot: the crack at arm's length, far louder than the microphone can take (it clips, and its level circuit then
   * holds everything down for a moment), and what the place does with it. A shot is a blow to the air of the room it
   * is fired in, and the room answers by what it is, so the place round the muzzle is felt for at each shot
   * (`audio.measure`: see space.js) and the shot made of:
   *   the crack     always the same
   *   the walls     each of the nearest walls gives the crack back, as long after it as sound takes to go there and
   *                 back (a wall a metre off, six thousandths of a second), from its own side, duller and fainter the
   *                 further off it is. Close walls all round are a hard flutter on the heels of the shot.
   *   the pressure  shut in a small room with a low ceiling, the blow has nowhere to go: a heavy thump low in what the
   *                 microphone can take, which also makes its level circuit clamp down harder. None of it in a long
   *                 corridor, a high hall, or by an open window.
   *   the far end   the furthest wall the shot can reach gives it back whole and late, from that side: down a corridor,
   *                 a slap from its end a fifteenth of a second after.
   *   the tail      longer, lower and louder the more room there is for one; short and bright in a small room; less
   *                 of it where the air can get out.
   * It changes by degrees as the spot does: there is no one sound for a room and another for the corridor.
   */
  const again = (buffer, gain, when, pan, cut, to = bus, rate = 1) => {
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
    src.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cut, Q: 0.5 })).connect(new GainNode(ctx, { gain })).connect(new StereoPannerNode(ctx, { pan: Math.max(-1, Math.min(1, pan)) })).connect(to);
    src.start(ctx.currentTime + when);
  };
  const unit = (x) => Math.max(0, Math.min(1, x));
  audio.gunshot = () => {
    if (!audio.ready || !audio.running) return;
    audio.shots = (audio.shots ?? 0) + 1;
    const crack = pick('shot');
    const rate = rand(0.96, 1.03);
    shot(crack, 3.2, rate);
    const sp = audio.measure?.() ?? null;
    if (!sp) {
      // (nothing to feel the place with: the tail by which space it is, as it was)
      const big = weighed('big');
      const src = new AudioBufferSourceNode(ctx, { buffer: pick('tail'), playbackRate: rand(0.92, 1.05) });
      src.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 3200 })).connect(new GainNode(ctx, { gain: 0.9 * big })).connect(bus);
      src.start(ctx.currentTime + 0.012);
      return;
    }
    const tight = unit((6.5 - sp.far.d) / 3.5) * unit((5 - sp.up) / 2.2) * (1 - sp.open); // shut in: no far end, a low ceiling, no way out
    const roomy = unit((0.5 * sp.mean + 0.35 * Math.min(sp.far.d, 14) + 0.4 * sp.up - 2.2) / 5); // room for a tail
    // the walls
    for (const w of sp.near) {
      if (w.d > 7) continue;
      again(crack, (0.3 + 0.75 * tight) / (1 + 0.55 * w.d), (2 * w.d) / 343, w.side * 0.8, 3400 - 250 * w.d, bus, rate);
    }
    // the pressure
    if (tight > 0.04) again(crack, 2.6 * tight, 0.003, 0, 330, within, rate * 0.82);
    // the far end
    const slap = sp.far.d > 5 && sp.far.d < 25 ? (2 * sp.far.d) / 343 : 0;
    if (slap) again(crack, 1.5 * unit(8 / sp.far.d), slap, sp.far.side * 0.9, 1900, own, rate * 0.97);
    // the tail
    const src = new AudioBufferSourceNode(ctx, { buffer: pick('tail'), playbackRate: rand(0.94, 1.04) * (1.32 - 0.38 * roomy) });
    src.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4300 - 1500 * roomy })).connect(new GainNode(ctx, { gain: 0.95 * (0.14 + 0.95 * roomy) * (1 - 0.45 * sp.open) })).connect(bus);
    src.start(ctx.currentTime + 0.012);
    audio.lastShot = { tight, roomy, slap, walls: sp.near.filter((w) => w.d <= 7).map((w) => (2 * w.d) / 343), far: sp.far.d, up: sp.up, mean: sp.mean, open: sp.open };
  };
  audio.resume = () => {
    if (ctx.state !== 'running') ctx.resume();
    audio.running = true;
  };
  // How loud it all is (a setting), whether it is muted, and whether the camera's sound is held (the menu over a
  // paused game: the footage has stopped, and its sound with it).
  audio.volume = 1;
  audio.held = false;
  const level = (over = 0.03) => {
    out.gain.setTargetAtTime(audio.muted || audio.held ? 0 : 0.85 * audio.volume, ctx.currentTime, over);
    musicOut.gain.setTargetAtTime(audio.muted ? 0 : music.level * music.volume, ctx.currentTime, Math.max(0.01, music.over / 3));
  };
  audio.toggle = () => {
    audio.muted = !audio.muted;
    level();
    return audio.muted;
  };
  audio.loud = (volume) => {
    audio.volume = volume;
    level();
  };
  audio.hold = (held) => {
    audio.held = held;
    level(held ? 0.015 : 0.05);
  };
  // ---- outside the camera: the menus' own clicks and beeps, and the title's music. The microphone has no part in
  // either. The clicks are a small device's (no bass, no top); the music is the one thing here with all of both. ----
  const uiOut = new GainNode(ctx, { gain: 1 });
  uiOut.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 240, Q: 0.7 })).connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7200, Q: 0.7 })).connect(ctx.destination);
  /** One of the menu's sounds (a group of the manifest), by itself. */
  audio.ui = (group, gain = 1, rate = 1) => {
    if (!audio.ready || ctx.state !== 'running' || !buffers[group] || audio.muted) return false;
    const src = new AudioBufferSourceNode(ctx, { buffer: pick(group), playbackRate: rate });
    src.connect(new GainNode(ctx, { gain: gain * audio.volume })).connect(uiOut);
    src.start();
    audio.uis = (audio.uis ?? 0) + 1;
    return true;
  };
  const musicOut = new GainNode(ctx, { gain: 0 });
  musicOut.connect(ctx.destination);
  const music = { volume: 0.7, level: 0, over: 0.1, piece: null, playing: null, loads: {} };
  audio.music = music;
  /** A piece (public/audio/music/<name>.ogg), fetched once. */
  music.load = (name) => (music.loads[name] ??= fetch(`./audio/music/${name}.ogg`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('no such piece')))).then((d) => ctx.decodeAudioData(d)).catch(() => null));
  /** Plays it round and round (each is cut to join its own beginning); another that was playing gives place to it. */
  music.play = async (name) => {
    music.piece = name;
    const buffer = await music.load(name);
    if (music.piece !== name || !buffer || music.playing?.name === name) return;
    const old = music.playing;
    if (old) {
      old.g.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
      old.src.stop(ctx.currentTime + 3);
    }
    const src = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const g = new GainNode(ctx, { gain: 0 });
    src.connect(g).connect(musicOut);
    src.start();
    g.gain.setTargetAtTime(1, ctx.currentTime, old ? 0.5 : 0.01);
    music.playing = { name, src, g };
  };
  /** How much of it is heard (0: none, 1: the title's), reached over that many seconds. */
  music.to = (to, over = 1) => {
    music.level = to;
    music.over = over;
    level();
  };
  music.loud = (volume) => {
    music.volume = volume;
    music.over = 0.1;
    level();
  };
  return audio;
}
