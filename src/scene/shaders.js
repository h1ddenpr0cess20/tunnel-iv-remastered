// The three hand-written shaders of the remaster, each once in GLSL (WebGL 2) and once in WGSL (WebGPU), for
// the engine's `ShaderMaterial` (see madness-engine/gfx core.js for the contract):
//
//   SKY    the night sky and the aurora borealis hung across it: stars, a green-white glow on the horizon, and
//          curtains of vertical rays that fold, drift and brighten in waves, green below and violet above
//   ROAD   the highway, its banks and the snowy country either side, made up from a grid by its two numbers per
//          vertex, bent along the road's curve, lit by the sky, your headlights and the tail lights ahead, and
//          lost in the haze
//   SNOW   the blizzard: every flake is four vertices and a seed, put where it is by the vertex shader and
//          streaked along the way it moves relative to you
//
// Everything is in the engine's frame (x to the right of a camera looking down +z is −x, so the game's x is
// mirrored on the way in, once, in the road's vertex shader and wherever the game hands over a point).

export const TAU = 6.2831853;

// ------------------------------------------------------------------------------------------------ GLSL

const GLSL_NOISE = `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// Value noise; \`per\` wraps the lattice in x so a pattern can repeat seamlessly (per 0: it does not).
float vnoise(vec2 p, float per) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  float x0 = per > 0.0 ? mod(i.x, per) : i.x;
  float x1 = per > 0.0 ? mod(i.x + 1.0, per) : i.x + 1.0;
  return mix(mix(hash21(vec2(x0, i.y)), hash21(vec2(x1, i.y)), u.x),
             mix(hash21(vec2(x0, i.y + 1.0)), hash21(vec2(x1, i.y + 1.0)), u.x), u.y);
}
float fbm(vec2 p, int octaves) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { if (i >= octaves) break; v += a * vnoise(p, 0.0); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return v;
}
// The colour a stretch of the screen is drawn in: exposure, the highlights rolled off, sRGB for the canvas.
vec3 finish(vec3 c, float exposure) {
  c *= exposure;
  c = c / (1.0 + c * 0.18);
  c = clamp(c, 0.0, 1.0);
  if (!OUTPUT_SRGB) return c;
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
`;

const GLSL_SKY_BODY = `
uniform vec3 uTime;     // seconds, how strong the aurora is (0..1.5), its hue shift
uniform vec3 uHorizon;  // the glow at the horizon
uniform vec3 uZenith;   // the sky straight up
uniform vec3 uExposure; // exposure, how many stars, unused
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const GLSL_SKY_FRAG = `
uniform vec3 uTime;
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uExposure;
varying vec3 vWorld;

// One curtain of aurora seen along direction d: its lower edge wanders with azimuth and time; rays hang from
// it, brightest at the bottom and fading upward, green in the low part and violet in the high.
vec3 curtain(vec3 d, float k, float t, float strength, float shift) {
  float az = atan(d.x, d.z);
  float e = d.y;
  float seed = k * 7.31;
  float edge = 0.12 + 0.17 * k + 0.2 * (fbm(vec2(az * 1.15 + seed, t * 0.55 + seed), 3) - 0.5) + 0.045 * sin(az * 2.3 + t * 0.7 + seed);
  float h = e - edge;
  // How tall its rays are: they reach higher where the curtain is bright.
  float lift = fbm(vec2(az * 1.6 - t * 0.9 + seed * 2.0, 3.0 + k), 3);
  float tall = 0.17 + 0.3 * lift;
  float rise = clamp(h / tall, 0.0, 4.0);
  float profile = smoothstep(-0.006, 0.014, h) * exp(-rise * 1.6) * (1.0 - smoothstep(2.0, 3.6, rise));
  // The rays: fine vertical streaks, flickering as they drift.
  float rays = vnoise(vec2(az * (46.0 + 9.0 * k) + t * 7.0, seed), 0.0);
  rays = 0.3 + 0.7 * pow(rays, 1.6);
  rays *= 0.65 + 0.35 * vnoise(vec2(az * 140.0 - t * 18.0, e * 9.0 + seed), 0.0);
  // Where along the sky it is bright: slow waves of it travelling along the arc.
  float bright = smoothstep(0.25, 0.85, fbm(vec2(az * 0.9 + t * 0.35 + seed, k * 4.0), 3));
  float pulse = 0.65 + 0.35 * sin(t * 1.6 + az * 3.0 + seed);
  vec3 low = vec3(0.12, 1.0, 0.42);
  vec3 mid = vec3(0.08, 0.92, 0.82);
  vec3 high = vec3(0.62, 0.2, 0.95);
  vec3 foot = vec3(1.0, 0.25, 0.45);
  vec3 c = mix(low, mid, smoothstep(0.1, 0.9, rise * 0.7 + shift * 0.4));
  c = mix(c, high, smoothstep(0.55, 1.5, rise + shift * 0.3));
  c = mix(c, foot, (1.0 - smoothstep(0.0, 0.12, rise)) * 0.22 * smoothstep(-0.006, 0.0, h) * (0.5 + 0.5 * shift));
  return c * profile * rays * bright * pulse * strength;
}

