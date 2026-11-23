// The place: the baked scene from Blender and the materials that show it. Nothing here is lit while it runs. The
// shell (walls, floors, stairs) reads two baked maps through its second UV set: where direct sun falls (sharp, 8 bit)
// and everything else that reaches it (sky through the openings, light bounced round the building; soft, half float).
// The dressing (frames, rails, rubble, boards) carries its light on its vertices.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { halfDetail } from './detail.js';

const shellVertex = /* glsl */ `
in vec2 uv1;
out vec2 vUv;
out vec2 vLm;
out vec3 vW;
out vec3 vN;
void main() {
  vUv = uv;
  vLm = uv1;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// Light that moves, which a bake cannot hold: the muzzle flash, and the torch with the glow of whatever it lands on.
// Every material takes these same numbers (world.flash) and works the light out for itself.
const world_cut = []; // (what was cut out of the place as loaded, for checking: see GONE)
export const cut = world_cut;
export const MOVING = /* glsl */ `
uniform vec3 uFlashPos;
uniform vec3 uFlashCol;
uniform vec3 uFlashDir;
uniform vec3 uTorchPos;
uniform vec3 uTorchDir;
uniform vec3 uTorchCol;
uniform vec2 uTorchNF;
uniform mat4 uTorchMat;
uniform highp sampler2D tTorch;
// (what the torch's beam lands on gives light back: a few soft lights, where the parts of the beam land. See torch.js)
#define FILLS 8
uniform vec3 uFillPos[FILLS];
uniform vec3 uFillCol[FILLS];
uniform vec3 uTorchTrim; // how much it spills wide, how strong the ring round its hot spot is, and how far it carries (metres)
float gTorch = 0.0;
vec3 gTorchL = vec3(0.0, 1.0, 0.0);
// With others in the building, their torches: up to MATES of them (matelight.js sets it; alone it is not set, and
// none of this is built in). The same beam as yours with a plainer edge to its shadow.
#ifndef MATES
#define MATES 0
#endif
#if MATES > 0
uniform vec3 uMatePos[MATES];
uniform vec3 uMateDir[MATES];
uniform vec3 uMateCol[MATES];
uniform mat4 uMateMat[MATES];
uniform highp sampler2D tMate0;
uniform highp sampler2D tMate1;
uniform highp sampler2D tMate2;
#endif
// The muzzle flash: for a frame a point of light. It is thrown forward and to the sides of the barrel; behind it the
// gun, the hands and the wearer stand in its way, so what is behind the muzzle gets little.
float flashLobe(vec3 d, float r2) { return 0.12 + 0.88 * smoothstep(-0.45, 0.35, dot(-d * inversesqrt(r2 + 1e-6), uFlashDir)); }
float torchLin(float d) { return uTorchNF.x * uTorchNF.y / (uTorchNF.y - d * (uTorchNF.y - uTorchNF.x)); }
// How much of the torch reaches W, and from where: the beam's shape, whether the torch can see W at all (the place
// drawn from the torch, depth only, in tTorch), and distance.
float torchAt(vec3 W, out vec3 L) {
  vec3 d = uTorchPos - W;
  float r2 = dot(d, d);
  L = d * inversesqrt(r2 + 1e-8);
  float c = dot(-L, uTorchDir);
  if (c < 0.5 || uTorchCol.r <= 0.0) return 0.0;
  float a = acos(min(c, 1.0));
  vec4 p = uTorchMat * vec4(W, 1.0);
  vec2 q = p.xy / max(p.w, 1e-4);
  float az = atan(q.y, q.x);
  // a hot spot, a corona with the reflector's rings in it, and a wide faint spill; none of it quite even or quite round
  float hot = 1.0 - smoothstep(0.07, 0.19, a * (1.0 + 0.06 * sin(az * 2.0 + 0.7)));
  float corona = (1.0 - smoothstep(0.2, 0.43, a)) * (1.0 + 0.1 * sin(a * 88.0) + 0.06 * sin(az * 3.0 + 1.3));
  float spill = 1.0 - smoothstep(0.3, 1.04, a);
  float beam = uTorchTrim.x * spill * spill + uTorchTrim.y * corona + hot * (0.86 + 0.1 * sin(az * 5.0 + a * 30.0));
  float lit = 1.0;
  if (p.w > 0.0 && abs(q.x) < 1.0 && abs(q.y) < 1.0) {
    vec2 s = q * 0.5 + 0.5;
    float bias = 0.012 + 0.012 * p.w;
    float sum = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) sum += step(p.w - bias, torchLin(textureLod(tTorch, s + vec2(float(i), float(j)) * (1.4 / float(textureSize(tTorch, 0).x)), 0.0).r));
    lit = sum / 9.0;
  }
  return beam * lit / (r2 + 0.02) * exp(-sqrt(r2) / uTorchTrim.z);
}
#if MATES > 0
float mateDepth(int i, vec2 s) {
  if (i == 2) return textureLod(tMate2, s, 0.0).r;
  if (i == 1) return textureLod(tMate1, s, 0.0).r;
  return textureLod(tMate0, s, 0.0).r;
}
float mateAt(int i, vec3 W, out vec3 L) {
  vec3 d = uMatePos[i] - W;
  float r2 = dot(d, d);
  L = d * inversesqrt(r2 + 1e-8);
  float c = dot(-L, uMateDir[i]);
  if (c < 0.5 || uMateCol[i].r <= 0.0) return 0.0;
  float a = acos(min(c, 1.0));
  float hot = 1.0 - smoothstep(0.07, 0.19, a);
  float corona = (1.0 - smoothstep(0.2, 0.43, a)) * (1.0 + 0.1 * sin(a * 88.0));
  float spill = 1.0 - smoothstep(0.3, 1.04, a);
  float beam = uTorchTrim.x * spill * spill + uTorchTrim.y * corona + hot * 0.9;
  vec4 p = uMateMat[i] * vec4(W, 1.0);
  vec2 q = p.xy / max(p.w, 1e-4);
  float lit = 1.0;
  if (p.w > 0.0 && abs(q.x) < 1.0 && abs(q.y) < 1.0) {
    vec2 s = q * 0.5 + 0.5;
    float bias = 0.02 + 0.016 * p.w;
    float sum = 0.0;
    for (int j = 0; j < 2; j++) for (int k = 0; k < 2; k++) sum += step(p.w - bias, torchLin(mateDepth(i, s + (vec2(float(k), float(j)) - 0.5) * (1.6 / 1024.0))));
    lit = sum / 4.0;
  }
  return beam * lit / (r2 + 0.02) * exp(-sqrt(r2) / uTorchTrim.z);
}
vec3 matesLight(vec3 W, vec3 N, float wrap) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < MATES; i++) {
    vec3 L;
    float t = mateAt(i, W, L);
    if (t > 0.0) sum += uMateCol[i] * t * mix(1.0, max(dot(N, L), 0.0), wrap);
  }
  return sum;
}
#endif
vec3 fillAt(vec3 W, vec3 N, float wrap) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < FILLS; i++) {
    if (uFillCol[i].r <= 0.0) continue; // (most of them are dark most of the time)
    vec3 f = uFillPos[i] - W;
    float f2 = dot(f, f);
    sum += uFillCol[i] * mix(1.0, max(dot(N, f * inversesqrt(f2 + 1e-6)), 0.0), wrap) / (f2 + 0.35);
  }
  return sum;
}
vec3 movingLight(vec3 W, vec3 N) {
  vec3 d = uFlashPos - W;
  float r2 = dot(d, d);
  vec3 sum = uFlashCol * max(dot(N, d * inversesqrt(r2 + 1e-6)), 0.0) * flashLobe(d, r2) / (r2 + 0.03);
  gTorch = torchAt(W + N * 0.015, gTorchL);
  sum += uTorchCol * gTorch * max(dot(N, gTorchL), 0.0);
#if MATES > 0
  sum += matesLight(W + N * 0.015, N, 1.0);
#endif
  return sum + fillAt(W, N, 0.65);
}
// (for paint and stains, which have no facing of their own to go by)
vec3 movingGlow(vec3 W) {
  vec3 d = uFlashPos - W;
  float r2 = dot(d, d);
  vec3 L;
#if MATES > 0
  return 0.6 * (uFlashCol * flashLobe(d, r2) / (r2 + 0.03) + uTorchCol * torchAt(W, L) + matesLight(W, vec3(0.0), 0.0)) + fillAt(W, vec3(0.0), 0.0) * 0.7;
#endif
  return 0.6 * (uFlashCol * flashLobe(d, r2) / (r2 + 0.03) + uTorchCol * torchAt(W, L)) + fillAt(W, vec3(0.0), 0.0) * 0.7;
}
`;

// shared by both kinds of surface: a normal from the map without stored tangents, and what the surface is made of
const SURFACE = /* glsl */ `
${MOVING}
vec3 flashLight(vec3 W, vec3 N) { return movingLight(W, N); }
uniform sampler2D tBase;
uniform sampler2D tNormal;
uniform sampler2D tArm;
uniform vec3 uTint;
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.13 + 7.1) + 0.15 * vnoise(p * 4.37 + 3.3); }
vec3 bumpedWith(sampler2D t, vec3 N, vec3 W, vec2 uv, float strength) {
  vec3 q0 = dFdx(W), q1 = dFdy(W);
  vec2 st0 = dFdx(uv), st1 = dFdy(uv);
  vec3 T = q0 * st1.t - q1 * st0.t, B = -q0 * st1.s + q1 * st0.s;
  float inv = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
  vec3 m = texture(t, uv).xyz * 2.0 - 1.0;
  m.xy *= strength;
  return normalize(T * inv * m.x + B * inv * m.y + N * m.z);
}
vec3 bumped(vec3 N, vec3 W, vec2 uv, float strength) { return bumpedWith(tNormal, N, W, uv, strength); }
`;

const shellFragment = /* glsl */ `
precision highp float;
${SURFACE}
uniform sampler2D tSun;
uniform sampler2D tBounce;
uniform sampler2D tPaint;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uPaintTint;
uniform float uDado;
uniform float uGrime;
uniform float uLodge;
uniform float uColour;
uniform sampler2D tAlt;
uniform float uTile;
uniform float uFloor;
uniform vec3 uSky;
uniform vec4 uWinP[WINS];
uniform vec4 uWinR[WINS];
uniform vec2 uWinB[WINS];
uniform sampler2D tDirt;
uniform sampler2D tDirtN;
uniform sampler2D tBase2;
uniform float uSecond;
// How much of a window a ray from P along R meets (0 to 1), its edge softer the further off and the rougher the floor.
float windowGlint(vec3 P, vec3 R, float blur) {
  float g = 0.0;
  for (int i = 0; i < WINS; i++) {
    bool zp = uWinP[i].x < 0.5;
    float from = zp ? P.z : P.x, dir = zp ? R.z : R.x;
    float side = zp ? P.x : P.z;
    // (only from the floor of the room the window is in: a wall between is a wall)
    if (abs(dir) < 1e-4 || abs(from - uWinP[i].y) > uWinP[i].z || side < uWinB[i].x || side > uWinB[i].y) continue;
    float t = (uWinP[i].y - from) / dir;
    if (t <= 0.0 || t > 14.0) continue;
    vec3 h = P + R * t;
    float a = zp ? h.x : h.z, s = blur * t + 0.01;
    float inside = smoothstep(uWinR[i].x - s, uWinR[i].x + s, a) * (1.0 - smoothstep(uWinR[i].y - s, uWinR[i].y + s, a)) * smoothstep(uWinR[i].z - s, uWinR[i].z + s, h.y) * (1.0 - smoothstep(uWinR[i].w - s, uWinR[i].w + s, h.y));
    g = max(g, inside * (1.0 - smoothstep(9.0, 14.0, t)));
  }
  return g;
}
in vec2 vUv;
in vec2 vLm;
in vec3 vW;
in vec3 vN;
layout(location = 0) out vec4 outC;
void main() {
  vec3 N = normalize(vN);
  // The same square of plaster every 2.4 m is what gives a wall away as a texture: two takes of it at different
  // sizes are mixed by a slow noise, the whole is lighter here and darker there, and on the corridor's walls the
  // plaster has come off in places down to the brick.
  vec2 m = vUv * uTile;
  vec3 a0 = texture(tBase, vUv).rgb;
  // (the second take is the same scan at another size, or on the corridor's walls another scan: smoother, mouldy plaster)
  vec3 a1 = texture(tBase2, vUv * uSecond + vec2(0.37, 0.19)).rgb;
  vec3 albedo = mix(a0, a1, smoothstep(0.42, 0.58, fbm(m * 0.5 + 3.0))) * uTint;
  albedo *= 0.76 + 0.48 * fbm(m * 0.22 + 11.0);
  // close to, a wall is not smooth: the same plaster again, four times as fine, as grain (far off it averages away by itself)
  albedo *= mix(1.0, clamp(dot(texture(tBase, vUv * 4.3 + 0.21).rgb, vec3(0.333)) / max(dot(textureLod(tBase, vUv, 9.0).rgb, vec3(0.333)), 0.02), 0.45, 1.7), 0.5);
  float bare = 0.0;
  if (uDado > 0.5) {
    bare = smoothstep(0.60, 0.65, fbm(m * 0.3 + 40.0) + (a0.g - 0.3) * 0.2);
    albedo = mix(albedo, texture(tAlt, m).rgb * 0.95, bare);
  }
  vec3 arm = texture(tArm, vUv).rgb;
  float wet = 0.0;
  bool floor_ = uFloor > 0.5 && N.y > 0.7;
  if (floor_) {
    // a floor nobody has swept: pale dust lying in drifts, and dark standing water where the roof lets it in
    float w0 = fbm(vW.xz * 0.55 + 20.0);
    wet = smoothstep(0.69, 0.76, w0);
    float dust = (1.0 - smoothstep(0.30, 0.52, w0)) * 0.7;
    albedo = mix(albedo, vec3(dot(albedo, vec3(0.333))) * 1.3 + 0.035, dust);
    // trodden-in dirt in patches, and specks of plaster and brick too small to be worth a shape
    albedo = mix(albedo, texture(tDirt, vW.xz * 0.5).rgb * 1.0, 0.5 * smoothstep(0.42, 0.7, fbm(vW.xz * 1.9 + 5.0)));
    float closeBy = 1.0 - smoothstep(0.25, 0.7, length(fwidth(vW.xz)) * 130.0);
    float speck = vnoise(vW.xz * 130.0) * (0.55 + 0.9 * vnoise(vW.xz * 3.1 + 9.0));
    albedo *= mix(1.0, mix(0.5, 1.7, step(0.5, hash21(floor(vW.xz * 130.0)))), closeBy * smoothstep(0.72, 0.8, speck));
    albedo *= mix(1.0, 0.5, wet);
  }
  if (uDado > 0.5) {
    // the lower wall was painted once: a band of old gloss paint to shoulder height on each storey, flaked off in
    // patches (the patches are the paint texture's own bare places, found by their lack of colour)
    float level = vW.y > 3.1 ? vW.y - 3.2 : vW.y;
    float edge = 1.43 + (texture(tBase, vUv * 0.37).g - 0.5) * 0.05;
    float band = 1.0 - smoothstep(edge - 0.006, edge + 0.006, level);
    vec3 p = mix(texture(tPaint, m).rgb, texture(tPaint, m * 0.71 + vec2(0.23, 0.57)).rgb, smoothstep(0.4, 0.6, fbm(m * 0.8 + 17.0)));
    float sat = max(p.r, max(p.g, p.b)) - min(p.r, min(p.g, p.b));
    float painted = smoothstep(0.06, 0.15, sat);
    // (and it has come away in sheets where the plaster under it failed)
    painted *= smoothstep(0.07, 0.15, a0.g + (p.g - 0.3) * 0.2) * (1.0 - bare);
    albedo = mix(albedo, uPaintTint * (0.35 + 1.5 * dot(p, vec3(0.333))), band * painted);
    // a line of dirt where the paint stops, and damp rising from the floor
    albedo *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.03, abs(level - edge)));
    albedo *= mix(0.55, 1.0, smoothstep(0.0, 0.45, level + (arm.r - 0.5) * 0.3));
  }
  albedo *= mix(1.0, 0.55 + 0.45 * arm.r, uGrime);
  // What forty years leave where nothing wipes it off. Every corner, the foot of every wall and the lee of every step
  // is dark with it (the bake says how shut in each place is), on a floor it lies there as grit, and down the walls
  // it has run in streaks.
  float shut = 1.0 - texture(tBounce, vLm).a;
  float lodged = smoothstep(0.2, 0.5, shut + (fbm(m * 2.3 + 60.0) - 0.5) * 0.3) * uLodge;
  float carpet = 0.0;
  if (floor_) {
    // rubble lies deep along the walls and thins toward the middle, where feet have kept a path (two takes of the
    // same photograph of it, so it does not repeat down a corridor)
    carpet = smoothstep(0.03, 0.26, shut + (fbm(vW.xz * 1.1 + 31.0) - 0.5) * 0.26) * uLodge;
    vec3 rubble = mix(texture(tDirt, vW.xz * 0.5).rgb, texture(tDirt, vW.zx * 0.37 + vec2(0.41, 0.17)).rgb, smoothstep(0.4, 0.6, fbm(vW.xz * 0.7 + 90.0)));
    albedo = mix(albedo, rubble * mix(1.5, 0.8, lodged), max(carpet * 0.95, lodged * 0.9));
    wet *= 1.0 - max(carpet, lodged);
  }
  else albedo *= mix(vec3(1.0), vec3(0.34, 0.31, 0.27), lodged * 0.85);
  if (abs(N.y) < 0.3) {
    float along = vW.x + vW.z;
    albedo *= 1.0 - 0.42 * uLodge * smoothstep(0.5, 0.78, 0.6 * fbm(vec2(along * 1.6, vW.y * 0.22) + 70.0) + 0.4 * vnoise(vec2(along * 7.0, vW.y * 0.6)));
  }
  // (a place like this is nearly all grey: what colour its brick, rust and paint had has mostly gone)
  albedo = mix(vec3(dot(albedo, vec3(0.333))), albedo, uColour);
  vec3 n = normalize(mix(bumped(N, vW, vUv, 1.0), N, wet * 0.92));
  if (floor_) n = normalize(mix(n, bumpedWith(tDirtN, N, vW, vW.xz * 0.5, 1.4), carpet));
  // the baked sun already has the wall's own angle to the sun in it: the bump only tilts that
  float flat_ = max(dot(N, uSunDir), 0.06);
  float sun = texture(tSun, vLm).r * clamp(max(dot(n, uSunDir), 0.0) / flat_, 0.0, 2.2);
  vec3 bounce = texture(tBounce, vLm).rgb * (0.72 + 0.28 * dot(n, N)) * mix(1.0, arm.r, 0.6);
  vec3 col = albedo * (uSunCol * sun + bounce + flashLight(vW, n));
  // old gloss paint and worn tiles give back a little of the sun
  vec3 V = normalize(cameraPosition - vW);
  float gloss = 1.0 - arm.g;
  float spec = pow(max(dot(reflect(-uSunDir, n), V), 0.0), 24.0) * gloss * gloss * 0.6;
  col += uSunCol * texture(tSun, vLm).r * spec * (1.0 - 0.85 * carpet);
  // the torch in whatever shines: a smear on old paint and worn tiles, a hard glint in standing water
  col += uTorchCol * gTorch * pow(max(dot(n, normalize(gTorchL + V)), 0.0), mix(20.0, 260.0, wet)) * mix(gloss * gloss * 0.3, 1.6, wet) * (1.0 - carpet);
  if (floor_) {
    // and the windows lie on the floor as light: sharp in the water, a smear on dry tiles
    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
    col += uSky * 1.5 * windowGlint(vW, reflect(-V, n), mix(0.11, 0.012, wet)) * fres * mix(0.09, 1.0, wet) * (1.0 - carpet);       // (rubble is no mirror)
  }
  outC = vec4(col, 1.0);
}
`;

const propVertex = /* glsl */ `
in vec3 color;
out vec2 vUv;
out vec3 vW;
out vec3 vN;
out vec3 vLight;
out vec3 vK;
out vec3 vNk;
uniform float uVertScale;
// a piece that moves (a target's plate): its wear is laid out where it stood, and its light can be replaced
uniform float uLocal;
uniform vec3 uPivot;
uniform vec4 uOver;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vK = uLocal > 0.5 ? position + uPivot : w.xyz;
  vNk = uLocal > 0.5 ? normal : vN;
  // (stored as a square root, so the dark end keeps its steps)
  vLight = color * color * uVertScale;
  if (uOver.a > 0.0) vLight = mix(vLight, uOver.rgb, uOver.a);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const propFragment = /* glsl */ `
precision highp float;
${SURFACE}
in vec2 vUv;
in vec3 vW;
in vec3 vN;
in vec3 vLight;
in vec3 vK;
in vec3 vNk;
uniform float uColour;
uniform float uDust;
uniform float uPatch;
uniform float uRust;
// a round plate's painted rings: where its middle was when it stood (xyz), its radius (w), and the way it faces
uniform vec4 uBull;
uniform vec3 uBullN;
layout(location = 0) out vec4 outC;
void main() {
  vec3 N = normalize(vN);
  vec3 arm = texture(tArm, vUv).rgb;
  vec3 n = bumped(N, vW, vUv, 1.0);
  vec3 albedo = texture(tBase, vUv).rgb * uTint;
  if (uBull.w > 0.0 && dot(normalize(vNk), uBullN) > 0.6) {
    vec3 dK = vK - uBull.xyz;
    float r = length(dK - uBullN * dot(dK, uBullN)) / uBull.w;
    // brushed on by hand long ago: two black rings and a red middle, the paint gone in flakes and thin in places
    vec2 on = vec2(dot(dK, normalize(cross(vec3(0.0, 1.0, 0.0), uBullN))), dK.y); // (across the plate and up it)
    float held = smoothstep(0.3, 0.55, fbm(on * 55.0 + uBull.xz * 3.0)) * (0.75 + 0.25 * vnoise(on * 260.0));
    float wob = 0.014 * (fbm(on * 16.0 + uBull.xz) - 0.5);
    float rings = smoothstep(0.018, 0.0, abs(r + wob - 0.8) - 0.075) + smoothstep(0.018, 0.0, abs(r + wob - 0.47) - 0.065);
    float middle = smoothstep(0.215, 0.19, r + wob);
    albedo = mix(albedo, albedo * 0.1, rings * held * step(r, 1.0));
    albedo = mix(albedo, vec3(0.3, 0.045, 0.035), middle * held);
  }
  // nothing here is one colour along its length: it is lighter and darker in patches, and dust lies on whatever faces up
  albedo *= 1.0 + (uPatch > 0.0 ? uPatch : 0.6) * (fbm(vK.xz * 6.0 + vK.y * 4.0) - 0.5);
  // (what has stood in the damp: brown stains in patches, and grime gathering toward its foot)
  if (uRust > 0.0) {
    float stain = smoothstep(0.52, 0.78, fbm(vK.xy * 7.0 + vK.z * 5.0 + 3.7));
    albedo = mix(albedo, albedo * vec3(0.5, 0.36, 0.24), stain * uRust);
    albedo *= 1.0 - 0.3 * uRust * smoothstep(0.55, 0.3, fbm(vK.zy * 2.6 + vK.x * 2.1 + 9.1));
  }
  albedo = mix(albedo, vec3(0.34, 0.32, 0.29), uDust * smoothstep(0.15, 0.85, normalize(vNk).y) * (0.55 + 0.45 * vnoise(vK.xz * 23.0)));
  albedo = mix(vec3(dot(albedo, vec3(0.333))), albedo, uColour);
  outC = vec4(albedo * (vLight * (0.7 + 0.3 * dot(n, N)) * mix(1.0, arm.r, 0.5) + flashLight(vW, n)), 1.0);
}
`;

