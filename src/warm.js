// Getting the place onto the graphics card a little at a time, while the camera's readout is still up.
//
// Left to itself the first picture drawn sends every photograph to the card, links every surface's shader and hands
// over every shape in one go: three seconds in which the page answers nothing, not a key, not the tab's own close
// button (and Patch's test, rightly, fails a page that does that). So before anything is drawn:
//   pictures   each is sent to the card by itself, and the page is given back to the browser every few milliseconds;
//   shaders    all are set linking at once, and waited for without holding the page (the card links them aside);
//   shapes     each thing is then drawn once, alone, into a picture a few points across, which hands its shapes over
//              and uses its shader for the first time, again a few milliseconds at a go, and the card is waited for
//              between goes, since the page being done is not the card being done.
// Asked again later (the pistol and the figures are made after the place), it does only what is new.
import * as THREE from 'three';

const sent = new WeakSet(), drawn = new WeakSet();
const breathe = () => new Promise((r) => setTimeout(r, 0));
const BUDGET = 8; // milliseconds of work before the page is given back

/** Resolves once the card has done everything asked of it so far (or after a second, whichever is first). */
function settled(gl) {
  const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return breathe();
  gl.flush();
  return new Promise((done) => {
    const t0 = performance.now();
    const look = () => {
      const s = gl.clientWaitSync(sync, 0, 0);
      if (s === gl.TIMEOUT_EXPIRED && performance.now() - t0 < 1000) return void setTimeout(look, 4);
      gl.deleteSync(sync);
      done();
    };
    look();
  });
}

/** `onPart(0..1)` is told how far it has got. */
export async function warm(renderer, scene, camera, onPart = () => {}) {
  const gl = renderer.getContext();
  const textures = [], things = [];
  scene.traverse((o) => {
    for (const m of [].concat(o.material ?? [])) {
      const take = (t) => { if (t?.isTexture && !t.isRenderTargetTexture && !t.isDepthTexture && t.image && !sent.has(t)) { sent.add(t); textures.push(t); } };
      for (const k in m.uniforms ?? {}) take(m.uniforms[k].value);
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'envMap']) take(m[k]);
    }
    if ((o.isMesh || o.isPoints || o.isLine) && o.material && !drawn.has(o)) things.push(o);
  });
  const all = textures.length + things.length * 2 || 1;
  let done = 0, t0 = performance.now();
  const pause = async () => {
    if (performance.now() - t0 < BUDGET) return;
    onPart(done / all);
    await breathe();
    t0 = performance.now();
  };
  // pictures
  for (const t of textures) {
    try { renderer.initTexture(t); } catch { /* (one that cannot be sent yet is sent when first drawn) */ }
    done++;
    await pause();
  }
  await settled(gl);
  // shaders
  try { await renderer.compileAsync(scene, camera); } catch { /* (linked at first use, as before) */ }
  done += things.length;
  onPart(done / all);
  // shapes: each drawn once, alone, very small
  const small = new THREE.WebGLRenderTarget(8, 8, { depthBuffer: true });
  const eye = camera.clone();
  eye.layers.set(31);
  const was = renderer.getRenderTarget(), auto = scene.matrixWorldAutoUpdate, background = scene.background;
  scene.updateMatrixWorld();
  scene.matrixWorldAutoUpdate = false;
  scene.background = null;
  let since = 0;
  for (const o of things) {
    drawn.add(o);
    // (what is hidden for now is warmed too: it and whatever holds it are shown for this one drawing)
    const hidden = [];
    for (let p = o; p; p = p.parent) if (!p.visible) { hidden.push(p); p.visible = true; }
    const culled = o.frustumCulled;
    o.frustumCulled = false;
    o.layers.enable(31);
    try {
      renderer.setRenderTarget(small);
      renderer.render(scene, eye);
    } catch { /* (drawn when first seen, as before) */ }
    o.layers.disable(31);
    o.frustumCulled = culled;
    for (const p of hidden) p.visible = false;
    done++;
    if (++since >= 6 || performance.now() - t0 >= BUDGET) {
      since = 0;
      onPart(done / all);
      await settled(gl);
      t0 = performance.now();
    }
  }
  scene.matrixWorldAutoUpdate = auto;
  scene.background = background;
  renderer.setRenderTarget(was);
  small.dispose();
  await settled(gl);
  onPart(1);
}
