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
//
// The original's blizzard, ported (tunnel-iv/src/shaders/particles.wgsl): every flake is made up from its index alone. The
// blizzard fills a window of road ahead of you, each flake falling and blown across by the wind and following the road's own bends,
// repeating every window's length: you drive through them, so they stream at you. The plume is thrown up off the top of your blade,
// mostly away to the right, and left behind as you drive on. Each is a short streak from where it is now to where it was STREAK seconds
// ago *as the camera then saw it*, drawn straight in screen space.
//
// The game's space (x right, y up, z ahead, relative to the eye's depth), mirrored into the engine's on the way to the screen.

const GLSL_SNOW_VERT = `${GLSL_ROAD_COMMON}
uniform mat4 uPrevView;  // the camera's view STREAK seconds ago (engine frame): projected with the same projection as now
uniform vec2 uRes;       // the drawing buffer, in pixels
uniform vec3 uA;         // time, device pixel ratio, gain
uniform vec3 uWin;       // the window's length, how far it starts behind the eye, how far you see
uniform vec3 uWindOff;   // where the window is (s - near, wrapped), how far the wind has blown now, and STREAK ago
uniform vec3 uCount;     // flakes, how many are blizzard, how many are plume
uniform vec3 uOpt;       // focal length in pixels, the longest streak in pixels, STREAK
uniform vec3 uTruck;     // speed, snow on the blade, headlights on
uniform vec3 uHLAt;      // the middle of your headlights
uniform vec3 uHLDir;     // which way they point
uniform vec3 uHLRight;   // your truck's right
uniform vec3 uHLHalf;    // half the gap between the headlights, the beacon, unused
uniform vec3 uTO;        // your truck's frame: where it is
uniform vec3 uTX;
uniform vec3 uTY;
uniform vec3 uTZ;
varying vec2 vQ;
flat varying vec4 vF;

const float SPAN = 26.0;
const float HIGH = 13.0;
const float BLADE_Z = 2.3;
const float BLADE_W = 1.9;
const float BLADE_YAW = 0.26;

uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float rnd(uint v) { return float(pcg(v)) / 4294967296.0; }
float wrapf(float v, float span) { return v - span * floor(v / span); }

float headlights(vec3 p) {
  float k = 0.0;
  for (int s = 0; s < 2; s++) {
    float side = s == 0 ? -1.0 : 1.0;
    vec3 d = p - (uHLAt + uHLRight * side * uHLHalf.x);
    float dist = max(length(d), 0.01);
    k += smoothstep(0.84, 0.95, dot(d / dist, uHLDir)) / (1.0 + dist * dist * 0.006);
  }
  return k * uTruck.z;
}

// A flake of the plume \`age\` seconds after it left the blade, in your truck's frame.
vec3 thrown(uint h, float age) {
  float speed = uTruck.x;
  float lx = (rnd(h + 3u) * 2.0 - 1.0) * BLADE_W;
  float x0 = lx * cos(BLADE_YAW);
  float z0 = BLADE_Z + 0.45 - lx * sin(BLADE_YAW);
  bool powder = rnd(h + 9u) < 0.3;
  float along = 0.5 + 0.5 * lx / BLADE_W;
  float vx = (0.3 + 4.5 * rnd(h + 4u)) * (0.25 + along) - 0.6 * rnd(h + 8u);
  float vy = 1.0 + 4.5 * rnd(h + 5u);
  float vz = speed * (0.1 + 0.3 * rnd(h + 6u));
  float drag = 2.0;
  if (powder) { drag = 5.0; vy *= 0.7; vx *= 0.6; }
  float fwd = vz * (1.0 - exp(-drag * age)) / drag;
  float g = powder ? 1.5 : 5.0;
  return vec3(x0 + vx * (1.0 - exp(-drag * 0.4 * age)) / (drag * 0.4), 1.15 + vy * age - 0.5 * g * age * age, z0 + fwd - speed * age);
}
vec3 truck(vec3 p) { return uTO + uTX * p.x + uTY * p.y + uTZ * p.z; }

void none() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vQ = vec2(0.0); vF = vec4(0.0); }

void main() {
  vec2 res = uRes;
  float W = uWin.x;
  float t = uA.x;
  uint nFall = uint(uCount.y + 0.5);
  float tau = uOpt.z;
  vec2 cn = normal.xy;
  uint ii = uint(normal.z + 0.5);

  vec3 pNow;
  vec3 pThen;
  float size;
  float lum;
  float I = 1.0;
  if (ii < nFall) {
    // The blizzard.
    uint h = ii * 8u + 17u;
    float zoff = rnd(h) * W - uWindOff.x;
    if (zoff < 0.0) zoff += W;
    float z = zoff - uWin.y;
    float x0 = rnd(h + 1u) * SPAN;
    float y0 = rnd(h + 2u) * HIGH;
    float fall = 0.7 + 1.1 * rnd(h + 5u);
    float blow = 0.6 + 0.7 * rnd(h + 6u);
    float fl = rnd(h + 7u) * TAU;
    vec2 c = centre(z);
    float xn = wrapf(x0 + uWindOff.y * blow + 0.25 * sin(t * 1.7 + fl), SPAN) - SPAN * 0.5;
    float yn = wrapf(y0 - t * fall + 0.15 * sin(t * 2.3 + fl * 1.3), HIGH);
    float xt = wrapf(x0 + uWindOff.z * blow + 0.25 * sin((t - tau) * 1.7 + fl), SPAN) - SPAN * 0.5;
    float yt = wrapf(y0 - (t - tau) * fall + 0.15 * sin((t - tau) * 2.3 + fl * 1.3), HIGH);
    if (abs(xt - xn) > 2.0 || abs(yt - yn) > 2.0) { xt = xn; yt = yn; }
    pNow = vec3(c + vec2(xn, yn), z);
    pThen = vec3(c + vec2(xt, yt), z);
    size = 0.007 + 0.016 * pow(rnd(h + 3u), 2.0);
    lum = 0.95 + 0.2 * rnd(h + 4u);
    I = smoothstep(1.2, 2.2, z);
  } else {
    // The plume off the blade.
    uint j = ii - nFall;
    uint h = j * 16u + 3000017u;
    if (rnd(h + 2u) > uTruck.y) { none(); return; }
    float life = rnd(h + 9u) < 0.3 ? 1.5 + rnd(h) : 0.7 + 0.7 * rnd(h);
    float age = fract(t / life + rnd(h + 1u)) * life;
    vec3 a = thrown(h, age);
    if (a.y < 0.0) { none(); return; }
    pNow = truck(a);
    pThen = truck(thrown(h, max(age - tau, 0.0)) - vec3(0.0, 0.0, uTruck.x * min(tau, age)));
    size = rnd(h + 9u) < 0.3 ? 0.05 + 0.06 * rnd(h + 10u) : 0.012 + 0.03 * rnd(h + 10u);
    lum = 0.85;
    I = (rnd(h + 9u) < 0.3 ? 0.35 : 1.0) * smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.6, 1.0, age / life));
    I *= smoothstep(0.9, 1.6, dot(pNow - uTO, uTZ));
  }

  mat4 vp = projectionMatrix * viewMatrix;
  vec4 ca = vp * vec4(-pNow.x, pNow.y, pNow.z, 1.0);
  if (ca.w < 0.15) { none(); return; }
  vec4 cb = projectionMatrix * uPrevView * vec4(-pThen.x, pThen.y, pThen.z, 1.0);
  if (cb.w < 0.15) cb = ca;
  vec2 A = (ca.xy / ca.w * 0.5 + 0.5) * res;
  vec2 B = (cb.xy / cb.w * 0.5 + 0.5) * res;

  // Lit by your headlights and the beacon going round; fading into the storm.
  lum *= 0.85 + 2.6 * headlights(pNow) + 0.4 * uHLHalf.y * exp(-ca.w * 0.15);
  float fade = 1.0 - smoothstep(uWin.z * 0.25, uWin.z * 0.85, ca.w);
  // Right in front of the glass they are out of focus: bigger, fainter.
  float blur = 1.0 + 3.0 * (1.0 - smoothstep(1.5, 4.5, ca.w));
  float rTrue = size * uOpt.x / ca.w * blur;
  float minR = 0.7 * uA.y;
  float rad = clamp(rTrue, minR, 9.0 * uA.y);
  I = I * fade * uA.z * min(1.0, (rTrue * rTrue) / (rad * rad)) / (blur * blur);
  if (I < 0.004) { none(); return; }

  vec2 d = A - B;
  float len = length(d);
  if (len > uOpt.y) { d = d * (uOpt.y / len); len = uOpt.y; }
  vec2 dir = len > 0.01 ? d / max(len, 1e-4) : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);
  I = I * mix(1.0, (2.0 * rad) / (2.0 * rad + len), 0.6);

  float ext = 2.5 * rad + 1.0;
  float hl = len * 0.5;
  float along = cn.x * (hl + ext);
  float across = cn.y * ext;
  vec2 px = A - d * 0.5 + dir * along + perp * across;
  gl_Position = vec4(px / res * 2.0 - 1.0, clamp(ca.z / ca.w, -1.0, 1.0), 1.0);
  vQ = vec2(along, across);
  vF = vec4(hl, rad, I, lum);
}`;

