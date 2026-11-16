import { SKY_GLSL, SKY_WGSL } from './shaders.js';

/**
 * The night sky and the aurora over it: a dome that follows the camera, drawn by shaders of its own (shaders.js), the
 * same picture in GLSL and WGSL. `update(t, strength)` moves the aurora on and sets how bright it is; `light` is
 * the colour the sky lights the snow and everything else with, which follows it.
 */
export function createSky(GFX) {
  const uniforms = {
    uTime: { value: new GFX.Vector3(0, 1, 0) },
    uHorizon: { value: new GFX.Vector3(0.008, 0.028, 0.04) },
    uZenith: { value: new GFX.Vector3(0.004, 0.012, 0.035) },
    uExposure: { value: new GFX.Vector3(1.15, 1, 0) },
  };
  const mesh = new GFX.Mesh(new GFX.SphereGeometry(500, 64, 32), new GFX.ShaderMaterial({
    name: 'aurora-sky', uniforms, glsl: SKY_GLSL, wgsl: SKY_WGSL, side: GFX.BackSide, depthWrite: false,
  }));
  mesh.name = 'aurora-sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    mesh.position.copy(camera.position);
    mesh.updateMatrixWorld();
  };

  // What the aurora does over the night: it swells and fades, and its colour drifts from green towards violet.
  const light = { sky: new GFX.Color('#2c8f72'), ground: new GFX.Color('#5d6c8c'), strength: 1 };
  return {
    mesh, uniforms, light,
    update(t, quiet = 1) {
      const swell = 0.78 + 0.22 * Math.sin(t * 0.07) + 0.12 * Math.sin(t * 0.19 + 1.3);
      const strength = swell * quiet;
      const shift = 0.5 + 0.5 * Math.sin(t * 0.031 + 0.6);
      uniforms.uTime.value.set(t, strength, shift);
      // Green when it is bright, violet when it shifts.
      light.sky.setRGB(0.08 + 0.1 * shift, 0.32 + 0.12 * strength - 0.08 * shift, 0.26 + 0.14 * shift);
      light.strength = strength;
    },
  };
}
