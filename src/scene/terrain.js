import { RINGS } from '../constants.js';
import { K, ROAD_W, NEAR, FAR, phases } from '../constants.js';
import { ROAD_GLSL, ROAD_WGSL } from './shaders.js';

const COLS = 112;

/**
 * The road, its banks and the country either side: one grid, made up into a landscape by the vertex shader (shaders.js)
 * from the road's own waves, so it bends and rises as the road does, and goes on in front of you for ever.
 * `update` hands the shaders where you are on the road, the light and the haze.
 */
export function createTerrain(GFX, { far = FAR + 40, reach = 95 } = {}) {
  const rings = RINGS + 40;
  const position = new Float32Array((COLS + 1) * (rings + 1) * 3);
  for (let r = 0; r <= rings; r++) for (let c = 0; c <= COLS; c++) {
    const o = (r * (COLS + 1) + c) * 3;
    position[o] = c / COLS; position[o + 1] = r / rings; position[o + 2] = 0;
  }
  const index = new Uint32Array(rings * COLS * 6);
  let i = 0;
  for (let r = 0; r < rings; r++) for (let c = 0; c < COLS; c++) {
    const a = r * (COLS + 1) + c, b = a + 1, d = a + COLS + 1, e = d + 1;
    index[i++] = a; index[i++] = d; index[i++] = b; index[i++] = b; index[i++] = d; index[i++] = e;
  }
  const geometry = new GFX.BufferGeometry();
  geometry.setAttribute('position', new GFX.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new GFX.BufferAttribute(new Float32Array(position.length), 3));
  geometry.setAttribute('uv', new GFX.BufferAttribute(new Float32Array((COLS + 1) * (rings + 1) * 2), 2));
  geometry.setIndex(new GFX.BufferAttribute(index, 1));

  const V3 = (x = 0, y = 0, z = 0) => new GFX.Vector3(x, y, z);
  const uniforms = {
    uPh: { value: new GFX.Matrix4() },
    uK: { value: new GFX.Matrix4() },
    uView: { value: V3(NEAR, far, reach) },
    uRoad: { value: V3(ROAD_W, 0, 0) },
    uFog: { value: V3(0.02, 0.06, 0.08) },
    uFogK: { value: V3(0.011, 6, 0) },
    uSkyAmb: { value: V3(0.1, 0.3, 0.26) },
    uGroundAmb: { value: V3(0.06, 0.08, 0.13) },
    uHL0: { value: V3() }, uHL1: { value: V3() }, uHLDir: { value: V3(0, 0, 1) },
    uHL: { value: V3(3.2, 0.93, 0) },
    uTail: { value: new GFX.Matrix4() }, uAmber: { value: new GFX.Matrix4() },
    uTime: { value: V3() },
  };
  for (let n = 0; n < 12; n++) uniforms.uK.value.elements[n] = K[n];

  const mesh = new GFX.Mesh(geometry, new GFX.ShaderMaterial({
    name: 'highway', uniforms, glsl: ROAD_GLSL, wgsl: ROAD_WGSL, side: GFX.DoubleSide,
  }));
  mesh.name = 'highway';
  mesh.frustumCulled = false;

  const ph = new Float64Array(12);
  return {
    mesh, uniforms,
    /** `s` is how far along the road you are; the rest is the light: see the shaders' uniforms. */
    update(s, t) {
      phases(s, ph);
      for (let n = 0; n < 12; n++) uniforms.uPh.value.elements[n] = ph[n];
      uniforms.uRoad.value.z = ((s % 2048) + 2048) % 2048;
      uniforms.uTime.value.x = t;
    },
  };
}
