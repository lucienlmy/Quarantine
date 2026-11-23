// What the player has in their hands, and what its controls are called on it: the keyboard and mouse, a PlayStation
// controller or an Xbox one. Whatever was last touched is the one in use (main.js and pad.js say so as it happens,
// menu.js while a menu is up); every line that names a control asks here for the name.
import { SET } from './settings.js';

export const device = { kind: 'keys', id: '' }; // kind: 'keys' or 'pad'; id: the controller's own name for itself, once one has been seen
/** 'ps' or 'xbox': which the controller is taken for. By its name, unless the player has said (SET.pad). A controller that does not say is taken for an Xbox one, as most others are laid out and marked. */
export const padKind = () => (SET.pad === 'ps' || SET.pad === 'xbox' ? SET.pad : /054c|dualshock|dualsense|playstation|wireless controller|ps[345]/i.test(device.id) ? 'ps' : 'xbox');
const NAMES = {
  keys: { walk: 'W A S D', look: 'MOUSE', hurry: 'SHIFT', fire: 'LEFT MOUSE', aim: 'RIGHT MOUSE', reload: 'R', use: 'E', torch: 'F', lean: 'Z \u00b7 C', pause: 'ESC', mute: 'M', choose: 'ENTER', back: 'ESC', again: 'X' },
  ps: { walk: 'L STICK', look: 'R STICK', hurry: 'L3', fire: 'R2', aim: 'L2', reload: '\u25a1', use: '\u25a1', torch: 'D-PAD \u2191', lean: 'L1 \u00b7 R1', pause: 'OPTIONS', mute: 'TOUCHPAD', choose: '\u2715', back: '\u25cb', again: '\u2715' },
  xbox: { walk: 'L STICK', look: 'R STICK', hurry: 'LS', fire: 'RT', aim: 'LT', reload: 'X', use: 'X', torch: 'D-PAD \u2191', lean: 'LB \u00b7 RB', pause: 'MENU', mute: 'VIEW', choose: 'A', back: 'B', again: 'A' },
};
/** What a control is called on what is in use (or on `kind`: 'keys', 'ps' or 'xbox'). */
export const label = (what, kind = device.kind === 'pad' ? padKind() : 'keys') => NAMES[kind][what];
