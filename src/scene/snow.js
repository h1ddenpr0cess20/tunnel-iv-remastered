import { SNOW_GLSL, SNOW_WGSL } from './shaders.js';

/**
 * The blizzard: `count` flakes, each four vertices (its seed, which corner, two more random numbers) that the
 * vertex shader puts in a box round you, carries on the wind, and stretches along the way it moves past you.
 * Nothing is moved on the CPU, so there can be tens of thousands.
 */
export function createSnow(GFX, count = 40000) {
  const position = new Float32Array(count * 4 * 3), normal = new Float32Array(count * 4 * 3), uv = new Float32Array(count * 4 * 2);
  const index = new Uint32Array(count * 6);
  let seed = 12345;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let f = 0; f < count; f++) {
    const sx = rnd(), sy = rnd(), sz = rnd(), r0 = rnd(), r1 = rnd();
    for (let c = 0; c < 4; c++) {
      const v = f * 4 + c;
      position.set([sx, sy, sz], v * 3);
      normal.set([c & 1 ? 1 : -1, c & 2 ? 1 : 0, 0], v * 3);
      uv.set([r0, r1], v * 2);
    }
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
    uTime: { value: V3(0, 1.1, 1) },
    uWind: { value: V3() }, uDrift: { value: V3() }, uCamVel: { value: V3() },
    uBox: { value: V3(34, 14, 48) }, uAhead: { value: V3() },
    uPixel: { value: V3(0.002, 0.025, 1.3) },
    uHL0: { value: V3() }, uHLDir: { value: V3(0, 0, 1) }, uHL: { value: V3(3.2, 0.93, 0) },
    uTint: { value: V3(0.1, 0.3, 0.25) },
  };
  const mesh = new GFX.Mesh(geometry, new GFX.ShaderMaterial({
    name: 'blizzard', uniforms, glsl: SNOW_GLSL, wgsl: SNOW_WGSL, side: GFX.DoubleSide, transparent: true, depthWrite: false,
  }));
  mesh.name = 'blizzard';
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return { mesh, uniforms, count, setDensity(k) { uniforms.uTime.value.z = Math.min(1, Math.max(0, k)); } };
}
