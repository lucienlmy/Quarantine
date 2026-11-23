// What is seen before the game and over it: the title, and the menus. All of it is the camera's own.
//
// There is no other place than the one the game is played in. For the title the camera has been set down on the
// corridor floor where the game begins, the pistol lying on the rubble beside it with its torch still on, down the
// corridor's length; it is on STANDBY, its record mark hollow. Over that picture, in the lettering the camera stamps its footage with, are
// the game's name and four things to choose. Now and then the torch falters, and when it steadies somebody is
// standing down the corridor who was not; it falters again and they are gone. Each time they are nearer. Nothing
// about when is regular.
//
//   wait     the place is made and the page waits for a press (a browser lets sound begin only at one). Skipped
//            where sound may start by itself.
//   reveal   the camera comes on: its catch and pips, the dark lifts off the picture, the music comes up
//   title    START RECORDING, CONTROLS, SETTINGS, CREDITS
//   start    chosen: the button and two beeps, the mark goes red, the music stops dead, and the camera is picked up
//            off the floor to the chest it is worn on, the pistol brought up after it. No cut.
//   play     the game. Esc (which lets the mouse go), Tab, P or a controller's Options holds it.
//   pause    the footage held still, greyed and lined, its sound stopped; the music comes back, quieter. RESUME,
//            START OVER, CONTROLS, SETTINGS, CREDITS, END RECORDING (back to the title).
//
// The music is the one thing in the game that the camera's microphone has no part in (it has bass; nothing the
// camera hears has any): it belongs to being outside the recording, and stops the moment recording begins.
//
// Worked with the mouse, with the arrows or W and S, Enter, and Esc to go back, or with a controller: the d-pad or
// the left stick, ✕ to choose, ○ to go back. Left and right change a setting. What is set is kept (settings.js).
import * as THREE from 'three';
import { MOTION, SET, save } from './settings.js';
import { device, label, padKind } from './device.js';

// (the name is the designer's to settle: this line is all there is to change, and the page's <title>)
const NAME = 'QUARANTINE'; // (the designer, 2026-11-22: "ooh i like quarantine"; it was STAIRWELL, and the stairs are shut)
const UNDER = 'NIGHT · NO WAY OUT';
const PIECES = [['DREAD', 'music_00'], ['UNDERTOW', 'music_01'], ['HAUNTING', 'music_02']];
const Q = new URLSearchParams(location.search);
const nums = (name, d) => (Q.get(name) ?? d).split(',').map(Number);
const rad = THREE.MathUtils.degToRad;
const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };

