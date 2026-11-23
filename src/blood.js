// Blood, from two pictures and not drawn here (CC0, from OpenGameArt: public/tex/blood, credited in CREDITS.md):
//   spatter.png  a wide field of spattered blood, thousands of drops, by ExileGL
//   burst.png    one wet burst, by TobiasM
// Pieces are cut out of the first, each faded out toward its edge so that no square shows:
//   spatters  loose clusters of drops: what flies out of a struck body, and what it leaves on a wall or the floor
//   dense     thick patches with a dark middle: a wound
// and the second is the instant a round goes in. All of it is the blood's own colour, deep and uneven as the pictures
// have it; whoever draws it gives it the light that is on it (nothing in this place may give light of its own).
// (At first blood here was the white puff that plaster dust is drawn with, tinted red: it read as pink smoke.)
import * as THREE from 'three';

const SIZE = 256;
const blank = () => {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
export const blood = { spatters: Array.from({ length: 6 }, blank), dense: Array.from({ length: 3 }, blank), burst: blank(), ready: false };

/** Cuts a square out of a picture into a texture, faded to nothing from `keep` of the way out to its edge. */
const cut = (texture, image, x, y, side, keep, middle = 0) => {
  const g = texture.image.getContext('2d');
  g.clearRect(0, 0, SIZE, SIZE);
  g.globalCompositeOperation = 'source-over';
  g.drawImage(image, x, y, side, side, 0, 0, SIZE, SIZE);
  if (middle) {
    // (a wound: dark and wet at its middle)
    const m = g.createRadialGradient(SIZE / 2, SIZE / 2, 0, SIZE / 2, SIZE / 2, SIZE * 0.3);
    m.addColorStop(0, `rgba(38,2,2,${middle})`);
    m.addColorStop(0.55, `rgba(70,4,4,${middle * 0.75})`);
    m.addColorStop(1, 'rgba(90,6,6,0)');
    g.fillStyle = m;
    g.fillRect(0, 0, SIZE, SIZE);
  }
  g.globalCompositeOperation = 'destination-in';
  const r = g.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.5 * keep, SIZE / 2, SIZE / 2, SIZE * 0.5);
  r.addColorStop(0, 'rgba(0,0,0,1)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, SIZE, SIZE);
  g.globalCompositeOperation = 'source-over';
  texture.needsUpdate = true;
};

const field = new Image();
field.onload = () => {
  // (where in the picture each piece comes from: places with plenty in them, and different from one another)
  const W = field.naturalWidth, H = field.naturalHeight;
  const at = [[0.08, 0.1], [0.42, 0.3], [0.7, 0.12], [0.1, 0.55], [0.5, 0.62], [0.74, 0.5]];
  blood.spatters.forEach((t, i) => cut(t, field, at[i][0] * W, at[i][1] * H, Math.min(W, H) * 0.36, 0.45));
  const thick = [[0.33, 0.33], [0.06, 0.6], [0.62, 0.68]];
  blood.dense.forEach((t, i) => cut(t, field, thick[i][0] * W, thick[i][1] * H, Math.min(W, H) * 0.2, 0.35, 0.9));
  blood.ready = true;
};
field.src = './tex/blood/spatter.png';
const one = new Image();
one.onload = () => cut(blood.burst, one, 0, 0, one.naturalWidth, 0.8);
one.src = './tex/blood/burst.png';