const GLSL_SNOW_FRAG = `
uniform vec3 uTint;
varying vec2 vQ;
flat varying vec4 vF;
void main() {
  float hl = vF.x;
  float rad = vF.y;
  float d = length(vec2(max(abs(vQ.x) - hl, 0.0), vQ.y));
  // Brightest at the head of the streak, where it is now, fading to its tail.
  float tail = 0.2 + 0.8 * clamp((vQ.x + hl) / max(2.0 * hl, 1e-3), 0.0, 1.0);
  float core = exp(-(d * d) / (0.72 * rad * rad));
  float a = min(1.0, vF.z * (core + 0.08 * exp(-d / (rad * 1.3))) * tail);
  // The original blends premultiplied: colour lum * a over what is behind, by a * 0.85. As straight alpha that is the colour
  // lum / 0.85 at a * 0.85, which comes to exactly the same.
  vec3 c = vec3(vF.w / 0.85);
  if (OUTPUT_SRGB) c = mix(c * 12.92, 1.055 * pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  gl_FragColor = vec4(c, a * 0.85);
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

const WGSL_SNOW = `${WGSL_ROAD_COMMON}
fn srgbOut(c: vec3f) -> vec3f { let k = clamp(c, vec3f(0.0), vec3f(1.0)); return mix(c * 12.92, 1.055 * pow(k, vec3f(1.0 / 2.4)) - 0.055, step(vec3f(0.0031308), c)); }
const SPAN = 26.0;
const HIGH = 13.0;
const BLADE_Z = 2.3;
const BLADE_W = 1.9;
const BLADE_YAW = 0.26;
const TAU = 6.2831853;

