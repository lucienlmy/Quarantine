// How much the picture asks of the machine, and the watch that lowers it where frames come slowly.
//
// What costs most here is how many times the place is drawn for one frame (the shutter's exposures: main.js) and how
// large it is drawn (the lens draws it larger than the screen and bends it down: lens.js). So a level is those, the
// size of the torch's shadow picture, and how fine the screen's own grain may be:
//   shutter   exposures a frame (motion drawn along its path; one is a sharp copy a frame)
//   ss        how many times the screen's size the place is drawn at, each way
//   dpr       the most device pixels to a CSS pixel
//   samples   samples a point (smooth edges)
//   shadow    the torch's shadow picture, pixels each way
//   every     that picture is drawn afresh every so many frames
// SET.quality is what the player chose: -1 leaves it to the watch, 0 to 3 is a level held whatever happens.
//
// The watch (only when left to it, and never in a test that drives the clock): frames are timed two seconds at a go.
// Two slow goes running, and it steps down a level. If the step made nothing faster, the picture was not what was
// slow (a screen that shows thirty a second, a machine busy elsewhere): it steps back and stops watching. It never
// steps up while the game is open, so the picture does not hunt; but what it settled on is kept, and the next visit
// begins one level above that, so a machine that was only busy that day finds its way back up.
//
// Patch can say a level too (window.patch.quality, where its performance mode is on): left to the watch, the game
// begins no higher than that, and steps down when Patch says to while it plays.
import { SET, save } from './settings.js';

export const LEVELS = [
  { name: 'HIGH', shutter: 4, ss: 1.6, dpr: 1.25, samples: 4, shadow: 2048, every: 1 },
  { name: 'MEDIUM', shutter: 2, ss: 1.3, dpr: 1, samples: 4, shadow: 2048, every: 1 },
  { name: 'LOW', shutter: 1, ss: 1.0, dpr: 1, samples: 4, shadow: 1024, every: 1 },
  { name: 'LOWEST', shutter: 1, ss: 1.0, dpr: 0.7, samples: 2, shadow: 1024, every: 2 },
];
const SLOW = 23.5; // milliseconds a frame: under about 42 a second
const GO = 2000; // milliseconds timed at a go
const last = LEVELS.length - 1;
const clamp = (v) => Math.max(0, Math.min(last, Math.round(v)));

export function createQuality({ params, stepped, apply }) {
  const pinned = params.has('q') ? clamp(Number(params.get('q'))) : null; // (?q=0..3: a level, for looking at it)
  const said = () => ({ high: 0, medium: 1, low: 2 })[window.patch?.quality] ?? 0;
  // (?watch: a test that drives the clock tries the watch itself. Patch's test draws fifteen frames a second whatever
  // the machine, and is shown the game at its best: no watch there.)
  const real = (!stepped || params.has('watch')) && !params.has('patch-test');
  const watching = () => pinned === null && real && SET.quality < 0;
  const quality = { level: 0, watched: false };
  // (left to the watch: one above where the last visit settled, and no higher than Patch says)
  let found = real ? Math.max(clamp(SET.found - 1), said()) : 0;
  let settled = false; // the watch has stopped for this visit
  let frames = [], began = 0, was = 0, slow = 0, rest = 0, before = null;
  const reset = (wait = 0) => { frames = []; began = 0; slow = 0; rest = wait; };
  const set = (level) => {
    level = clamp(level);
    if (level === quality.level && quality.applied) return;
    quality.level = level;
    quality.applied = true;
    apply(LEVELS[level]);
    reset(1200);
  };
  /** What the player chose, or the watch's own, put into effect. */
  quality.choose = () => set(pinned ?? (SET.quality >= 0 ? SET.quality : found));
  const keep = () => { if (SET.found !== found) { SET.found = found; save(); } };

  /** Once for every frame shown (`drew`: the place was drawn in it). `now` in milliseconds. */
  quality.frame = (now, drew) => {
    quality.watched = watching() && !settled;
    const dt = now - was;
    was = now;
    if (!quality.watched || !drew || (document.hidden && !stepped) || dt > 250 || dt <= 0) return void reset(rest);
    if (rest > 0) return void (rest -= dt);
    if (!began) began = now;
    frames.push(dt);
    if (now - began < GO) return;
    frames.sort((a, b) => a - b);
    const typical = frames[frames.length >> 1];
    frames = [];
    began = 0;
    if (before) {
      // (a step down was just made: did it help?)
      const [level, time] = before;
      before = null;
      if (typical > time * 0.88) {
        found = level;
        settled = true;
        keep();
        return void set(found);
      }
      keep();
    }
    if (typical <= SLOW) return void (slow = 0);
    if (++slow < 2 && typical < SLOW * 1.6) return;
    if (quality.level >= last) return void (settled = true);
    before = [quality.level, typical];
    found = quality.level + 1;
    set(found);
  };
  // (Patch lowers it while the game plays: followed, when it is left to the watch)
  try {
    window.patch?.addEventListener?.('qualitychange', () => {
      if (!watching()) return;
      found = Math.max(found, said());
      set(found);
    });
  } catch {
    // (no such thing here)
  }
  quality.choose();
  return quality;
}
