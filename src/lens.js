// The camera's own look: what turns a clean render into footage from a small wide lens on a cheap sensor.
//   scene (rectilinear, very wide, rendered larger than the screen)
//     -> lens: the fisheye's bend, colour fringes and smeared edges
//     -> glow: light that spills round anything blown out
//     -> meter: how bright the frame is, so the exposure can hunt as a camera's does
//     -> grade: exposure, the sensor's hard clip, washed-out colour, noise, the dark edge of the image circle
import * as THREE from 'three';

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const VS = /* glsl */ `out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false });

export function createLens(renderer, { supersample = 1.6, halfAngle = 62, sourceHalfAngle = 69 } = {}) {
  const quad = new THREE.Mesh(tri, null);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCam = new THREE.Camera();
  const hf = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  let W = 0;
  let H = 0;
  let rtScene, rtLens, rtOpen, glow = [];
  const rtMeter = new THREE.WebGLRenderTarget(32, 18, { type: THREE.UnsignedByteType, depthBuffer: false });
  const meterPixels = new Uint8Array(32 * 18 * 4);
  const meterLate = new Uint8Array(32 * 18 * 4);
  let reading = false;
  let samples = 4;

  // ---- the lens ----
  // Out: a fisheye whose angle off the axis grows evenly with distance from the middle of the frame. In: the wide
  // rectilinear render. r is 1 at the left and right edges of the frame.
  const mLens = pass(
    /* glsl */ `
    precision highp float;
    uniform sampler2D tScene; uniform float uAspect, uHalf, uSrcTan, uFringe, uSmear;
    in vec2 vUv; layout(location = 0) out vec4 outC;
    vec2 toSource(vec2 q, float scale) {       // q: from the middle, x in -1..1
      float r = length(q) * scale;
      float theta = min(r * uHalf, 1.5);
      float k = r > 1e-5 ? tan(theta) / (uSrcTan * r) : uHalf / uSrcTan;
      vec2 s = q * scale * k;                  // -1..1 across the source's width
      return vec2(s.x, s.y * uAspect) * 0.5 + 0.5;
    }
    vec3 tap(vec2 q, float scale) {
      vec2 uv = toSource(q, scale);
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
      return texture(tScene, uv).rgb;
    }
    void main() {
      vec2 q = (vUv - 0.5) * 2.0; q.y /= uAspect;
      float r = length(q), r2 = r * r;
      // colours part company toward the edge: red is thrown wider than blue
      float f = uFringe * r2;
      // and the edge is soft: the picture is smeared along the line from the middle, more the further out
      float sm = uSmear * r2 * r2;
      vec3 c = vec3(0.0);
      const int N = 7;
      for (int i = 0; i < N; i++) {
        float t = (float(i) / float(N - 1) - 0.5) * sm;
        c.r += tap(q, 1.0 + t + f).r;
        c.g += tap(q, 1.0 + t).g;
        c.b += tap(q, 1.0 + t - f).b;
      }
      outC = vec4(c / float(N), 1.0);
    }`,
    { tScene: { value: null }, uAspect: { value: 1 }, uHalf: { value: THREE.MathUtils.degToRad(halfAngle) }, uSrcTan: { value: Math.tan(THREE.MathUtils.degToRad(sourceHalfAngle)) }, uFringe: { value: 0.012 }, uSmear: { value: 0.014 } },
  );

  // ---- glow ----
  const mDown = pass(
    /* glsl */ `
    precision highp float;
    uniform sampler2D tC; uniform vec2 uT; uniform float uKnee;
    in vec2 vUv; layout(location = 0) out vec4 outC;
    void main() {
      vec3 c = (texture(tC, vUv + uT * vec2(-1, -1)).rgb + texture(tC, vUv + uT * vec2(1, -1)).rgb + texture(tC, vUv + uT * vec2(-1, 1)).rgb + texture(tC, vUv + uT * vec2(1, 1)).rgb) * 0.25;
      // (first step only: what glows is what the sensor could not hold)
      if (uKnee > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(uKnee * 0.6, uKnee * 2.5, l); c = min(c, vec3(uKnee * 40.0)); }
      outC = vec4(c, 1.0);
    }`,
    { tC: { value: null }, uT: { value: new THREE.Vector2() }, uKnee: { value: 0 } },
  );
  const mUp = pass(
    /* glsl */ `
    precision highp float;
    uniform sampler2D tC, tB; uniform vec2 uT; uniform float uMix;
    in vec2 vUv; layout(location = 0) out vec4 outC;
    void main() {
      vec3 s = texture(tC, vUv).rgb * 4.0;
      s += (texture(tC, vUv + uT * vec2(1, 0)).rgb + texture(tC, vUv + uT * vec2(-1, 0)).rgb + texture(tC, vUv + uT * vec2(0, 1)).rgb + texture(tC, vUv + uT * vec2(0, -1)).rgb) * 2.0;
      s += texture(tC, vUv + uT * vec2(1, 1)).rgb + texture(tC, vUv + uT * vec2(-1, 1)).rgb + texture(tC, vUv + uT * vec2(1, -1)).rgb + texture(tC, vUv + uT * vec2(-1, -1)).rgb;
      outC = vec4(mix(texture(tB, vUv).rgb, s / 16.0, uMix), 1.0);
    }`,
    { tC: { value: null }, tB: { value: null }, uT: { value: new THREE.Vector2() }, uMix: { value: 0.6 } },
  );

  // ---- the meter: log brightness of the frame, weighted to its middle, in 8 bits ----
  const mMeter = pass(
    /* glsl */ `
    precision highp float;
    uniform sampler2D tC; in vec2 vUv; layout(location = 0) out vec4 outC;
    void main() {
      float l = dot(texture(tC, vUv).rgb, vec3(0.2126, 0.7152, 0.0722));
      outC = vec4(clamp((log2(max(l, 1e-6)) + 14.0) / 20.0, 0.0, 1.0), 0.0, 0.0, 1.0);
    }`,
    { tC: { value: null } },
  );

  // ---- the grade ----
  const mGrade = pass(
    /* glsl */ `
    precision highp float;
    uniform sampler2D tC, tG; uniform float uExposure, uGlow, uTime, uAspect, uNoise, uSharp, uWhite, uSat, uBlack; uniform vec2 uRes;
    uniform float uHurt, uWound; uniform vec2 uHurtDir;
    in vec2 vUv; layout(location = 0) out vec4 outC;
    float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec2 q = (vUv - 0.5) * 2.0; q.y /= uAspect;
      float r = length(q);
      vec3 c = texture(tC, vUv).rgb;
      // the camera sharpens its own picture, crudely: every edge gets a dark line on one side and a light one on the other
      vec2 px = 1.5 / uRes;
      vec3 nb = (texture(tC, vUv + vec2(px.x, 0.0)).rgb + texture(tC, vUv - vec2(px.x, 0.0)).rgb + texture(tC, vUv + vec2(0.0, px.y)).rgb + texture(tC, vUv - vec2(0.0, px.y)).rgb) * 0.25;
      const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
      c *= clamp(pow((dot(c, LUM) + 1e-5) / (dot(nb, LUM) + 1e-5), uSharp), 0.5, 1.9);
      c += texture(tG, vUv).rgb * uGlow;
      c *= uExposure;
      // light falls off toward the edge of a wide lens, and past the image circle there is none
      c *= 1.0 / pow(1.0 + 0.42 * r * r, 2.0);
      // a small sensor: straight for most of its range, then it clips, with a short knee and no more
      vec3 x = max(c, 0.0);
      vec3 hard = x / pow(1.0 + pow(x, vec3(2.6)), vec3(1.0 / 2.6));
      // (uWhite above 1.5: a little is kept of what is far too bright, so a wall across the yard is a pale shape in the window)
      vec3 roll = 0.55 + 0.45 * log(1.0 + max(x - 0.55, 0.0) / 0.095) / log(1.0 + (uWhite - 0.55) / 0.095);
      c = uWhite > 1.5 ? mix(x, min(roll, 1.0), step(0.55, x)) : hard;
      // its picture: thin colour, a cool cast, and blacks that sit down hard
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat) * vec3(0.965, 1.0, 1.04);
      c = pow(c, vec3(1.0 / 2.2));
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.72);
      c = max(c - uBlack, 0.0) / (1.0 - uBlack);
      // struck: red comes in from the edge of the picture, most on the side the blow came from, and goes again
      // (uHurt, uHurtDir); wounded, it stays at the edge and beats (uWound)
      float edge = smoothstep(0.2, 1.0, r);
      float side = 0.5 + 0.5 * dot(normalize(q + 1e-4), uHurtDir);
      float red = uHurt * edge * mix(0.45, 1.5, side) + uWound * edge * edge * (0.72 + 0.28 * sin(uTime * 6.5));
      c = mix(c, vec3(c.r * 0.85 + 0.2, c.g * 0.1, c.b * 0.08), clamp(red, 0.0, 0.9));
      // noise: coarse, strongest in the dark, a little of it coloured
      vec2 cell = floor(gl_FragCoord.xy / 1.6);
      float t = floor(uTime * 30.0);
      float n1 = hash(cell + t * 17.13) - 0.5, n2 = hash(cell * 1.7 + t * 29.7) - 0.5, n3 = hash(cell * 0.9 + t * 7.31) - 0.5;
      float amount = uNoise * mix(1.0, 0.35, smoothstep(0.0, 0.6, l));
      c += amount * (vec3(n1) * 0.8 + vec3(n2, n3, -n2 - n3) * 0.35);
      // faint line structure, as rolling read-out leaves in dim light
      c += amount * 0.25 * (hash(vec2(floor(gl_FragCoord.y / 2.0), t)) - 0.5);
      // and the recorder's blocks, which show in the dark, where it spends least
      c += (hash(floor(gl_FragCoord.xy / 8.0) + t * 3.7) - 0.5) * 0.3 * amount * (1.0 - smoothstep(0.0, 0.35, l));
      float circle = 1.0 - smoothstep(1.02, 1.17, r);
      outC = vec4(c * circle, 1.0);
    }`,
    { tC: { value: null }, tG: { value: null }, uExposure: { value: 1 }, uGlow: { value: 0.32 }, uTime: { value: 0 }, uAspect: { value: 1 }, uNoise: { value: 0.07 }, uSharp: { value: 0.9 }, uWhite: { value: 12 }, uSat: { value: 0.6 }, uBlack: { value: 0.03 }, uRes: { value: new THREE.Vector2() }, uHurt: { value: 0 }, uWound: { value: 0 }, uHurtDir: { value: new THREE.Vector2() } },
  );

  // ---- the shutter ----
  // A camera's picture is not an instant: its shutter is open for a while, and whatever moves in that while is drawn
  // along its path. Without that, a thing crossing the frame fast is a row of sharp, separate copies of itself, one a
  // frame, and reads as a low frame rate however many frames there are. So a frame can be made of several exposures
  // (see expose()), each a moment later than the last, added together here.
  const mAdd = pass(
    /* glsl */ `
    precision highp float;
    uniform sampler2D tC; uniform float uShare;
    in vec2 vUv; layout(location = 0) out vec4 outC;
    void main() { outC = vec4(texture(tC, vUv).rgb * uShare, 1.0); }`,
    { tC: { value: null }, uShare: { value: 1 } },
  );
  mAdd.blending = THREE.CustomBlending;
  mAdd.blendEquation = THREE.AddEquation;
  mAdd.blendSrc = THREE.OneFactor;
  mAdd.blendDst = THREE.OneFactor;
  mAdd.transparent = true;

  const run = (material, target) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
  };

  const lens = {
    exposure: 1,
    /** How bright the middle grey of the frame is held: lower is a darker picture. */
    key: 0.2,
    /** As far as the sensor can be pushed: past this a dark room stays dark. */
    maxExposure: 140,
    /** Night: how bright the brightest part of the frame is held (0: not looked at). */
    protect: 0,
    /** The source camera's vertical field of view, degrees: set your camera to this. */
    fov: 0,
    uniforms: { lens: mLens.uniforms, grade: mGrade.uniforms },
    /**
     * The meter is read a frame or two late, without waiting for the card (main.js sets it where frames are shown as
     * they come). Read at once, the page stands still each frame until the card has caught up with everything asked
     * of it, which is most of what a frame costs a slow machine's processor. An exposure that eases over a second
     * does not show two frames' lateness.
     */
    later: false,
    /** How large the place is drawn, and with how many samples a point (quality.js). */
    set(to) {
      if (to.supersample === supersample && to.samples === samples) return;
      supersample = to.supersample;
      samples = to.samples;
      const [w, h] = [W, H];
      W = H = 0;
      if (w && h) lens.resize(w, h);
    },
    resize(w, h) {
      if (w === W && h === H) return;
      W = w;
      H = h;
      for (const t of [rtScene, rtLens, rtOpen, ...glow.flat()]) t?.dispose();
      const sw = Math.round(w * supersample);
      const sh = Math.round(h * supersample);
      rtScene = new THREE.WebGLRenderTarget(sw, sh, { ...hf, depthBuffer: true, samples });
      rtLens = new THREE.WebGLRenderTarget(w, h, hf);
      rtOpen = new THREE.WebGLRenderTarget(sw, sh, hf);
      glow = [];
      let gw = w >> 1;
      let gh = h >> 1;
      for (let i = 0; i < 6 && gw > 8 && gh > 8; i++, gw >>= 1, gh >>= 1) glow.push([new THREE.WebGLRenderTarget(gw, gh, hf), new THREE.WebGLRenderTarget(gw, gh, hf)]);
      const aspect = w / h;
      mLens.uniforms.uAspect.value = aspect;
      mGrade.uniforms.uAspect.value = aspect;
      mGrade.uniforms.uRes.value.set(w, h);
      lens.fov = THREE.MathUtils.radToDeg(2 * Math.atan(mLens.uniforms.uSrcTan.value / aspect));
    },
    /**
     * One of the several moments a frame's shutter is open for: the scene as it is now, added to the frame at `share`
     * of its light. `first` begins the frame. Then render(..., true) makes the picture from what was gathered.
     */
    expose(scene, camera, share, first) {
      renderer.setRenderTarget(rtScene);
      renderer.render(scene, camera);
      // (the first moment is written over whatever the last frame left; the rest are added to it. Not cleared and then
      // added to: a clear here takes the colour the scene's sky was last cleared with, and every frame was being laid
      // over a sheet of sky)
      const was = renderer.autoClear;
      renderer.autoClear = false;
      mAdd.blending = first ? THREE.NoBlending : THREE.CustomBlending;
      mAdd.uniforms.tC.value = rtScene.texture;
      mAdd.uniforms.uShare.value = share;
      run(mAdd, rtOpen);
      renderer.autoClear = was;
    },
    /**
     * Draws a frame. `settle` jumps the exposure to where it wants to be (a still, or the first frame). `gathered`:
     * the frame was exposed in parts (see expose) and is made from those; otherwise the scene is drawn now, once.
     */
    render(scene, camera, dt, time, settle = false, gathered = false) {
      if (!gathered) {
        renderer.setRenderTarget(rtScene);
        renderer.render(scene, camera);
      }
      mLens.uniforms.tScene.value = gathered ? rtOpen.texture : rtScene.texture;
      run(mLens, rtLens);
      // glow
      let src = rtLens;
      for (let i = 0; i < glow.length; i++) {
        mDown.uniforms.tC.value = src.texture;
        mDown.uniforms.uT.value.set(0.5 / src.width, 0.5 / src.height);
        mDown.uniforms.uKnee.value = i === 0 ? 1.1 / Math.max(lens.exposure, 1e-4) : 0;
        run(mDown, glow[i][0]);
        src = glow[i][0];
      }
      let up = glow[glow.length - 1][0];
      for (let i = glow.length - 2; i >= 0; i--) {
        mUp.uniforms.tC.value = up.texture;
        mUp.uniforms.tB.value = glow[i][0].texture;
        mUp.uniforms.uT.value.set(1 / up.width, 1 / up.height);
        run(mUp, glow[i][1]);
        up = glow[i][1];
      }
      // meter the lens picture and move the exposure toward what it asks for
      mMeter.uniforms.tC.value = rtLens.texture;
      run(mMeter, rtMeter);
      if (lens.later && !settle && renderer.readRenderTargetPixelsAsync) {
        if (!reading) {
          reading = true;
          renderer.readRenderTargetPixelsAsync(rtMeter, 0, 0, 32, 18, meterLate).then(
            () => { meterPixels.set(meterLate); reading = false; },
            () => { reading = false; lens.later = false; },
          );
        }
      } else renderer.readRenderTargetPixels(rtMeter, 0, 0, 32, 18, meterPixels);
      let sum = 0;
      let weight = 0;
      for (let y = 0; y < 18; y++) {
        for (let x = 0; x < 32; x++) {
          const dx = (x + 0.5) / 32 - 0.5;
          const dy = (y + 0.5) / 18 - 0.5;
          const w = Math.exp(-(dx * dx + dy * dy) * 5);
          sum += (meterPixels[(x + y * 32) * 4] / 255) * w;
          weight += w;
        }
      }
      const logAvg = (sum / weight) * 20 - 14;
      let want = lens.key / 2 ** logAvg;
      if (lens.protect) {
        // In the dark with a torch the frame is mostly black, and going by its average the camera would open right up
        // and burn the lit spot to nothing. This one also looks at its brightest fiftieth and holds that just past white.
        const v = Array.from({ length: 32 * 18 }, (_, i) => meterPixels[i * 4]).sort((a, b) => b - a);
        let top = 0;
        for (let i = 0; i < 10; i++) top += 2 ** ((v[i] / 255) * 20 - 14);
        want = Math.min(want, lens.protect / (top / 10));
      }
      want = THREE.MathUtils.clamp(want, 0.02, lens.maxExposure);
      // a camera stops down quickly when light floods in and opens up slowly in the dark
      const rate = want < lens.exposure ? 5.5 : 1.6;
      lens.exposure = settle ? want : lens.exposure * (want / lens.exposure) ** (1 - Math.exp(-dt * rate));
      mGrade.uniforms.tC.value = rtLens.texture;
      mGrade.uniforms.tG.value = up.texture;
      mGrade.uniforms.uExposure.value = lens.exposure;
      mGrade.uniforms.uTime.value = time;
      run(mGrade, null);
    },
  };
  return lens;
}
