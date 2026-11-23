// What the player has set, kept between visits (the menu changes them: src/menu.js).
//   sound, music   how loud, 0 to 1 (the game's own sound; the title's music)
//   piece          which of the title's pieces
//   look, stick    how fast the mouse and the right stick turn you, 0.4 to 2
//   invert         up is down, on both
//   motion         how much of the wearer's movement the picture shows: 0 all of it, 1 less, 2 least
//   rumble         a shot felt in the controller's grips
//   pad            whose marks a controller's buttons are told by: 'auto' (by its name), 'ps' or 'xbox'
//   quality        how much the picture asks of the machine: -1 left to the game, 0 (all of it) to 3 (least); and
//   found          the level the game last settled on by itself (quality.js)
const KEEP = 'stairwell.settings';
const DEFAULT = { sound: 1, music: 0.7, piece: 0, look: 1, stick: 1, invert: false, motion: 0, rumble: true, pad: 'auto', quality: -1, found: 0 };
export const SET = { ...DEFAULT };
try {
  const kept = JSON.parse(localStorage.getItem(KEEP) || '{}');
  for (const k in DEFAULT) if (typeof kept[k] === typeof DEFAULT[k]) SET[k] = kept[k];
} catch {
  // (nothing kept, or nowhere to keep it)
}
export const save = () => {
  try {
    localStorage.setItem(KEEP, JSON.stringify(SET));
  } catch {
    // (kept for this visit only)
  }
};
/** How much of the camera's movement is shown, for each `motion`. */
export const MOTION = [1, 0.6, 0.3];