struct VO {
  @builtin(position) position: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) f: vec4f,
};

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rnd(v: u32) -> f32 { return f32(pcg(v)) / 4294967296.0; }
fn wrapf(v: f32, span: f32) -> f32 { return v - span * floor(v / span); }

fn headlights(p: vec3f) -> f32 {
  var k = 0.0;
  for (var s = 0; s < 2; s++) {
    let side = select(1.0, -1.0, s == 0);
    let d = p - (material.uHLAt + material.uHLRight * side * material.uHLHalf.x);
    let dist = max(length(d), 0.01);
    k += smoothstep(0.84, 0.95, dot(d / dist, material.uHLDir)) / (1.0 + dist * dist * 0.006);
  }
  return k * material.uTruck.z;
}

fn thrown(h: u32, age: f32) -> vec3f {
  let speed = material.uTruck.x;
  let lx = (rnd(h + 3u) * 2.0 - 1.0) * BLADE_W;
  let x0 = lx * cos(BLADE_YAW);
  let z0 = BLADE_Z + 0.45 - lx * sin(BLADE_YAW);
  let powder = rnd(h + 9u) < 0.3;
  let along = 0.5 + 0.5 * lx / BLADE_W;
  var vx = (0.3 + 4.5 * rnd(h + 4u)) * (0.25 + along) - 0.6 * rnd(h + 8u);
  var vy = 1.0 + 4.5 * rnd(h + 5u);
  let vz = speed * (0.1 + 0.3 * rnd(h + 6u));
  var drag = 2.0;
  if (powder) { drag = 5.0; vy *= 0.7; vx *= 0.6; }
  let fwd = vz * (1.0 - exp(-drag * age)) / drag;
  let g = select(5.0, 1.5, powder);
  return vec3f(x0 + vx * (1.0 - exp(-drag * 0.4 * age)) / (drag * 0.4), 1.15 + vy * age - 0.5 * g * age * age, z0 + fwd - speed * age);
}
fn truck(p: vec3f) -> vec3f { return material.uTO + material.uTX * p.x + material.uTY * p.y + material.uTZ * p.z; }

