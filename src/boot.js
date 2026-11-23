// What is seen while the place is made: the camera switching itself on. Its own readout, a line for each thing that
// has really been made ready (the place's shapes and light, its surfaces, what is kept, the pistol and its torch,
// them, the sound), and a bar. Lines of text and nothing that moves, so that it reads the same however busy the page
// is while it loads. The first lines are in the page itself (index.html), there before any of this has run.
const el = document.getElementById('boot-text');
// what each is called, what is said when it is done, and how far along the whole that puts us
const LINES = [
  ['sensor', 'SENSOR', 'OK', 0.3],
  ['lens', 'LENS', 'OK', 0.55],
  ['storage', 'STORAGE', '61% FREE', 0.62],
  ['torch', 'TORCH', 'OK', 0.74],
  ['link', 'LINK', 'NO SIGNAL', 0.9],
  ['microphone', 'MICROPHONE', 'OK', 1],
];
const done = new Set();
let part = 0; // (how far the one now being made has come, 0 to 1)
let last = '';
const NL = String.fromCharCode(10);
const draw = (foot = '') => {
  if (!el) return;
  const now = LINES.findIndex(([name]) => !done.has(name));
  const rows = LINES.map(([name, label, say], i) => {
    if (now !== -1 && i > now) return '';
    const dots = '.'.repeat(18 - label.length);
    const said = done.has(name) ? (name === 'link' ? `<span class="warn">${say}</span>` : say) : '';
    return `${label} ${dots} ${said}`;
  }).filter(Boolean);
  const from = now <= 0 ? 0 : LINES[now - 1][3];
  const at = now === -1 ? 1 : from + (LINES[now][3] - from) * part;
  const cells = 24, full = Math.round(at * cells);
  const text = ['UNIT 4417 · CAM 2', 'FIRMWARE 2.1.7', '', ...rows, '', `<span class="bar">${'█'.repeat(full)}<span class="rest">${'█'.repeat(cells - full)}</span></span> ${String(Math.round(at * 100)).padStart(3)}%`, '', foot].join(NL);
  if (text !== last) el.innerHTML = last = text;
};
export const boot = {
  /** One of them is ready. */
  done(name) {
    done.add(name);
    part = 0;
    draw();
  },
  /** How far the one being made has come. */
  part(p) {
    part = Math.max(0, Math.min(1, p));
    draw();
  },
  /** A last line under the bar (what is waited for). */
  say(foot) {
    draw(foot);
  },
};
draw();