const decalVertex = /* glsl */ `
in vec3 color;
in vec2 uv1;
out vec2 vUv;
out vec2 vExtra;
out vec3 vLight;
out vec3 vW;
uniform float uVertScale;
void main() {
  vUv = uv;
  vExtra = uv1;
  vLight = color * color * uVertScale;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
// spray paint: the atlas holds the shapes in its alpha, the colour comes from a short list of cans
const graffitiFragment = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
in vec2 vUv;
in vec2 vExtra;
in vec3 vLight;
in vec3 vW;
${MOVING}
vec3 flashAt() { return movingGlow(vW); }
layout(location = 0) out vec4 outC;
void main() {
  float a = texture(tMap, vUv).a;
  int i = int(vExtra.x * 8.0);
  vec3 c = i == 0 ? vec3(0.012) : i == 1 ? vec3(0.62, 0.6, 0.56) : i == 2 ? vec3(0.42, 0.045, 0.03) : i == 3 ? vec3(0.03, 0.11, 0.3) : i == 4 ? vec3(0.02, 0.2, 0.17) : vec3(0.5, 0.2, 0.02);
  // a tag is a line; a piece is the line with its shape filled in another colour first
  float piece = step(1.0, vExtra.y), strength = min(1.0, fract(vExtra.y) * 1.35);
  vec2 cell = fract(vUv * 4.0);
  float inCell = smoothstep(0.0, 0.1, min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y)));
  float body = smoothstep(0.10, 0.22, textureLod(tMap, vUv, 4.5).a) * inCell * piece;
  float line = smoothstep(0.02, 0.28, a);
  vec3 fill = i == 0 ? vec3(0.5, 0.52, 0.56) : i == 1 ? vec3(0.03) : i == 2 ? vec3(0.7, 0.55, 0.08) : i == 3 ? vec3(0.6, 0.6, 0.62) : vec3(0.75, 0.72, 0.6);
  vec3 paint = mix(fill, c, line);
  paint = mix(vec3(dot(paint, vec3(0.333))), paint, 0.5);
  outC = vec4(paint * (vLight + flashAt()), max(line, body * 0.93) * strength);
}
`;
// painted lettering, from photographs of real walls: the paint is kept and the wall it was on is let go (paint is
// what has colour, or is black; a concrete panel is neither)
const piecesFragment = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
in vec2 vUv;
in vec2 vExtra;
in vec3 vLight;
in vec3 vW;
${MOVING}
vec3 flashAt() { return movingGlow(vW); }
layout(location = 0) out vec4 outC;
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec3 p = texture(tMap, vUv).rgb;
  float mx = max(p.r, max(p.g, p.b)), mn = min(p.r, min(p.g, p.b));
  float sat = (mx - mn) / max(mx, 1e-3);
  float key = max(smoothstep(0.30, 0.52, sat), 1.0 - smoothstep(0.012, 0.035, mx));
  // no piece ends on the straight edge of its photograph
  float edge = smoothstep(0.0, 0.07, vExtra.x) * (1.0 - smoothstep(0.93, 1.0, vExtra.x)) * smoothstep(0.0, 0.12, vExtra.y) * (1.0 - smoothstep(0.88, 1.0, vExtra.y));
  // and old paint has come away with the plaster in places
  float worn = smoothstep(0.22, 0.42, 0.6 * vnoise(vUv * 90.0) + 0.4 * vnoise(vUv * 260.0));
  // (a photograph in full sun, on a wall in a dim building: the paint is duller here)
  vec3 c = mix(vec3(dot(p, vec3(0.333))), p, 0.4) * 0.5;
  outC = vec4(c * (vLight + flashAt()), key * edge * worn * 0.94);
}
`;
// scanned stains and damage: the picture's own colour and its own opacity
const scanDecalFragment = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
uniform float uColour;
uniform float uDark;
uniform float uStrength;
in vec2 vUv;
in vec3 vLight;
in vec3 vW;
${MOVING}
vec3 flashAt() { return movingGlow(vW); }
layout(location = 0) out vec4 outC;
void main() {
  vec4 m = texture(tMap, vUv);
  vec3 c = mix(vec3(dot(m.rgb, vec3(0.333))), m.rgb, uColour) * uDark;
  outC = vec4(c * (vLight + flashAt()), m.a * uStrength);
}
`;
// water that ran down the wall for years
const leakFragment = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
in vec2 vUv;
in vec2 vExtra;
in vec3 vLight;
in vec3 vW;
${MOVING}
vec3 flashAt() { return movingGlow(vW); }
layout(location = 0) out vec4 outC;
void main() {
  vec4 m = texture(tMap, vUv);
  // (fading out at the sides and the foot, so no stain ends on a straight line)
  float fade = smoothstep(0.0, 0.12, fract(vExtra.x)) ;
  float side = smoothstep(0.0, 0.1, vUv.y);
  outC = vec4(vec3(0.045, 0.04, 0.03) * (vLight + flashAt()), m.a * vExtra.y * 0.85 * side);
}
`;

export async function loadWorld(renderer, onProgress = () => {}) {
  // one flash for everything: every material holds these same two values
  const flash = {
    uFlashPos: { value: new THREE.Vector3() },
    uFlashCol: { value: new THREE.Vector3() },
    uFlashDir: { value: new THREE.Vector3(0, 0, -1) },
    uTorchPos: { value: new THREE.Vector3() },
    uTorchDir: { value: new THREE.Vector3(0, 0, -1) },
    uTorchCol: { value: new THREE.Vector3() },
    uTorchNF: { value: new THREE.Vector2(0.06, 60) },
    uTorchTrim: { value: new THREE.Vector3(0.018, 0.19, 1000) },
    uTorchMat: { value: new THREE.Matrix4() },
    tTorch: { value: null },
    uFillPos: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
    uFillCol: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
  };
  // ?night: the same place baked by moonlight
  const base = new URLSearchParams(location.search).has('night') ? './scene-night/' : './scene/';
  const meta = await (await fetch(`${base}meta.json`)).json();
  // Night: how much of the baked moonlight is let in (?moon=). The bake has more than a dark night should, so that it
  // can be turned up or down here without baking again: everything baked (the moon's patches, what bounces, the
  // dressing's light, the sky's glint in the wet floor) is scaled by this as it loads.
  const moon = meta.night ? Number(new URLSearchParams(location.search).get('moon') ?? 0.22) : 1;
  const skyBaked = [...meta.sky];
  meta.sunScale *= moon;
  meta.vertScale *= moon;
  meta.sky = meta.sky.map((c) => c * moon);
  const loader = new THREE.TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // (the place's photographs whole, or at half size where the machine has little picture memory: detail.js. The
  // model files are packed, tools/pack.mjs, and unpacked as they load.)
  const small = halfDetail(renderer);
  const TEX = small ? './tex-half/' : './tex/';
  const models = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const unsqueezed = (r) => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const cache = new Map();
  const tex = (folder, map, srgb) => {
    const key = `${folder}/${map}`;
    if (!cache.has(key)) {
      cache.set(
        key,
        loader.loadAsync(`${TEX}${folder}/${map}.jpg`).then((t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = aniso;
          t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          return t;
        }),
      );
    }
    return cache.get(key);
  };

  const [gltf, scans, sunMap, bounceData, course] = await Promise.all([
    models().loadAsync(`${base}scene.glb`),
    models().loadAsync(`${base}${small ? 'scans-half' : 'scans'}.glb`),
    loader.loadAsync(`${base}sun.png`),
    // (squeezed by tools/pack.mjs; as it was baked, where that has not been run)
    fetch(`${base}bounce.f16z`).then((r) => (r.ok && !/html/.test(r.headers.get('content-type') ?? '') ? unsqueezed(r) : fetch(`${base}bounce.f16`).then((p) => p.arrayBuffer()))),
    // (the course of targets is a mode: ?course)
    meta.targets?.length && new URLSearchParams(location.search).has('course') ? models().loadAsync(`${base}targets.glb`) : null,
  ]);
  onProgress(0.5);
  sunMap.flipY = false;
  sunMap.format = THREE.RedFormat; // (one number a point is all that is read of it: a quarter of the memory)
  sunMap.colorSpace = THREE.NoColorSpace;
  sunMap.generateMipmaps = true;
  sunMap.minFilter = THREE.LinearMipmapLinearFilter;
  sunMap.anisotropy = aniso;
  sunMap.needsUpdate = true;
  if (moon !== 1) {
    const h = new Uint16Array(bounceData);
    for (let i = 0; i < h.length; i += 4) for (let k = 0; k < 3; k++) h[i + k] = THREE.DataUtils.toHalfFloat(THREE.DataUtils.fromHalfFloat(h[i + k]) * moon);
  }
  const bounce = new THREE.DataTexture(new Uint16Array(bounceData), meta.bounceSize, meta.bounceSize, THREE.RGBAFormat, THREE.HalfFloatType);
  bounce.minFilter = bounce.magFilter = THREE.LinearFilter;
  bounce.needsUpdate = true;

  const sunDir = new THREE.Vector3(...meta.sunDir).normalize();
  const sunCol = new THREE.Vector3(...meta.sunColour).multiplyScalar(meta.sunScale);
  const paint = { base: await tex('megascans/flakedGreen', 'baseColor', true) };
  const altBase = await tex('megascans/brickPlaster', 'baseColor', true);
  const dirtBase = await tex('megascans/rubble', 'baseColor', true);
  const dirtNormal = await tex('megascans/rubble', 'normal', false);
  const moldBase = await tex('megascans/moldy', 'baseColor', true);
  const query = new URLSearchParams(location.search);
  const lodge = query.has('clean') ? 0 : 1; // ?clean: the place as it was before the dirt
  const colour = query.has('colour') ? Number(query.get('colour')) : 0.5; // how much of their colour surfaces keep
  const materials = {};
  for (const [name, m] of Object.entries(meta.materials)) {
    const [tBase, tNormal, tArm] = await Promise.all([tex(m.folder, 'baseColor', true), tex(m.folder, 'normal', false), tex(m.folder, 'arm', false)]);
    const shared = { tBase: { value: tBase }, tNormal: { value: tNormal }, tArm: { value: tArm }, uTint: { value: new THREE.Vector3(...m.tint) } };
    materials[name] = {
      shell: new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: shellVertex,
        fragmentShader: shellFragment.replaceAll('WINS', String(meta.windows.length)), // (as many windows as the place has)
        uniforms: {
          ...shared,
          ...flash,
          tSun: { value: sunMap },
          tBounce: { value: bounce },
          tPaint: { value: paint.base },
          uSunDir: { value: sunDir },
          uSunCol: { value: sunCol },
          uPaintTint: { value: new THREE.Vector3(0.15, 0.19, 0.168) },
          uDado: { value: name === 'wall' ? 1 : 0 },
          tAlt: { value: altBase },
          tDirt: { value: dirtBase },
          tDirtN: { value: dirtNormal },
          tBase2: { value: name === 'wall' ? moldBase : tBase },
          uSecond: { value: name === 'wall' ? m.tile : 0.61 },
          uLodge: { value: lodge },
          uColour: { value: colour },
          uTile: { value: m.tile },
          uFloor: { value: ['tiles', 'slab', 'stair', 'labtile', 'yard'].includes(name) ? 1 : 0 },
          uSky: { value: new THREE.Vector3(...meta.sky) },
          uWinP: { value: meta.windows.map((w) => new THREE.Vector4(w[0], w[1], w[2], 0)) },
          uWinR: { value: meta.windows.map((w) => new THREE.Vector4(w[3], w[4], w[5], w[6])) },
          uWinB: { value: meta.windows.map((w) => new THREE.Vector2(w[7], w[8])) },
          uGrime: { value: name === 'ceiling' ? 0.3 : 0.75 },
        },
      }),
      prop: new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: propVertex,
        fragmentShader: propFragment,
        uniforms: { ...shared, ...flash, uVertScale: { value: meta.vertScale }, uColour: { value: Math.min(1, colour * 1.1) }, uDust: { value: ['cable', 'pvc', 'flex', 'bakelite'].includes(name) ? 0.75 : 0.35 }, uPatch: { value: 0 }, uRust: { value: 0 }, uBull: { value: new THREE.Vector4(0, 0, 0, 0) }, uBullN: { value: new THREE.Vector3(0, 0, 1) }, uLocal: { value: 0 }, uPivot: { value: new THREE.Vector3() }, uOver: { value: new THREE.Vector4(0, 0, 0, 0) } },
      }),
    };
  }
  onProgress(0.9);

  const decalMap = async (file) => {
    const t = await loader.loadAsync(`${TEX}${file}`);
    t.flipY = false;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    t.needsUpdate = true;
    return t;
  };
  const decal = async (file, fragmentShader) =>
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: decalVertex,
      fragmentShader,
      uniforms: { tMap: { value: await decalMap(file) }, uVertScale: { value: meta.vertScale }, ...flash },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  const decals = {
    decal_graffiti: await decal('graffitiset001.png', graffitiFragment),
    decal_leak001: await decal('leaking001.png', leakFragment),
    decal_leak003: await decal('leaking003.png', leakFragment),
    decal_pieces: await decal('pieces.jpg', piecesFragment),
  };
  decals.decal_pieces.uniforms.tMap.value.colorSpace = THREE.SRGBColorSpace;
  for (const [name, dark, strength] of [['leak02', 0.8, 0.9], ['leak18', 0.8, 0.9], ['leakage', 0.8, 0.85], ['crack01', 0.55, 1.0], ['plasterPatch', 0.4, 0.9]]) {
    const mat = await decal(`megascans/decals/${name}.png`, scanDecalFragment);
    mat.uniforms.tMap.value.colorSpace = THREE.SRGBColorSpace;
    Object.assign(mat.uniforms, { uColour: { value: Math.min(1, colour * 1.2) }, uDark: { value: dark }, uStrength: { value: strength } });
    decals[`decal_ms_${name}`] = mat;
  }
  const scene = new THREE.Scene();
  // through the windows: the sky, far brighter than anything indoors
  // (at night: a sky a little lighter than the dark indoors, and nothing of the yard, which no torch reaches)
  // (through the windows at night: a sky only just lighter than black)
  const skyGrey = (skyBaked[0] + skyBaked[1] + skyBaked[2]) / 3;
  const sky = meta.night ? skyBaked.map((c) => (c * 0.5 + skyGrey * 0.5) * 0.02) : skyBaked;
  scene.background = new THREE.Color().setRGB(sky[0], sky[1], sky[2], THREE.LinearSRGBColorSpace);
  const solid = [];
  const ground = []; // (the building itself, without the unseen fences: what there is to stand on)
  gltf.scene.updateMatrixWorld(true);
  // Two pallets lay flat on the floor (one in the corridor, one in the hall). Too low to be gone round, they were
  // crawled through. the designer, 2026-11-20: "I say we just remove this crate". They are cut out of the woodwork here, as
  // loaded; tools/build_scene.py no longer makes them, so the next bake has neither them nor their shade on the floor.
  // (x from, x to, z from, z to; nothing else of the woodwork lies as low as 0.25 m within these)
  const GONE = []; // (was [[5.0, 6.6, -0.4, 0.95], [16.1, 17.8, 1.7, 3.0]]: the place has been built again since, without them)
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !/^wood/.test(o.name)) return;
    const at = o.geometry.attributes.position;
    const v = new THREE.Vector3();
    const gone = (i) => {
      v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
      return v.y < 0.25 && GONE.some(([a, b, c, e]) => v.x > a && v.x < b && v.z > c && v.z < e);
    };
    const index = o.geometry.index;
    const keep = [];
    for (let t = 0; t < (index ? index.count : at.count); t += 3) {
      const [a, b, c] = index ? [index.getX(t), index.getX(t + 1), index.getX(t + 2)] : [t, t + 1, t + 2];
      if (!(gone(a) && gone(b) && gone(c))) keep.push(a, b, c);
    }
    world_cut.push(`${o.name}: ${((index ? index.count : at.count) - keep.length) / 3} triangles of the pallets taken out`);
    o.geometry.setIndex(keep);
  });
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const part = o.parent?.isMesh || o.parent?.type === 'Group' ? (o.parent.name || o.name) : o.name;
    const isShell = /^shell/.test(o.name) || /^shell/.test(part);
    if (!course && (/^(collide_targets|tgt_)/.test(o.name) || /^(collide_targets|tgt_)/.test(part))) {
      o.visible = false; // (what belongs to the course: its fences, the plates its gong hangs from)
      return;
    }
    const isBlock = /^collide/.test(o.name) || /^collide/.test(part);
    if (isBlock) {
      o.visible = false;
      solid.push(o);
      return;
    }
    if (decals[o.material.name]) {
      o.material = decals[o.material.name];
      o.renderOrder = o.name.includes('graffiti') ? 3 : o.name.includes('pieces') ? 1 : 2;
      o.layers.set(1); // (seen by the camera, not by the torch's eye: paint throws no shadow)
      o.frustumCulled = false;
      return;
    }
    if (meta.night && /facade/.test(o.name + part)) o.visible = false;
    const set = materials[o.material.name];
    if (!set) throw new Error(`no material called ${o.material.name} for ${o.name}`);
    o.material = isShell ? set.shell : set.prop;
    o.frustumCulled = false;
    if (isShell) {
      solid.push(o);
      ground.push(o);
    }
  });
  scene.add(gltf.scene);
  // scans of real things: their own photographs for colour, the baked light on their vertices
  const one = (r, g, b) => {
    const d = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
    d.needsUpdate = true;
    return d;
  };
  const flat = one(128, 128, 255);
  const white = one(255, 255, 255);
  const pictured = (dust, tint, patch, rust = 0) => (o) => {
    if (!o.isMesh) return;
    const map = o.material.map;
    if (map) map.anisotropy = aniso;
    if (o.material.normalMap) o.material.normalMap.anisotropy = aniso;
    o.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: propVertex,
      fragmentShader: propFragment,
      uniforms: {
        ...flash, tBase: { value: map ?? white }, tNormal: { value: o.material.normalMap ?? flat }, tArm: { value: white }, uTint: { value: new THREE.Vector3(tint, tint, tint) },
        uVertScale: { value: meta.vertScale }, uColour: { value: Math.min(1, colour * 1.3) }, uDust: { value: dust }, uPatch: { value: patch }, uRust: { value: rust }, uBull: { value: new THREE.Vector4(0, 0, 0, 0) }, uBullN: { value: new THREE.Vector3(0, 0, 1) },
        uLocal: { value: 0 }, uPivot: { value: new THREE.Vector3() }, uOver: { value: new THREE.Vector4(0, 0, 0, 0) },
      },
    });
    o.frustumCulled = false;
  };
  // (the tins of ammunition are not scans but a made thing, its paint as dark as paint is under a studio's lights: by
  // a torch, with no shine to it here, it was a black box. Its picture is let through brighter, and it is dusty.)
  const TIN = (new URLSearchParams(location.search).get('tin') ?? '2.0,0.3').split(',').map(Number);
  const plain = pictured(0, 0.7, 0), tin = pictured(TIN[1], TIN[0], 0);
  scans.scene.traverse((o) => (/^scan_ammo/.test(o.name) ? tin : plain)(o));
  scene.add(scans.scene);
  // the course of targets set up in the place (tools/build_scene.py): lit by the bake like the scans, a little dusty
  if (course) {
    course.scene.traverse(pictured(0.35, 0.5, 0.6, 0.75));
    scene.add(course.scene);
  }
  // (the baked light as numbers too, for what has to read it where it stands: the gun)
  // (roots: everything that stands in the place, for whoever has to know where there is floor to walk on: nav.js)
  return { scene, meta, solid, ground, roots: [gltf.scene, scans.scene, ...(course ? [course.scene] : [])], sunDir, materials, flash, targets: course ? { root: course.scene, list: meta.targets } : null, light: { sunImage: sunMap.image, bounce: new Uint16Array(bounceData), size: meta.bounceSize, sunCol } };
}