fn none() -> VO {
  var o: VO;
  o.position = vec4f(2.0, 2.0, 2.0, 1.0);
  o.q = vec2f(0.0);
  o.f = vec4f(0.0);
  return o;
}

@vertex fn vs(@location(0) position: vec3f, @location(1) normal: vec3f) -> VO {
  let res = material.uRes;
  let W = material.uWin.x;
  let t = material.uA.x;
  let nFall = u32(material.uCount.y + 0.5);
  let tau = material.uOpt.z;
  let cn = normal.xy;
  let ii = u32(normal.z + 0.5);

  var pNow: vec3f;
  var pThen: vec3f;
  var size: f32;
  var lum: f32;
  var I = 1.0;
  if (ii < nFall) {
    let h = ii * 8u + 17u;
    var zoff = rnd(h) * W - material.uWindOff.x;
    if (zoff < 0.0) { zoff += W; }
    let z = zoff - material.uWin.y;
    let x0 = rnd(h + 1u) * SPAN;
    let y0 = rnd(h + 2u) * HIGH;
    let fall = 0.7 + 1.1 * rnd(h + 5u);
    let blow = 0.6 + 0.7 * rnd(h + 6u);
    let fl = rnd(h + 7u) * TAU;
    let c = centre(z);
    let xn = wrapf(x0 + material.uWindOff.y * blow + 0.25 * sin(t * 1.7 + fl), SPAN) - SPAN * 0.5;
    let yn = wrapf(y0 - t * fall + 0.15 * sin(t * 2.3 + fl * 1.3), HIGH);
    var xt = wrapf(x0 + material.uWindOff.z * blow + 0.25 * sin((t - tau) * 1.7 + fl), SPAN) - SPAN * 0.5;
    var yt = wrapf(y0 - (t - tau) * fall + 0.15 * sin((t - tau) * 2.3 + fl * 1.3), HIGH);
    if (abs(xt - xn) > 2.0 || abs(yt - yn) > 2.0) { xt = xn; yt = yn; }
    pNow = vec3f(c + vec2f(xn, yn), z);
    pThen = vec3f(c + vec2f(xt, yt), z);
    size = 0.007 + 0.016 * pow(rnd(h + 3u), 2.0);
    lum = 0.95 + 0.2 * rnd(h + 4u);
    I = smoothstep(1.2, 2.2, z);
  } else {
    let j = ii - nFall;
    let h = j * 16u + 3000017u;
    if (rnd(h + 2u) > material.uTruck.y) { return none(); }
    let life = select(0.7 + 0.7 * rnd(h), 1.5 + rnd(h), rnd(h + 9u) < 0.3);
    let age = fract(t / life + rnd(h + 1u)) * life;
    let a = thrown(h, age);
    if (a.y < 0.0) { return none(); }
    pNow = truck(a);
    pThen = truck(thrown(h, max(age - tau, 0.0)) - vec3f(0.0, 0.0, material.uTruck.x * min(tau, age)));
    size = select(0.012 + 0.03 * rnd(h + 10u), 0.05 + 0.06 * rnd(h + 10u), rnd(h + 9u) < 0.3);
    lum = 0.85;
    I = select(1.0, 0.35, rnd(h + 9u) < 0.3) * smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.6, 1.0, age / life));
    I *= smoothstep(0.9, 1.6, dot(pNow - material.uTO, material.uTZ));
  }

  let vp = object.projectionMatrix * object.viewMatrix;
  let ca = vp * vec4f(-pNow.x, pNow.y, pNow.z, 1.0);
  if (ca.w < 0.15) { return none(); }
  var cb = object.projectionMatrix * material.uPrevView * vec4f(-pThen.x, pThen.y, pThen.z, 1.0);
  if (cb.w < 0.15) { cb = ca; }
  let A = (ca.xy / ca.w * 0.5 + 0.5) * res;
  let B = (cb.xy / cb.w * 0.5 + 0.5) * res;

  lum *= 0.85 + 2.6 * headlights(pNow) + 0.4 * material.uHLHalf.y * exp(-ca.w * 0.15);
  let fade = 1.0 - smoothstep(material.uWin.z * 0.25, material.uWin.z * 0.85, ca.w);
  let blur = 1.0 + 3.0 * (1.0 - smoothstep(1.5, 4.5, ca.w));
  let rTrue = size * material.uOpt.x / ca.w * blur;
  let minR = 0.7 * material.uA.y;
  let rad = clamp(rTrue, minR, 9.0 * material.uA.y);
  I = I * fade * material.uA.z * min(1.0, (rTrue * rTrue) / (rad * rad)) / (blur * blur);
  if (I < 0.004) { return none(); }

  var d = A - B;
  var len = length(d);
  if (len > material.uOpt.y) { d = d * (material.uOpt.y / len); len = material.uOpt.y; }
  let dir = select(vec2f(1.0, 0.0), d / max(len, 1e-4), len > 0.01);
  let perp = vec2f(-dir.y, dir.x);
  I = I * mix(1.0, (2.0 * rad) / (2.0 * rad + len), 0.6);

  let ext = 2.5 * rad + 1.0;
  let hl = len * 0.5;
  let along = cn.x * (hl + ext);
  let across = cn.y * ext;
  let px = A - d * 0.5 + dir * along + perp * across;
  var o: VO;
  o.position = vec4f(px / res * 2.0 - 1.0, clamp(ca.z / ca.w, 0.0, 1.0), 1.0);
  o.q = vec2f(along, across);
  o.f = vec4f(hl, rad, I, lum);
  return o;
}

@fragment fn fs(in: VO) -> @location(0) vec4f {
  let hl = in.f.x;
  let rad = in.f.y;
  let d = length(vec2f(max(abs(in.q.x) - hl, 0.0), in.q.y));
  let tail = 0.2 + 0.8 * clamp((in.q.x + hl) / max(2.0 * hl, 1e-3), 0.0, 1.0);
  let core = exp(-(d * d) / (0.72 * rad * rad));
  let a = min(1.0, in.f.z * (core + 0.08 * exp(-d / (rad * 1.3))) * tail);
  var c = vec3f(in.f.w / 0.85);
  if (OUTPUT_SRGB) { c = srgbOut(c); }
  return vec4f(c, a * 0.85);
}`;

export const SNOW_WGSL = WGSL_SNOW;
