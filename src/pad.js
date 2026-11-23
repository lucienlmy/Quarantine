// A controller: a PlayStation or an Xbox one, or any the browser maps the standard way. Laid out as the best known
// shooters lay theirs out, so that nobody has to learn it (the names are PlayStation's, then Xbox's):
//   left stick   walk, as fast as it is pushed          L3 / LS   hurry (while the stick stays pushed)
//   right stick  look                                   L2 / LT   aim          R2 / RT   fire
//   Square / X   use what is in front of you (a door, ammunition, a crate, the power, one of you on the floor); with
//                nothing there to use, or nothing you can pay for, reload
//   D-pad up     the torch (by itself: nothing that is pressed in a hurry puts it out)
//   L1 / R1 (LB / RB)   lean left / right while held;  L3 / R3 while aiming: lean, pressed again to straighten
//   Options / Menu: the menu          the touchpad, Share / View: mute          once a game is over, Cross / A: again
// Triangle / Y, Circle / B and Cross / A do nothing while you play. Outside the game (the place by itself) Share sets
// up the target course and starts a run at it, and D-pad down brings the encounter round again.
// A shot is felt in the grips.
import { SET } from './settings.js';
import { device } from './device.js';

const DEAD = 0.14;
const stick = (x, y) => {
  const m = Math.hypot(x, y);
  if (m < DEAD) return [0, 0, 0];
  const k = Math.min(1, (m - DEAD) / (1 - DEAD));
  return [(x / m) * k, (y / m) * k, k];
};

export function createPad(rig, vm, audio, startRun, again, use = null, game = null) {
  // (`game`: { over() } where a game is being played; null in the place by itself)
  const pad = { connected: false, used: false, lean: 0, name: '' };
  let was = [];
  let latch = 0;
  let wasAiming = false;
  pad.update = (dt) => {
    // (a browser driven by a test sees the real controller on this desk too, and whoever is holding it: tests get
    // none, unless they bring a made-up one)
    const real = !navigator.webdriver || window.__gp;
    const gp = real ? [...(navigator.getGamepads?.() ?? [])].find((g) => g && g.connected && g.buttons.length >= 12) : null;
    pad.connected = !!gp;
    if (!gp) {
      rig.stick.x = rig.stick.y = 0;
      pad.lean = 0;
      return;
    }
    pad.name = gp.id;
    if (!device.id) device.id = gp.id;
    const b = gp.buttons.map((x) => x.value > 0.5 || x.pressed);
    if (pad.off) {
      // (a menu is up, and reads the controller for itself: nothing here is done with it)
      rig.stick.x = rig.stick.y = 0;
      pad.lean = 0;
      rig.run = false;
      was = b;
      wasAiming = false;
      return;
    }
    const hit = (i) => b[i] && !was[i];
    const [mx, my, mm] = stick(gp.axes[0], gp.axes[1]);
    const [lx, ly, lm] = stick(gp.axes[2], gp.axes[3]);
    if (mm > 0 || lm > 0 || b.some(Boolean)) {
      if (!pad.used) audio.resume(); // (the browser may still want one click before it lets sound start)
      pad.used = true;
      device.kind = 'pad';
      device.id = gp.id;
    }
    rig.stick.x = mx;
    rig.stick.y = -my;
    // look: gentle near the middle, quick at the edge, slower while aiming
    const aiming = gp.buttons[6].value > 0.3;
    const rate = (aiming ? 0.5 : 1) * (0.35 + 0.65 * lm) * SET.stick;
    rig.yaw -= lx * 3.1 * rate * dt;
    rig.pitch = Math.min(1.2, Math.max(-1.2, rig.pitch - ly * 2.0 * rate * dt * (SET.invert ? -1 : 1)));
    if (aiming !== wasAiming) rig.aiming = aiming; // (only when the trigger moves: the mouse may be aiming too)
    wasAiming = aiming;
    if (hit(7) && vm?.fire() && SET.rumble) gp.vibrationActuator?.playEffect?.('dual-rumble', { duration: 90, strongMagnitude: 0.85, weakMagnitude: 0.6 })?.catch?.(() => {});
    if (hit(2) && !use?.()) vm?.reload();
    if (hit(12)) vm?.torch.toggle();
    if (hit(9)) pad.pause ? pad.pause() : audio.toggle(); // (Options: the menu, where there is one)
    if (hit(17)) audio.toggle();
    if (game) {
      if (hit(8)) audio.toggle();
      if (hit(0) && game.over()) again?.();
    } else {
      if (hit(8)) startRun?.();
      if (hit(13)) again?.(); // d-pad down: the zombies' encounter once more
    }
    // hurry: L3 starts it, letting the stick go (or aiming) ends it
    if (hit(10) && !aiming) rig.run = true;
    if (mm < 0.5 || aiming) rig.run = false;
    // lean: the shoulder buttons while held; or, aiming, a click of either stick, clicked again to straighten
    if (aiming) {
      if (hit(10)) latch = latch === -1 ? 0 : -1;
      if (hit(11)) latch = latch === 1 ? 0 : 1;
    } else latch = 0;
    pad.lean = (b[5] ? 1 : 0) - (b[4] ? 1 : 0) || latch;
    was = b;
  };
  return pad;
}