vec3 sky(vec3 d) {
  float t = uTime.x;
  float e = clamp(d.y, -0.2, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(clamp(e, 0.0, 1.0), 0.75));
  // The glow of the aurora over the horizon and in the air under it.
  float glow = uTime.y * (0.2 + 0.8 * fbm(vec2(atan(d.x, d.z) * 1.4, t * 0.1), 3));
  col += vec3(0.04, 0.34, 0.2) * glow * exp(-e * 3.2) * 0.2;
  col += vec3(0.1, 0.05, 0.22) * glow * smoothstep(0.2, 0.9, e) * 0.1;
  // Stars, twinkling, fading into the glow and the horizon.
  vec3 g = d * 240.0;
  vec3 cell = floor(g);
  float h = hash31(cell);
  float star = step(0.9935, h) * smoothstep(0.38, 0.0, length(fract(g) - 0.5));
  star *= 0.55 + 0.45 * sin(t * (1.5 + h * 6.0) + h * 80.0);
  float big = step(0.99985, hash31(floor(d * 90.0))) * smoothstep(0.3, 0.0, length(fract(d * 90.0) - 0.5));
  col += vec3(0.8, 0.88, 1.0) * (star * 0.8 + big * 2.2) * uExposure.y * smoothstep(0.02, 0.22, d.y) * (1.0 - 0.5 * clamp(glow, 0.0, 1.0));
  // The aurora.
  vec3 a = 1.6 * (curtain(d, 0.0, t, uTime.y, uTime.z) + 0.8 * curtain(d, 1.0, t * 1.13 + 4.0, uTime.y, uTime.z) + 0.55 * curtain(d, 2.0, t * 0.87 + 9.0, uTime.y, uTime.z));
  col += a * smoothstep(0.0, 0.05, d.y);
  return col;
}

void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  vec3 col = d.y > -0.02 ? sky(d) : sky(normalize(vec3(d.x, 0.0, d.z))) * 0.6;
  gl_FragColor = vec4(finish(col, uExposure.x), 1.0);
}`;

export const SKY_GLSL = Object.freeze({
  vertex: GLSL_SKY_BODY,
  fragment: GLSL_NOISE + GLSL_SKY_FRAG,
});

// ---- the road

const GLSL_ROAD_COMMON = `
uniform mat4 uPh;       // the phases (s * K + K0) mod 2π of the 12 waves
uniform mat4 uK;        // their wave numbers
uniform vec3 uView;     // the first ring's distance behind the eye (near), the last one's ahead (far), how far across it reaches
uniform vec3 uRoad;     // road half-width, bank reach, absolute depth mod 2048
const float TAU = 6.2831853;
float P(int i) { return uPh[i / 4][i - (i / 4) * 4]; }
float K(int i) { return uK[i / 4][i - (i / 4) * 4]; }
float ph(int i, float z) { return P(i) + z * K(i); }
vec2 centre(float z) {
  return vec2(14.0 * sin(ph(0, z)) + 6.0 * sin(ph(1, z)) + 3.0 * sin(ph(9, z)),
              3.0 * sin(ph(2, z)) + 1.2 * sin(ph(3, z)) + 0.6 * sin(ph(10, z)));
}
// How high the snow is across the road: nothing on it, rising into a bank either side (constants.js bankH), and beyond
// the banks flat snow, lost in the storm.
float bank(float x, float z) {
  float side = x >= 0.0 ? 1.0 : -1.0;
  float ax = abs(x);
  float h = 2.0 + 0.5 * sin(ph(4, z) + side * 1.9) + 0.35 * sin(ph(5, z) + side * 0.7);
  return h * smoothstep(uRoad.x, uRoad.x + 2.4, ax);
}
float ground(float x, float z) { return bank(x, z); }
`;

const GLSL_ROAD_VERT = `${GLSL_ROAD_COMMON}
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vN;
void main() {
  float near = uView.x, far = uView.y;
  float z = -near + (near + far) * pow(position.y, 1.6);
  float t = position.x * 2.0 - 1.0;
  float x = sign(t) * pow(abs(t), 2.25) * uView.z;
  float e = 0.25;
  float hC = ground(x, z);
  float dx = (ground(x + e, z) - ground(x - e, z)) / (2.0 * e);
  float dz = (ground(x, z + 1.0) - ground(x, z - 1.0)) / 2.0;
  vec3 n = normalize(vec3(-dx, 1.0, -dz));
  vec2 c = centre(z);
  vec3 p = vec3(c.x + x, c.y + hC, z);
  // The engine's x runs the other way: the game's right is the screen's right.
  vWorld = vec3(-p.x, p.y, p.z);
  vN = vec3(-n.x, n.y, n.z);
  vLocal = vec3(x, hC, z);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(vWorld, 1.0);
}`;

const GLSL_ROAD_FRAG = `
uniform vec3 uFog;       // the haze's colour
uniform vec3 uFogK;      // its density, the starting distance, unused
uniform vec3 uSkyAmb;    // the light of the sky (the aurora's) on what faces up
uniform vec3 uGroundAmb; // and bounced back up off the snow
uniform vec3 uHL0;       // the headlights
uniform vec3 uHL1;
uniform vec3 uHLDir;
uniform vec3 uHL;        // how bright they are, how wide their cone, unused
uniform mat4 uTail;      // red lights: four columns of (x, y, z, how bright)
uniform mat4 uAmber;     // amber ones
uniform vec3 uTime;      // seconds, the shimmer of the aurora, unused
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vN;