export function createMenu({ canvas, rig, vm, audio, game, pad, world, again, net = null, coop = null, quality = null }) {
  const $ = (id) => document.getElementById(id);
  const el = { osd: $('osd'), name: $('osd-name'), sub: $('osd-sub'), head: $('osd-head'), list: $('osd-list'), foot: $('osd-foot'), boot: $('boot'), unit: $('unit') };
  const zs = vm.zombies;
  const menu = { state: 'wait', page: 'main', sel: 0, t: 0, note: '' };
  // (what is in the player's hands, 'keys' or 'pad': one thing for the game and the menus both, kept in device.js)
  Object.defineProperty(menu, 'device', { get: () => device.kind, set: (v) => { device.kind = v; } });
  // (the controls can be looked at for a controller that is not in use: which is being shown, 'keys', 'ps' or 'xbox')
  let shown = null;
  const KINDS = ['keys', 'ps', 'xbox'];
  const showing = () => shown ?? (menu.device === 'pad' ? padKind() : 'keys');
  el.name.textContent = NAME;
  el.sub.textContent = UNDER;

  const apply = () => {
    audio.loud?.(SET.sound);
    audio.music?.loud(SET.music);
    rig.motion = MOTION[SET.motion] ?? 1;
  };
  apply();
  const snd = (name, gain = 1) => audio.ui?.(name, gain);

  // ---- where the camera and the pistol lie for the title: beside where the game begins, looking the way it does ----
  const [sx, , sz] = world.meta.start;
  const yaw0 = rad(world.meta.startYaw);
  const F = new THREE.Vector3(-Math.sin(yaw0), 0, -Math.cos(yaw0)); // ahead
  const R = new THREE.Vector3(Math.cos(yaw0), 0, -Math.sin(yaw0)); // to the right
  // (the camera: how far ahead of the start and to its right, how high, tipped up and rolled over by so many degrees)
  const [ca, cr, ch, cp, cl] = nums('titlecam', '-0.1,0.45,0.16,7,-4');
  const camPos = new THREE.Vector3(sx, ch, sz).addScaledVector(F, ca).addScaledVector(R, cr);
  const camQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(cp), yaw0, rad(cl), 'YXZ'));
  // (the pistol: ahead of the camera and to its right, how high, turned, its muzzle propped up, and laid on its side.
  // It lies on the rubble beside the camera and a little behind it, out of the picture: on the floor itself its torch
  // lit nothing but the first lump of plaster in front of it, and the corridor beyond was black. From a hand's
  // breadth up, the beam clears the rubble and runs the corridor's length.)
  const [ga, gr, gh, gy, gp, gl] = nums('titlegun', '-0.15,-0.5,0.2,-3,3,90');
  const gunPos = camPos.clone().addScaledVector(F, ga).addScaledVector(R, gr).setY(gh);
  const gunQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(gp), yaw0 + rad(gy), rad(gl), 'YXZ'));

  // ---- whoever is down the corridor ----
  // (how far ahead of the camera each time, how far to its right, and whether it is turned toward you)
  const SPOTS = [[11.4, -0.3, false], [8.7, 0.25, false], [6.3, -0.25, true], [4.2, 0.2, true], [2.5, 0.0, true]];
  const fig = { z: null, wait: 0, n: 0, flick: null };
  const firstWait = () => Number(Q.get('figure') ?? rand(16, 28));
  const swap = () => {
    if (fig.z) {
      zs.away(fig.z);
      fig.z = null;
      // (after the nearest it starts over from the far end, and not soon)
      fig.wait = fig.n % SPOTS.length === 0 ? rand(40, 70) : rand(16, 38);
      return;
    }
    const [ahead, side, toward] = SPOTS[fig.n % SPOTS.length];
    const x = camPos.x + F.x * ahead + R.x * side, z = camPos.z + F.z * ahead + R.z * side;
    const at = zs.nav?.nearest(x, z) ?? [x, z];
    fig.z = zs.stand(at[0], at[1], toward ? Math.atan2(-F.x, -F.z) : Math.atan2(F.x, F.z));
    fig.wait = fig.n % SPOTS.length === SPOTS.length - 1 ? rand(2.2, 3.4) : rand(5, 9); // (the nearest does not stay)
    fig.n++;
  };
  const direct = (dt) => {
    if (!zs) return;
    if (fig.flick) {
      // the torch falters: out, back for a moment, out for longer (whoever it is comes or goes in that dark), and on
      const t = (fig.flick.t += dt);
      vm.torch.on = !(t < 0.08 || (t > 0.2 && t < 0.44) || (t > 0.53 && t < 0.58));
      if (!fig.flick.done && t > 0.3) {
        fig.flick.done = true;
        swap();
      }
      if (t > 0.62) {
        vm.torch.on = true;
        fig.flick = null;
      }
    } else if ((fig.wait -= dt) <= 0) fig.flick = { t: 0, done: false };
  };

  // ---- the place put as the title has it, and given back ----
  const lay = () => {
    again();
    rig.keys.clear();
    rig.aiming = false;
    rig.set = { pos: camPos, quat: camQuat, mix: 1 };
    vm.laid = { pos: gunPos, quat: gunQuat };
    vm.lower = 0;
    vm.torch.on = true;
    game.hold = true;
    pad.off = true;
    if (zs) zs.still = true;
    if (fig.z) zs.away(fig.z);
    Object.assign(fig, { z: null, wait: firstWait(), n: 0, flick: null });
  };

  // ---- the pages ----
  const A = (name, act, tone = '') => ({ name, act, tone });
  const S = (name, key, lo, hi, step) => ({ name, key, lo, hi, step });
  const P = (name, options, get, set) => ({ name, options, get, set });
  const controls = () => {
    const k = showing(), n = (what) => label(what, k);
    return k === 'keys'
      ? [['WALK', n('walk')], ['LOOK', n('look')], ['HURRY', n('hurry')], ['FIRE', n('fire')], ['AIM', n('aim')], ['RELOAD', n('reload')], ['OPEN · BUY', n('use')], ['TORCH', n('torch')], ['LEAN', n('lean')], ['PAUSE', globalThis.patch ? 'TAB' : n('pause')], ['MUTE', n('mute')]]
      : [['WALK', n('walk')], ['LOOK', n('look')], ['HURRY', n('hurry')], ['FIRE', n('fire')], ['AIM', n('aim')], ['OPEN · BUY · RELOAD', n('use')], ['TORCH', n('torch')], ['LEAN', n('lean')], ['PAUSE', n('pause')], ['MUTE', n('mute')]];
  };
  const CREDITS = [
    ['SURFACES', 'POLY HAVEN · AMBIENTCG'],
    ['SCANS', 'MADE BY MANY ON SKETCHFAB · CC BY 4.0'],
    ['FIGURES', 'MARTINEZEQUIELGORNO · MOTION FROM MIXAMO'],
    ['ARMS AND PISTOL', 'DJMAESEN'],
    ['SOUND AND MUSIC', 'SONNISS GDC GAME AUDIO BUNDLES'],
  ];
  const pages = {
    main: () => (menu.state === 'pause'
      ? coop?.active
        ? [A('RESUME', () => resume()), ...(net.state.host ? [A('START OVER', () => { resume(); net.start(); })] : []), A('CONTROLS', () => go('controls')), A('SETTINGS', () => go('settings')), A('CREDITS', () => go('credits')), A('LEAVE ROOM', () => net.leave())]
        : [A('RESUME', () => resume()), A('START OVER', () => { again(); resume(); }), A('CONTROLS', () => go('controls')), A('SETTINGS', () => go('settings')), A('CREDITS', () => go('credits')), A('END RECORDING', () => toTitle())]
      : [A('START RECORDING', () => begin()), ...(net?.available && !Q.has('patch-test') ? [A('PLAY TOGETHER', () => go('together'))] : []), A('CONTROLS', () => go('controls')), A('SETTINGS', () => go('settings')), A('CREDITS', () => go('credits'))]),
    // with others (net.js, coop.js): a room of your own to send friends the link to, or whoever else is looking
    together: () => (net.state.phase === 'joining' ? [A('BACK', () => go('main'))] : [A('CREATE ROOM', () => net.friend()), A('QUICK MATCH', () => net.quick()), A('BACK', () => go('main'))]),
    room: () => [...(net.state.host ? [A('START', () => net.start())] : []), A('INVITE', () => invite()), A('LEAVE', () => net.leave())],
    settings: () => [
      S('SOUND', 'sound', 0, 1, 0.1), S('MUSIC', 'music', 0, 1, 0.1),
      P('PIECE', PIECES.map((p) => p[0]), () => SET.piece, (v) => { SET.piece = v; audio.music?.play(PIECES[v][1]); }),
      S('MOUSE', 'look', 0.4, 2, 0.1), S('STICK', 'stick', 0.4, 2, 0.1),
      P('INVERT LOOK', ['OFF', 'ON'], () => +SET.invert, (v) => { SET.invert = !!v; }),
      P('CAMERA MOTION', ['FULL', 'LESS', 'LEAST'], () => SET.motion, (v) => { SET.motion = v; }),
      P('RUMBLE', ['OFF', 'ON'], () => +SET.rumble, (v) => { SET.rumble = !!v; }),
      // (how much the picture asks of the machine: left to the game, or held at a level. quality.js)
      ...(quality ? [P('QUALITY', ['AUTO', 'HIGH', 'MEDIUM', 'LOW', 'LOWEST'], () => SET.quality + 1, (v) => { SET.quality = v - 1; quality.choose(); })] : []),
      P('FULL SCREEN', ['OFF', 'ON'], () => +!!document.fullscreenElement, (v) => { try { if (v) document.documentElement.requestFullscreen?.()?.catch?.(() => {}); else document.exitFullscreen?.()?.catch?.(() => {}); } catch { /* not allowed here */ } }),
      A('BACK', () => go('main')),
    ],
    // (shown for whatever is in use; chosen by hand, it is only looked at, unless a controller is in use and it is
    // said to be the other make: then its buttons are told by that make's marks from now on)
    controls: () => [P('SHOWN FOR', ['KEYS', 'PLAYSTATION', 'XBOX'], () => KINDS.indexOf(showing()), (v) => {
      shown = KINDS[v];
      if (menu.device === 'pad' && shown !== 'keys') { SET.pad = shown; save(); }
    }), A('BACK', () => { shown = null; go('main'); })],
    credits: () => [A('ALL CREDITS', () => window.open('./CREDITS.md', '_blank', 'noopener')), A('BACK', () => go('main'))],
  };
  let items = [];
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const render = () => {
    items = pages[menu.page]();
    menu.sel = Math.min(menu.sel, items.length - 1);
    const paused = menu.state === 'pause';
    const big = menu.page === 'main' && !paused;
    el.osd.classList.toggle('big', big);
    el.head.textContent = menu.page === 'main' ? (paused ? (coop?.active ? 'MENU' : '\u275a\u275a PAUSED') : '') : menu.page === 'together' ? 'PLAY TOGETHER' : menu.page === 'room' ? `ROOM ${net.state.code ?? ''}` : menu.page.toUpperCase();
    let above = '';
    if (menu.page === 'controls') above = `<div class="lines">${controls().map(([a, b]) => `<div><span class="lab">${a}</span>${esc(b)}</div>`).join('')}</div>`;
    if (menu.page === 'together' && net.state.phase === 'joining') above = '<div class="lines"><div>CONNECTING</div></div>';
    if (menu.page === 'room') {
      // (who is here, in the order they came; and what is waited for)
      const who = net.state.players.map((p, i) => `<div><span class="lab">UNIT ${i + 1}</span>${esc(p.name.toUpperCase().slice(0, 14))}${p.host ? ' \u00b7 HOST' : ''}${p.me ? ' \u00b7 YOU' : ''}</div>`).join('');
      const waits = net.state.host ? (net.state.quick ? (net.state.players.length > 1 ? 'STARTING' : 'LOOKING FOR OTHERS') : '') : `WAITING FOR ${esc((net.state.hostName || 'THE HOST').toUpperCase().slice(0, 14))}`;
      above = `<div class="lines">${who}${waits ? `<div>&nbsp;</div><div>${waits}</div>` : ''}</div>`;
    }
    if (menu.page === 'credits') above = `<div class="lines">${CREDITS.map(([a, b]) => `<div><span class="lab">${a}</span>${esc(b)}</div>`).join('')}</div>`;
    el.list.innerHTML = above + items.map((it, i) => {
      const on = i === menu.sel;
      let value = '';
      if (it.key) {
        const k = (SET[it.key] - it.lo) / (it.hi - it.lo);
        value = `<span class="bar"><i style="width:${Math.round(k * 100)}%"></i></span><span class="num">${it.hi > 1 ? SET[it.key].toFixed(1) : Math.round(SET[it.key] * 10)}</span>`;
      } else if (it.options) value = `<span class="opt">${on ? '◀ ' : ''}${it.options[it.get()]}${on ? ' ▶' : ''}</span>`;
      return `<div class="row${on ? ' on' : ''}${value ? ' set' : ''}" data-i="${i}"><span class="lab">${on ? '▶ ' : '  '}${it.name}</span>${value}</div>`;
    }).join('');
    const pick = `${label('choose')} CHOOSE`;
    const back = menu.device === 'pad' ? `${label('back')} BACK` : (globalThis.patch ? 'TAB BACK' : 'ESC BACK'); // (on Patch, Esc is kept by Patch's own layer over a game and never reaches it: there Tab goes back)
    el.foot.textContent = menu.note || (menu.page === 'room' ? `${pick} · ${back.replace('BACK', 'LEAVE')}` : menu.page === 'main' ? (paused ? `${pick} · ${back.replace('BACK', 'RESUME')}` : pick) : `${pick} · ${back}${menu.page === 'settings' ? ' · ◀ ▶ CHANGE' : ''}`);
  };
  const go = (page) => {
    const from = menu.page;
    menu.page = page;
    // (back on the first page, the line you went in by; a page that is only to be read opens on its way back)
    menu.sel = page === 'main' ? Math.max(0, pages.main().findIndex((it) => it.name === (from === 'together' ? 'PLAY TOGETHER' : from.toUpperCase()))) : page === 'settings' || page === 'together' || page === 'room' ? 0 : pages[page]().length - 1;
    menu.note = '';
    render();
  };
  const move = (by) => {
    const was = menu.sel;
    menu.sel = (menu.sel + by + items.length) % items.length;
    if (menu.sel !== was) snd('ui_move', 0.7);
    render();
  };
  const change = (by) => {
    const it = items[menu.sel];
    if (!it) return;
    if (it.key) {
      const v = Math.min(it.hi, Math.max(it.lo, Math.round((SET[it.key] + by * it.step) * 10) / 10));
      if (v === SET[it.key]) return;
      SET[it.key] = v;
    } else if (it.options) it.set((it.get() + by + it.options.length) % it.options.length);
    else return;
    apply();
    save();
    snd('ui_tick', 0.7);
    render();
  };
  const choose = () => {
    const it = items[menu.sel];
    if (!it) return;
    if (it.act) {
      // (starting, resuming and stopping have the camera's own beeps)
      if (!['START RECORDING', 'RESUME', 'START OVER', 'END RECORDING', 'START'].includes(it.name)) snd(it.name === 'BACK' || it.name === 'LEAVE' ? 'ui_back' : 'ui_choose', 0.7);
      it.act();
    } else change(1);
  };
  const back = () => {
    if (menu.page === 'room') {
      snd('ui_back', 0.7);
      net.leave();
    } else if (menu.page !== 'main') {
      snd('ui_back', 0.7);
      go('main');
    } else if (menu.state === 'pause') resume();
  };

  // ---- from one state to the next ----
  const show = () => {
    document.body.classList.toggle('menu', menu.state === 'title' || menu.state === 'pause' || menu.state === 'reveal' || menu.state === 'wait');
    document.body.classList.toggle('paused', menu.state === 'pause' && !coop?.active);
    el.osd.classList.toggle('shown', menu.state === 'title' || menu.state === 'pause');
    el.unit.innerHTML = `CAM ${coop?.active ? coop.unit ?? 1 : 2} \u00b7 UNIT 4417 ${menu.state === 'play' || menu.state === 'start' || coop?.active ? '<span class="rec">\u25cf</span>' : menu.state === 'pause' ? '\u275a\u275a' : '\u25cb'}`;
  };
  const locked = () => document.pointerLockElement === canvas;
  let pending = null; // (what waits for the mouse to be taken: a browser may refuse it for a moment after Esc)
  const lock = (then) => {
    // (Patch's test plays in a window that cannot take the mouse: there it goes ahead without)
    if (menu.device === 'pad' || locked() || Q.has('patch-test')) return void then();
    pending = then;
    menu.note = '';
    const asked = canvas.requestPointerLock?.();
    asked?.catch?.(() => refused());
    if (!canvas.requestPointerLock) then();
  };
  const refused = () => {
    if (!pending) return;
    menu.note = menu.state === 'pause' ? 'CLICK TO RESUME' : 'CLICK TO START';
    render();
  };
  document.addEventListener('pointerlockerror', refused);
  let wasLocked = false;
  document.addEventListener('pointerlockchange', () => {
    const now = locked();
    if (now && pending) {
      const then = pending;
      pending = null;
      menu.note = '';
      then();
    } else if (!now && wasLocked && menu.state === 'play' && !menu.quietly) openPause();
    else if (!now && wasLocked && menu.state === 'start') menu.soon = true; // (let go while being picked up: held once on your feet)
    wasLocked = now;
  });
  const wake = () => {
    if (menu.state !== 'wait') return;
    audio.resume();
    menu.state = 'reveal';
    menu.t = 0;
    snd('ui_on', 0.8);
    audio.music?.play(PIECES[SET.piece]?.[1] ?? PIECES[0][1]);
    audio.music?.to(1, 5);
    el.boot.classList.add('gone');
    show();
    render();
  };
  const begin = () => lock(() => {
    snd('ui_rec', 0.85);
    audio.music?.to(0, 0.04);
    if (fig.z) zs.away(fig.z);
    fig.z = null;
    fig.flick = null;
    vm.torch.on = true;
    again();
    game.hold = false;
    if (zs) zs.still = false;
    menu.state = 'start';
    menu.t = 0;
    show();
  });
  const openPause = () => {
    if (menu.state !== 'play') return;
    if (Q.has('trace')) console.log('openPause ' + new Error().stack.split(String.fromCharCode(10)).slice(1, 5).join(' | '));
    menu.state = 'pause';
    menu.page = 'main';
    menu.sel = 0;
    menu.note = '';
    fresh = true;
    rig.keys.clear();
    rig.aiming = false;
    pad.off = true;
    if (coop?.active) snd('ui_choose', 0.7); // (with others nothing is held: the menu is over a game that goes on)
    else {
      audio.hold?.(true);
      snd('ui_pause', 0.8);
      audio.music?.to(0.5, 2);
    }
    if (locked()) document.exitPointerLock?.();
    show();
    render();
  };
  const resume = () => lock(() => {
    if (Q.has('trace')) console.log('resumed');
    menu.state = 'play';
    pad.off = false;
    audio.hold?.(false);
    snd(coop?.active ? 'ui_back' : 'ui_resume', 0.8);
    audio.music?.to(0, 0.04);
    show();
  });
  const toTitle = () => {
    snd('ui_pause', 0.8);
    lay();
    menu.state = 'title';
    menu.page = 'main';
    menu.sel = 0;
    audio.hold?.(false);
    audio.music?.to(1, 3);
    show();
    render();
  };
  pad.pause = openPause;
  menu.pause = openPause;

  // ---- with others: the room, and the runs it begins ----
  const invite = async () => {
    const got = await net.invite();
    menu.note = !got ? 'NO LINK' : got.copied ? 'LINK COPIED' : got.link;
    render();
  };
  const WHY = { room_not_found: 'NO SUCH ROOM', room_full: 'ROOM FULL', room_needs_update: 'RELOAD FOR THE NEW VERSION', lost: 'CONNECTION LOST' };
  /** The room has changed (who is in it, whether there is one): the page that shows it is shown again. */
  menu.netChanged = () => {
    if (menu.state !== 'title' && menu.state !== 'pause' && menu.state !== 'reveal' && menu.state !== 'wait') return;
    if (menu.state !== 'pause') {
      if (net.state.phase === 'lobby' && menu.page !== 'room') go('room');
      else if ((net.state.phase === 'idle' || net.state.phase === 'off') && menu.page === 'room') go('together');
      if (net.state.why && menu.page === 'together') menu.note = WHY[net.state.why] ?? 'COULD NOT CONNECT';
    }
    render();
  };
  /** The room says a run is on, or that it is back to waiting, or there is no room any more. */
  menu.staged = (stage, info) => {
    if (stage === 'play') {
      const fresh = menu.state === 'title' || menu.state === 'reveal' || menu.state === 'wait';
      if (menu.state === 'wait' || menu.state === 'reveal') { el.boot.classList.add('gone'); audio.resume(); }
      snd('ui_rec', 0.85);
      audio.music?.to(0, 0.04);
      if (fig.z) zs.away(fig.z);
      fig.z = null;
      fig.flick = null;
      vm.torch.on = true;
      coop.begin(info.n);
      game.hold = false;
      if (zs) zs.still = false;
      audio.hold?.(false);
      menu.page = 'main';
      if (fresh) {
        // (from the room: picked up off the floor, as alone)
        menu.state = 'start';
        menu.t = 0;
        if (!rig.set) rig.set = { pos: camPos, quat: camQuat, mix: 1 };
      } else {
        // (a run begun over while one was on: at once)
        rig.set = null;
        vm.laid = null;
        vm.lower = 0;
        pad.off = false;
        menu.state = 'play';
      }
      if (menu.device !== 'pad' && !locked()) canvas.requestPointerLock?.()?.catch?.(() => {});
      show();
      render();
    } else if (stage === 'lobby') {
      if (coop.active) {
        coop.end();
        lay();
        menu.state = 'title';
        audio.hold?.(false);
        audio.music?.to(1, 3);
        if (locked()) document.exitPointerLock?.();
      }
      menu.page = 'room';
      menu.sel = 0;
      show();
      render();
    } else {
      const was = coop.active;
      coop.end();
      if (was || menu.state === 'play' || menu.state === 'start' || menu.state === 'pause') {
        if (locked()) document.exitPointerLock?.();
        toTitle();
      }
      if (menu.page === 'room') menu.page = 'together';
      menu.sel = 0;
      if (net.state.why) menu.note = WHY[net.state.why] ?? 'CONNECTION LOST';
      render();
    }
  };
  /** What is said in the middle of the picture when the game is on and the mouse is not held. */
  menu.hint = () => (menu.state === 'play' && coop?.active && menu.device !== 'pad' && !locked() ? 'CLICK TO LOOK' : '');

  // ---- what the hands do ----
  window.addEventListener('keydown', (e) => {
    if (menu.state === 'play' || menu.state === 'start') {
      if (menu.state === 'play' && !e.repeat && (e.code === 'Escape' || e.code === 'Tab' || e.code === 'KeyP')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openPause();
      } else if (menu.state === 'start' && menu.t < 0.8) e.stopImmediatePropagation(); // (not yet on your feet)
      else if (e.code === 'Tab') e.preventDefault();
      return;
    }
    e.stopImmediatePropagation(); // (none of this is the game's)
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.code === 'KeyM' && !e.repeat) return void audio.toggle();
    if (menu.device !== 'keys') { menu.device = 'keys'; render(); }
    if (menu.state === 'wait') return void wake();
    if (menu.state === 'reveal') return void (menu.t = Math.max(menu.t, 1.6)); // (a press brings the menu at once)
    if (e.code === 'ArrowUp' || e.code === 'KeyW') move(-1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') move(1);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') change(-1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') change(1);
    else if (!e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyF')) choose();
    else if (!e.repeat && (e.code === 'Escape' || e.code === 'Backspace' || e.code === 'Tab')) back();
  }, true);
  window.addEventListener('keyup', (e) => {
    if (menu.state !== 'play' && menu.state !== 'start') e.stopImmediatePropagation();
  }, true);
  window.addEventListener('mousedown', (e) => {
    if (menu.state === 'wait') { e.stopImmediatePropagation(); return void wake(); }
    if (pending && (menu.state === 'pause' || menu.state === 'title')) { e.stopImmediatePropagation(); return void canvas.requestPointerLock?.()?.catch?.(() => refused()); }
    if (menu.state === 'title' || menu.state === 'pause' || menu.state === 'reveal') e.stopImmediatePropagation();
  }, true);
  el.list.addEventListener('mousemove', (e) => {
    const row = e.target.closest?.('.row');
    if (!row) return;
    const i = Number(row.dataset.i);
    if (menu.device === 'pad') menu.device = 'keys';
    if (i !== menu.sel) { menu.sel = i; snd('ui_move', 0.5); render(); }
  });
  el.list.addEventListener('click', (e) => {
    const row = e.target.closest?.('.row');
    if (!row || (menu.state !== 'title' && menu.state !== 'pause')) return;
    menu.sel = Number(row.dataset.i);
    const it = items[menu.sel];
    if (it?.key || it?.options) {
      // (a setting: its left half takes it down, its right half up)
      const box = row.getBoundingClientRect();
      change(e.clientX < box.left + box.width * 0.55 ? -1 : 1);
    } else choose();
  });
  window.addEventListener('blur', () => openPause());
  document.addEventListener('visibilitychange', () => { if (document.hidden) openPause(); });
  document.addEventListener('fullscreenchange', () => { if (menu.page === 'settings' && menu.state !== 'play') render(); });

  // a controller, read here while a menu is up (pad.js has it while the game is played)
  let was = [], heldFor = 0, heldDir = 0, fresh = true; // (fresh: a menu has just come up, and what is held down now was not pressed for it)
  const padNav = (dt) => {
    const real = !navigator.webdriver || window.__gp;
    const gp = real ? [...(navigator.getGamepads?.() ?? [])].find((g) => g && g.connected && g.buttons.length >= 12) : null;
    if (!gp) return;
    const b = gp.buttons.map((x) => x.value > 0.5 || x.pressed);
    if (fresh) {
      fresh = false;
      was = b;
      heldDir = -1;
    }
    const hit = (i) => b[i] && !was[i];
    const ax = Math.abs(gp.axes[0]) > 0.6 ? Math.sign(gp.axes[0]) : 0, ay = Math.abs(gp.axes[1]) > 0.6 ? Math.sign(gp.axes[1]) : 0;
    const dir = b[12] || ay < 0 ? 1 : b[13] || ay > 0 ? 2 : b[14] || ax < 0 ? 3 : b[15] || ax > 0 ? 4 : 0;
    const any = b.some(Boolean) || dir;
    if (any && menu.device !== 'pad') { menu.device = 'pad'; audio.resume(); render(); }
    if (menu.state === 'wait') { if (b.some((x, i) => x && !was[i])) wake(); was = b; return; }
    if (menu.state === 'reveal') { if (b.some((x, i) => x && !was[i])) menu.t = Math.max(menu.t, 1.6); was = b; return; }
    // (a direction held goes on after a moment, quickly)
    let step = 0;
    if (heldDir === -1) { if (!dir) heldDir = 0; } else if (dir !== heldDir) { heldDir = dir; heldFor = 0; step = dir; } else if (dir && (heldFor += dt) > 0.38) { heldFor -= 0.11; step = dir; }
    if (step === 1) move(-1);
    else if (step === 2) move(1);
    else if (step === 3) change(-1);
    else if (step === 4) change(1);
    if (hit(0)) choose();
    else if (hit(1)) back();
    else if (hit(9) && menu.state === 'pause') resume();
    was = b;
  };

  /**
   * Once a frame. Says whether the place is to be moved on and drawn this frame (it is not while the game is held:
   * the footage stands still).
   */
  menu.frame = (dt) => {
    menu.t += dt;
    if (menu.state === 'play') return true;
    if (menu.state === 'pause') { padNav(dt); return !!coop?.active; }
    if (menu.state === 'start') {
      // picked up: the camera to the chest over a second, the pistol brought up from below after it
      const t = menu.t;
      rig.set.mix = 1 - smooth(t / 1.15);
      if (t > 0.5 && vm.laid) {
        vm.laid = null;
        vm.lower = 1;
        audio.one?.('gear', 0.45);
      }
      if (!vm.laid) vm.lower = 1 - smooth((t - 0.55) / 0.75);
      if (t > 0.8) pad.off = false;
      if (t >= 1.35) {
        rig.set = null;
        vm.lower = 0;
        menu.state = 'play';
        show();
        if (menu.soon) openPause();
        menu.soon = false;
      }
      return true;
    }
    padNav(dt);
    if (menu.state === 'reveal') {
      const want = menu.t > 1.5;
      if (want !== el.osd.classList.contains('shown')) el.osd.classList.toggle('shown', want);
      if (menu.t > 2.4) { menu.state = 'title'; show(); }
    }
    if (menu.state === 'title') direct(dt);
    return true;
  };
  /** The line under the camera's stamp, while a menu has it. */
  menu.line = () => (menu.state === 'play' || menu.state === 'start' || menu.state === 'pause' ? null : 'STANDBY');

  /** The place is made: the title's picture is set up under the dark, and the page waits for a press if it must. */
  menu.open = async () => {
    lay();
    menu.state = 'wait';
    show();
    render();
    // (where a browser lets sound start by itself, there is nothing to wait for)
    audio.ctx?.resume?.().catch?.(() => {});
    await new Promise((r) => setTimeout(r, 180));
    if ((audio.ctx?.state === 'running' && !Q.has('wait')) || Q.has('nowait') || Q.has('patch-test')) wake(); // (?wait: as a browser that asks for the press)
    else el.boot.classList.add('ask');
    // (opened by a friend's link: into their room)
    const code = await net?.launched();
    if (code) net.join(code);
  };
  menu.fig = fig;
  menu.wake = wake;
  menu.begin = () => begin();
  return menu;
}
