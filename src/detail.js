// How large the place's photographs are loaded: whole, or at half the size each way (tools/pack.mjs makes both).
//
// Whole, they take about two gigabytes of the graphics card's memory, which a card built into a laptop's processor
// shares with everything else the machine is doing. At half size they take a quarter of that and are a quarter of the
// download, and on the smaller picture such a machine draws (quality.js) the difference is hard to find. It has to be
// decided before anything is loaded, so it goes by what is known then:
//   ?tex=half or ?tex=full          asked for by name
//   a level chosen in SETTINGS      HIGH is whole, anything lower is half (from the next visit)
//   left to the game                half where the last visit settled on LOW or LOWEST, where Patch says the machine
//                                   is a slow one, where the browser says it has little memory, or where the card's
//                                   own name says it is built into a processor or is no card at all
import { SET } from './settings.js';

let known = null;
/** True where the place's pictures are to be loaded at half size. */
export function halfDetail(renderer) {
  if (known !== null) return known;
  const q = new URLSearchParams(location.search);
  if (q.has('tex')) return (known = q.get('tex') === 'half');
  if (q.has('q')) return (known = Number(q.get('q')) >= 2);
  if (SET.quality >= 0) return (known = SET.quality >= 1);
  if (SET.found >= 2) return (known = true);
  if (window.patch?.quality === 'medium' || window.patch?.quality === 'low') return (known = true);
  if (navigator.deviceMemory && navigator.deviceMemory <= 4) return (known = true);
  let name = '';
  try {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch {
    // (it will not say)
  }
  return (known = /swiftshader|llvmpipe|software|basic render|mali|adreno|powervr|videocore/i.test(name) || (/intel/i.test(name) && !/arc/i.test(name)));
}