vec3 headlight(vec3 p, vec3 n, vec3 L, float spreadCos) {
  vec3 d = p - L;
  float dist = max(length(d), 0.01);
  vec3 dir = d / dist;
  float cone = smoothstep(spreadCos, spreadCos + 0.07, dot(dir, uHLDir));
  float fall = 1.0 / (1.0 + dist * dist * 0.0036);
  float lam = max(dot(n, -dir), 0.0) * 0.8 + 0.2;
  return vec3(1.0, 0.94, 0.8) * cone * fall * lam * uHL.x;
}
vec3 glow(vec3 p, vec3 n, mat4 lamps, vec3 colour) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 l = lamps[i];
    if (l.w <= 0.0) continue;
    vec3 d = l.xyz - p;
    float dist = length(d);
    c += colour * l.w * max(dot(n, d / dist) * 0.5 + 0.5, 0.0) / (1.0 + dist * dist * 0.35);
  }
  return c;
}

void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  float x = vLocal.x;
  float ax = abs(x);
  float zAbs = vLocal.z + uRoad.z;
  vec3 n = normalize(vN);

  // The snow: fine grain, drifts, wind ripples across the banks; the surface is mostly packed snow on the road.
  float roadMask = 1.0 - smoothstep(uRoad.x - 0.5, uRoad.x + 2.2, ax);
  float grain = vnoise(vec2(x * 3.0, zAbs * 3.0), 0.0);
  float drift = fbm(vec2(x * 0.35 + 3.0, zAbs * 0.18), 3);
  float ripple = vnoise(vec2(x * 1.6 + sin(zAbs * 0.2) * 2.0, zAbs * 0.5), 0.0);
  vec3 snow = mix(vec3(0.78, 0.86, 1.0), vec3(0.94, 0.97, 1.0), grain * 0.6 + drift * 0.4);
  snow *= 0.9 + 0.1 * ripple;
  // Packed road: grey-blue, rutted dark where the wheels go in each lane, the lane's dashes just showing through.
  float lane = abs(fract((x + 5.4) / 3.6) - 0.5) * 3.6;     // 0 in the middle of a lane, 1.8 at its edge
  float rut = smoothstep(0.55, 0.0, abs(lane - 0.9)) * roadMask;
  float dash = step(abs(x - (-1.8)), 0.09) + step(abs(x - 1.8), 0.09);
  dash *= step(fract(zAbs / 12.0), 0.34) * roadMask;
  float edge = (step(abs(abs(x) - 5.4), 0.1) * roadMask);
  vec3 road = mix(vec3(0.46, 0.5, 0.58), vec3(0.62, 0.67, 0.75), grain * 0.55 + drift * 0.3);
  road = mix(road, road * 0.55, rut * (0.55 + 0.35 * grain));
  road = mix(road, vec3(0.86, 0.8, 0.52), (dash + edge * 0.6) * (0.28 + 0.4 * grain));
  vec3 albedo = mix(snow, road, roadMask);

  // Light: the sky's (the aurora's) from above, bounced up off the snow, the headlights and the tail lights.
  float up = n.y * 0.5 + 0.5;
  vec3 amb = mix(uGroundAmb, uSkyAmb, up);
  vec3 lit = amb;
  float spread = uHL.y;
  lit += headlight(vWorld, n, uHL0, spread) + headlight(vWorld, n, uHL1, spread);
  lit += glow(vWorld, n, uTail, vec3(1.0, 0.16, 0.1)) + glow(vWorld, n, uAmber, vec3(1.0, 0.62, 0.12));
  vec3 col = albedo * lit;

  // Snow glitters: tiny facets that catch the headlights as they go by.
  vec2 cell = floor(vec2(x, zAbs) * 22.0);
  float seed = hash21(cell);
  float facing = pow(max(dot(normalize(vec3(hash21(cell + 3.1) - 0.5, 1.0, hash21(cell + 7.7) - 0.5)), normalize(v + normalize(uHL0 - vWorld))), 0.0), 40.0);
  float spark = step(0.975, seed) * facing;
  float hl = length(headlight(vWorld, vec3(0.0, 1.0, 0.0), uHL0, uHL.y)) + length(headlight(vWorld, vec3(0.0, 1.0, 0.0), uHL1, uHL.y));
  col += vec3(1.0, 0.97, 0.9) * spark * hl * 1.4;
  // A sheen on the packed road at a low angle: the glow of the sky, the lamps in it.
  float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  col += uSkyAmb * 0.55 * fres * roadMask;
  col += vec3(0.8, 0.85, 1.0) * fres * 0.5 * hl * roadMask;

  // Into the haze.
  float f = 1.0 - exp(-max(dist - uFogK.y, 0.0) * uFogK.x);
  col = mix(col, uFog, clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(finish(col, 1.0), 1.0);
}`;

export const ROAD_GLSL = Object.freeze({
  vertex: GLSL_ROAD_VERT,
  fragment: GLSL_NOISE + GLSL_ROAD_COMMON + GLSL_ROAD_FRAG,
});

// ---- the snow

const GLSL_SNOW_VERT = `
uniform vec3 uTime;      // seconds, fall speed, how thick it is (0..1)
uniform vec3 uWind;      // the wind's x, y, z (engine frame)
uniform vec3 uDrift;     // how far the wind has carried the flakes sideways and the fall brought them down, in metres
uniform vec3 uCamVel;    // how fast you are going (engine frame)
uniform vec3 uBox;       // the box the flakes live in: wide, tall, deep
uniform vec3 uAhead;     // where its middle is, ahead of the camera (horizontal)
uniform vec3 uPixel;     // how much a pixel spans at a metre, the streak's length in seconds, the least size in pixels
uniform vec3 uHL0;
uniform vec3 uHLDir;
uniform vec3 uHL;
uniform vec3 uTint;      // the aurora's colour on the flakes
varying vec2 vC;
varying float vA;
varying vec3 vCol;
void main() {
  vec3 seed = position;
  vec2 corner = normal.xy;     // x across (−1..1), y along (0 head, 1 tail)
  vec2 rnd = uv;
  float slow = 0.7 + 0.6 * rnd.x;
  vec3 vel = vec3(uWind.x, -uTime.y * slow, uWind.z);
  vec3 centre = cameraPosition + uAhead;
  vec3 q = seed * uBox + vec3(uDrift.x, -uDrift.y * slow, uDrift.z);
  vec3 rel = mod(q - centre, uBox) - uBox * 0.5;
  vec3 p = centre + rel;
  // Fading out at the box's edges, and thinning out: only some of the flakes are there at all.
  vec3 edge = abs(rel) / (uBox * 0.5);
  float fade = (1.0 - smoothstep(0.7, 1.0, edge.x)) * (1.0 - smoothstep(0.7, 1.0, edge.y)) * (1.0 - smoothstep(0.6, 1.0, edge.z));
  float keep = step(rnd.y, uTime.z);
  vec3 toP = p - cameraPosition;
  float dist = length(toP);
  vec3 view = toP / max(dist, 0.001);
  // How it moves past you, and so how long a streak it leaves.
  vec3 rv = vel - uCamVel;
  vec3 tail = p - rv * uPixel.y;
  vec3 axis = tail - p;
  float alen = length(axis);
  vec3 adir = alen > 1e-4 ? axis / alen : vec3(0.0, -1.0, 0.0);
  vec3 side = normalize(cross(adir, view) + vec3(1e-5, 0.0, 0.0));
  float size = (0.012 + 0.02 * rnd.x * rnd.x) * (1.0 + 0.3 * rnd.y);
  float least = dist * uPixel.x * uPixel.z;
  float w = max(size, least);
  vec3 at = mix(p, tail, corner.y) + side * corner.x * w;
  // Near flakes bright, far ones dim into the storm: depth you can read, with the streaks all pointing back down the road.
  vA = fade * keep * mix(0.7, 0.4, rnd.x) * min(1.0, size / w + 0.25) * (0.25 + 0.75 * exp(-dist * 0.045));
  vC = vec2(corner.x, corner.y);
  // The headlights catch the flakes in their cones; the aurora tints the rest.
  vec3 d = p - uHL0;
  float hd = length(d);
  float cone = smoothstep(uHL.y, uHL.y + 0.07, dot(d / max(hd, 0.01), uHLDir));
  float lit = cone / (1.0 + hd * hd * 0.0025) * uHL.x;
  vCol = vec3(0.8, 0.9, 1.0) + uTint * 0.5 + vec3(1.0, 0.94, 0.82) * lit * 2.2;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(at, 1.0);
}`;

const GLSL_SNOW_FRAG = `
varying vec2 vC;
varying float vA;
varying vec3 vCol;
void main() {
  float across = 1.0 - vC.x * vC.x;
  float along = smoothstep(0.0, 0.25, vC.y) * (1.0 - smoothstep(0.55, 1.0, vC.y));
  float a = across * (0.35 + 0.65 * along) * vA;
  vec3 c = vCol;
  if (OUTPUT_SRGB) c = mix(c * 12.92, 1.055 * pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  gl_FragColor = vec4(c, a);
}`;

export const SNOW_GLSL = Object.freeze({ vertex: GLSL_SNOW_VERT, fragment: GLSL_SNOW_FRAG });

// ------------------------------------------------------------------------------------------------ WGSL

const WGSL_NOISE = `
fn hash11(p0: f32) -> f32 { var p = fract(p0 * 0.1031); p = p * (p + 33.33); p = p * (p + p); return fract(p); }
fn hash21(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn hash31(p0: vec3f) -> f32 { var p = fract(p0 * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
fn vnoise(p: vec2f, per: f32) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  var x0 = i.x;
  var x1 = i.x + 1.0;
  if (per > 0.0) { x0 = i.x - per * floor(i.x / per); x1 = (i.x + 1.0) - per * floor((i.x + 1.0) / per); }
  return mix(mix(hash21(vec2f(x0, i.y)), hash21(vec2f(x1, i.y)), u.x),
             mix(hash21(vec2f(x0, i.y + 1.0)), hash21(vec2f(x1, i.y + 1.0)), u.x), u.y);
}
fn fbm(p0: vec2f, octaves: i32) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var p = p0;
  for (var i = 0; i < 5; i++) {
    if (i >= octaves) { break; }
    v += a * vnoise(p, 0.0);
    p = p * 2.03 + vec2f(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
fn srgb(c: vec3f) -> vec3f {
  return mix(c * 12.92, 1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, step(vec3f(0.0031308), c));
}
fn finish(c0: vec3f, exposure: f32) -> vec3f {
  var c = c0 * exposure;
  c = c / (1.0 + c * 0.18);
  c = clamp(c, vec3f(0.0), vec3f(1.0));
  if (!OUTPUT_SRGB) { return c; }
  return srgb(c);
}
`;

const WGSL_SKY = `${WGSL_NOISE}
struct VO { @builtin(position) position: vec4f, @location(0) world: vec3f };

@vertex fn vs(@location(0) position: vec3f) -> VO {
  let world = object.modelMatrix * vec4f(position, 1.0);
  var o: VO;
  o.world = world.xyz;
  o.position = object.projectionMatrix * object.viewMatrix * world;
  return o;
}

fn curtain(d: vec3f, k: f32, t: f32, strength: f32, shift: f32) -> vec3f {
  let az = atan2(d.x, d.z);
  let e = d.y;
  let seed = k * 7.31;
  let edge = 0.12 + 0.17 * k + 0.2 * (fbm(vec2f(az * 1.15 + seed, t * 0.55 + seed), 3) - 0.5) + 0.045 * sin(az * 2.3 + t * 0.7 + seed);
  let h = e - edge;
  let lift = fbm(vec2f(az * 1.6 - t * 0.9 + seed * 2.0, 3.0 + k), 3);
  let tall = 0.17 + 0.3 * lift;
  let rise = clamp(h / tall, 0.0, 4.0);
  let profile = smoothstep(-0.006, 0.014, h) * exp(-rise * 1.6) * (1.0 - smoothstep(2.0, 3.6, rise));
  var rays = vnoise(vec2f(az * (46.0 + 9.0 * k) + t * 7.0, seed), 0.0);
  rays = 0.3 + 0.7 * pow(rays, 1.6);
  rays *= 0.65 + 0.35 * vnoise(vec2f(az * 140.0 - t * 18.0, e * 9.0 + seed), 0.0);
  let bright = smoothstep(0.25, 0.85, fbm(vec2f(az * 0.9 + t * 0.35 + seed, k * 4.0), 3));
  let pulse = 0.65 + 0.35 * sin(t * 1.6 + az * 3.0 + seed);
  let low = vec3f(0.12, 1.0, 0.42);
  let mid = vec3f(0.08, 0.92, 0.82);
  let high = vec3f(0.62, 0.2, 0.95);
  let foot = vec3f(1.0, 0.25, 0.45);
  var c = mix(low, mid, smoothstep(0.1, 0.9, rise * 0.7 + shift * 0.4));
  c = mix(c, high, smoothstep(0.55, 1.5, rise + shift * 0.3));
  c = mix(c, foot, (1.0 - smoothstep(0.0, 0.12, rise)) * 0.22 * smoothstep(-0.006, 0.0, h) * (0.5 + 0.5 * shift));
  return c * profile * rays * bright * pulse * strength;
}

fn sky(d: vec3f) -> vec3f {
  let t = material.uTime.x;
  let e = clamp(d.y, -0.2, 1.0);
  var col = mix(material.uHorizon, material.uZenith, pow(clamp(e, 0.0, 1.0), 0.75));
  let glow = material.uTime.y * (0.2 + 0.8 * fbm(vec2f(atan2(d.x, d.z) * 1.4, t * 0.1), 3));
  col += vec3f(0.04, 0.34, 0.2) * glow * exp(-e * 3.2) * 0.2;
  col += vec3f(0.1, 0.05, 0.22) * glow * smoothstep(0.2, 0.9, e) * 0.1;
  let g = d * 240.0;
  let cell = floor(g);
  let h = hash31(cell);
  var star = step(0.9935, h) * smoothstep(0.38, 0.0, length(fract(g) - 0.5));
  star *= 0.55 + 0.45 * sin(t * (1.5 + h * 6.0) + h * 80.0);
  let big = step(0.99985, hash31(floor(d * 90.0))) * smoothstep(0.3, 0.0, length(fract(d * 90.0) - 0.5));
  col += vec3f(0.8, 0.88, 1.0) * (star * 0.8 + big * 2.2) * material.uExposure.y * smoothstep(0.02, 0.22, d.y) * (1.0 - 0.5 * clamp(glow, 0.0, 1.0));
  let a = 1.6 * (curtain(d, 0.0, t, material.uTime.y, material.uTime.z) + 0.8 * curtain(d, 1.0, t * 1.13 + 4.0, material.uTime.y, material.uTime.z) + 0.55 * curtain(d, 2.0, t * 0.87 + 9.0, material.uTime.y, material.uTime.z));
  col += a * smoothstep(0.0, 0.05, d.y);
  return col;
}

@fragment fn fs(in: VO) -> @location(0) vec4f {
  let d = normalize(in.world - object.cameraPosition);
  var col: vec3f;
  if (d.y > -0.02) { col = sky(d); } else { col = sky(normalize(vec3f(d.x, 0.0, d.z))) * 0.6; }
  return vec4f(finish(col, material.uExposure.x), 1.0);
}`;

export const SKY_WGSL = WGSL_SKY;

const WGSL_ROAD_COMMON = `
fn P(i: i32) -> f32 { return material.uPh[i / 4][i % 4]; }
fn K(i: i32) -> f32 { return material.uK[i / 4][i % 4]; }
fn ph(i: i32, z: f32) -> f32 { return P(i) + z * K(i); }
fn centre(z: f32) -> vec2f {
  return vec2f(14.0 * sin(ph(0, z)) + 6.0 * sin(ph(1, z)) + 3.0 * sin(ph(9, z)),
               3.0 * sin(ph(2, z)) + 1.2 * sin(ph(3, z)) + 0.6 * sin(ph(10, z)));
}
fn bank(x: f32, z: f32) -> f32 {
  let side = select(-1.0, 1.0, x >= 0.0);
  let ax = abs(x);
  let h = 2.0 + 0.5 * sin(ph(4, z) + side * 1.9) + 0.35 * sin(ph(5, z) + side * 0.7);
  return h * smoothstep(material.uRoad.x, material.uRoad.x + 2.4, ax);
}
fn ground(x: f32, z: f32) -> f32 { return bank(x, z); }
`;

const WGSL_ROAD = `${WGSL_NOISE}${WGSL_ROAD_COMMON}
struct VO {
  @builtin(position) position: vec4f,
  @location(0) world: vec3f,
  @location(1) local: vec3f,
  @location(2) n: vec3f,
};

@vertex fn vs(@location(0) position: vec3f) -> VO {
  let near = material.uView.x;
  let far = material.uView.y;
  let z = -near + (near + far) * pow(position.y, 1.6);
  let t = position.x * 2.0 - 1.0;
  let x = sign(t) * pow(abs(t), 2.25) * material.uView.z;
  let e = 0.25;
  let hC = ground(x, z);
  let dx = (ground(x + e, z) - ground(x - e, z)) / (2.0 * e);
  let dz = (ground(x, z + 1.0) - ground(x, z - 1.0)) / 2.0;
  let n = normalize(vec3f(-dx, 1.0, -dz));
  let c = centre(z);
  let p = vec3f(c.x + x, c.y + hC, z);
  var o: VO;
  o.world = vec3f(-p.x, p.y, p.z);
  o.n = vec3f(-n.x, n.y, n.z);
  o.local = vec3f(x, hC, z);
  o.position = object.projectionMatrix * object.viewMatrix * object.modelMatrix * vec4f(o.world, 1.0);
  return o;
}

fn headlight(p: vec3f, n: vec3f, L: vec3f, spreadCos: f32) -> vec3f {
  let d = p - L;
  let dist = max(length(d), 0.01);
  let dir = d / dist;
  let cone = smoothstep(spreadCos, spreadCos + 0.07, dot(dir, material.uHLDir));
  let fall = 1.0 / (1.0 + dist * dist * 0.0036);
  let lam = max(dot(n, -dir), 0.0) * 0.8 + 0.2;
  return vec3f(1.0, 0.94, 0.8) * cone * fall * lam * material.uHL.x;
}
fn glow(p: vec3f, n: vec3f, lamps: mat4x4f, colour: vec3f) -> vec3f {
  var c = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let l = lamps[i];
    if (l.w <= 0.0) { continue; }
    let d = l.xyz - p;
    let dist = length(d);
    c += colour * l.w * max(dot(n, d / dist) * 0.5 + 0.5, 0.0) / (1.0 + dist * dist * 0.35);
  }
  return c;
}

@fragment fn fs(in: VO) -> @location(0) vec4f {
  let toEye = object.cameraPosition - in.world;
  let dist = length(toEye);
  let v = toEye / dist;
  let x = in.local.x;
  let ax = abs(x);
  let zAbs = in.local.z + material.uRoad.z;
  let n = normalize(in.n);

  let roadMask = 1.0 - smoothstep(material.uRoad.x - 0.5, material.uRoad.x + 2.2, ax);
  let grain = vnoise(vec2f(x * 3.0, zAbs * 3.0), 0.0);
  let drift = fbm(vec2f(x * 0.35 + 3.0, zAbs * 0.18), 3);
  let ripple = vnoise(vec2f(x * 1.6 + sin(zAbs * 0.2) * 2.0, zAbs * 0.5), 0.0);
  var snow = mix(vec3f(0.78, 0.86, 1.0), vec3f(0.94, 0.97, 1.0), grain * 0.6 + drift * 0.4);
  snow *= 0.9 + 0.1 * ripple;
  let lane = abs(fract((x + 5.4) / 3.6) - 0.5) * 3.6;
  let rut = smoothstep(0.55, 0.0, abs(lane - 0.9)) * roadMask;
  var dash = step(abs(x - (-1.8)), 0.09) + step(abs(x - 1.8), 0.09);
  dash *= step(fract(zAbs / 12.0), 0.34) * roadMask;
  let edge = step(abs(abs(x) - 5.4), 0.1) * roadMask;
  var road = mix(vec3f(0.46, 0.5, 0.58), vec3f(0.62, 0.67, 0.75), grain * 0.55 + drift * 0.3);
  road = mix(road, road * 0.55, rut * (0.55 + 0.35 * grain));
  road = mix(road, vec3f(0.86, 0.8, 0.52), (dash + edge * 0.6) * (0.28 + 0.4 * grain));
  let albedo = mix(snow, road, roadMask);

  let up = n.y * 0.5 + 0.5;
  let amb = mix(material.uGroundAmb, material.uSkyAmb, up);
  var lit = amb;
  let spread = material.uHL.y;
  lit += headlight(in.world, n, material.uHL0, spread) + headlight(in.world, n, material.uHL1, spread);
  lit += glow(in.world, n, material.uTail, vec3f(1.0, 0.16, 0.1)) + glow(in.world, n, material.uAmber, vec3f(1.0, 0.62, 0.12));
  var col = albedo * lit;

  let cell = floor(vec2f(x, zAbs) * 22.0);
  let seed = hash21(cell);
  let facing = pow(max(dot(normalize(vec3f(hash21(cell + 3.1) - 0.5, 1.0, hash21(cell + 7.7) - 0.5)), normalize(v + normalize(material.uHL0 - in.world))), 0.0), 40.0);
  let spark = step(0.975, seed) * facing;
  let hl = length(headlight(in.world, vec3f(0.0, 1.0, 0.0), material.uHL0, material.uHL.y)) + length(headlight(in.world, vec3f(0.0, 1.0, 0.0), material.uHL1, material.uHL.y));
  col += vec3f(1.0, 0.97, 0.9) * spark * hl * 1.4;
  let fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  col += material.uSkyAmb * 0.55 * fres * roadMask;
  col += vec3f(0.8, 0.85, 1.0) * fres * 0.5 * hl * roadMask;

  let f = 1.0 - exp(-max(dist - material.uFogK.y, 0.0) * material.uFogK.x);
  col = mix(col, material.uFog, clamp(f, 0.0, 1.0));
  return vec4f(finish(col, 1.0), 1.0);
}`;

export const ROAD_WGSL = WGSL_ROAD;

const WGSL_SNOW = `
struct VO {
  @builtin(position) position: vec4f,
  @location(0) c: vec2f,
  @location(1) a: f32,
  @location(2) col: vec3f,
};

@vertex fn vs(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f) -> VO {
  let seed = position;
  let corner = normal.xy;
  let rnd = uv;
  let slow = 0.7 + 0.6 * rnd.x;
  let vel = vec3f(material.uWind.x, -material.uTime.y * slow, material.uWind.z);
  let centre = object.cameraPosition + material.uAhead;
  let q = seed * material.uBox + vec3f(material.uDrift.x, -material.uDrift.y * slow, material.uDrift.z);
  let d0 = q - centre;
  let rel = d0 - material.uBox * floor(d0 / material.uBox) - material.uBox * 0.5;
  let p = centre + rel;
  let edge = abs(rel) / (material.uBox * 0.5);
  let fade = (1.0 - smoothstep(0.7, 1.0, edge.x)) * (1.0 - smoothstep(0.7, 1.0, edge.y)) * (1.0 - smoothstep(0.6, 1.0, edge.z));
  let keep = step(rnd.y, material.uTime.z);
  let toP = p - object.cameraPosition;
  let dist = length(toP);
  let view = toP / max(dist, 0.001);
  let rv = vel - material.uCamVel;
  let tail = p - rv * material.uPixel.y;
  let axis = tail - p;
  let alen = length(axis);
  var adir = vec3f(0.0, -1.0, 0.0);
  if (alen > 1e-4) { adir = axis / alen; }
  let side = normalize(cross(adir, view) + vec3f(1e-5, 0.0, 0.0));
  let size = (0.012 + 0.02 * rnd.x * rnd.x) * (1.0 + 0.3 * rnd.y);
  let least = dist * material.uPixel.x * material.uPixel.z;
  let w = max(size, least);
  let at = mix(p, tail, corner.y) + side * corner.x * w;
  var o: VO;
  o.a = fade * keep * mix(0.7, 0.4, rnd.x) * min(1.0, size / w + 0.25) * (0.25 + 0.75 * exp(-dist * 0.045));
  o.c = vec2f(corner.x, corner.y);
  let d = p - material.uHL0;
  let hd = length(d);
  let cone = smoothstep(material.uHL.y, material.uHL.y + 0.07, dot(d / max(hd, 0.01), material.uHLDir));
  let lit = cone / (1.0 + hd * hd * 0.0025) * material.uHL.x;
  o.col = vec3f(0.8, 0.9, 1.0) + material.uTint * 0.5 + vec3f(1.0, 0.94, 0.82) * lit * 2.2;
  o.position = object.projectionMatrix * object.viewMatrix * object.modelMatrix * vec4f(at, 1.0);
  return o;
}

@fragment fn fs(in: VO) -> @location(0) vec4f {
  let across = 1.0 - in.c.x * in.c.x;
  let along = smoothstep(0.0, 0.25, in.c.y) * (1.0 - smoothstep(0.55, 1.0, in.c.y));
  let a = across * (0.35 + 0.65 * along) * in.a;
  var c = in.col;
  if (OUTPUT_SRGB) { c = mix(c * 12.92, 1.055 * pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.4)) - 0.055, step(vec3f(0.0031308), c)); }
  return vec4f(c, a);
}`;

export const SNOW_WGSL = WGSL_SNOW;
