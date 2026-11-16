import { SNOW_GLSL, SNOW_WGSL } from './shaders.js';

import { FAR, NEAR, WINDOW, STREAK, K } from '../constants.js';

/**
 * The blizzard and the plume off your blade, as the original had them (shaders.js): `count` flakes, each four vertices that
 * carry only which flake it is and which corner. Everything else is made up in the vertex shader from that index, in a window of
 * road ahead of you that scrolls towards you as you drive, following the road's bends; each is drawn as a streak from where it
 * is to where it was `STREAK` seconds ago as the camera then saw it. Nothing is moved on the CPU, so there can be tens of thousands.
 */
export function createSnow(GFX, count = 40000) {
  const position = new Float32Array(count * 4 * 3), normal = new Float32Array(count * 4 * 3), uv = new Float32Array(count * 4 * 2);
  const index = new Uint32Array(count * 6);
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (let f = 0; f < count; f++) {
    for (let c = 0; c < 4; c++) normal.set([corners[c][0], corners[c][1], f], (f * 4 + c) * 3);
    const b = f * 4;
    index.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], f * 6);
  }
  const geometry = new GFX.BufferGeometry();
  geometry.setAttribute('position', new GFX.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new GFX.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new GFX.BufferAttribute(uv, 2));
  geometry.setIndex(new GFX.BufferAttribute(index, 1));

  const V3 = (x = 0, y = 0, z = 0) => new GFX.Vector3(x, y, z);
  const uniforms = {
    uPh: { value: new GFX.Matrix4() }, uK: { value: new GFX.Matrix4() },
    uView: { value: V3() }, uRoad: { value: V3() },
    uPrevView: { value: new GFX.Matrix4() },
    uRes: { value: new GFX.Vector2(1, 1) },
    uA: { value: V3(0, 1, 1) },
    uWin: { value: V3(WINDOW, NEAR, FAR) },
    uWindOff: { value: V3() },
    uCount: { value: V3(count, count, 0) },
    uOpt: { value: V3(500, 40, STREAK) },
    uTruck: { value: V3(10, 0, 1) },
    uHLAt: { value: V3() }, uHLDir: { value: V3(0, 0, 1) }, uHLRight: { value: V3(1, 0, 0) }, uHLHalf: { value: V3(0.95, 0, 0) },
    uTO: { value: V3() }, uTX: { value: V3(1, 0, 0) }, uTY: { value: V3(0, 1, 0) }, uTZ: { value: V3(0, 0, 1) },
    uTint: { value: V3(0.1, 0.3, 0.25) },
  };
  for (let n = 0; n < 12; n++) uniforms.uK.value.elements[n] = K[n];

  const mesh = new GFX.Mesh(geometry, new GFX.ShaderMaterial({
    name: 'blizzard', uniforms, glsl: SNOW_GLSL, wgsl: SNOW_WGSL, side: GFX.DoubleSide, transparent: true, depthWrite: false,
  }));
  mesh.name = 'blizzard';
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;

  /** How many flakes are drawn, a share of them the plume off the blade. */
  const PLUME = 0.12;
  const setCount = (n) => {
    n = Math.max(1000, Math.min(count, Math.round(n)));
    const plume = Math.floor(n * PLUME);
    uniforms.uCount.value.set(n, n - plume, plume);
    geometry.setDrawRange(0, n * 6);
  };
  setCount(count);
  return { mesh, uniforms, count, setCount, get drawn() { return uniforms.uCount.value.x; } };
}

/** Where the window of road the flakes fill is: it scrolls towards you with the distance driven (`s`), wrapping every `WINDOW`. */
export const windowOffset = (s) => (((s - NEAR) % WINDOW) + WINDOW) % WINDOW;

/** How far down the road, relative to the eye, a flake with `place` (0 to 1) in the window is when you are `s` along it. */
export function flakeDepth(place, s) {
  let z = place * WINDOW - windowOffset(s);
  if (z < 0) z += WINDOW;
  return z - NEAR;
}
