import * as GFX from 'madness-engine/gfx';
import { createStage } from 'madness-engine/stage';
import { FAR, STREAK } from '../constants.js';
import { HEADLIGHTS } from '../game.js';
import { createSky } from './sky.js';
import { createTerrain } from './terrain.js';
import { createSnow, windowOffset } from './snow.js';

/** The game's x runs the other way from the engine's (its +x is the screen's right), so every point is mirrored on the way in. */
export const mirror = (p) => [-p[0], p[1], p[2]];
/** And a turn: a reflection across x keeps a quaternion's x and w and flips its y and z. */
export const mirrorQ = (q) => [q[0], -q[1], -q[2], q[3]];

/** How thick the storm is: what is this far off is 1 − 1/e of the way into it. About thirty metres. */
const FOG_DENSITY = 0.034;

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

/**
 * What a shiny thing reflects: a night sky with the aurora across it over a white world. An equirectangular canvas for the
 * stage's `setRoom`: the paint of a car and the metal of a shovel pick the light up from it.
 */
function paintNightRoom() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  // The storm all round: pale haze, a little lighter at the horizon, with the aurora a faint green wash high up.
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#4d6670'); sky.addColorStop(0.55, '#7f9aa3'); sky.addColorStop(1, '#a9bec6');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 6; i++) {
    const x = (i / 6) * 1024 + 40, w = 150 + (i * 53) % 90;
    const band = g.createLinearGradient(x, 30, x + w, 200);
    band.addColorStop(0, 'rgba(120,150,230,0)'); band.addColorStop(0.5, 'rgba(120,255,200,0.22)'); band.addColorStop(1, 'rgba(120,230,200,0)');
    g.fillStyle = band; g.fillRect(x, 20, w, 200);
  }
  // The snow underfoot, bright.
  const ground = g.createLinearGradient(0, 256, 0, 512);
  ground.addColorStop(0, '#b9cad2'); ground.addColorStop(0.4, '#a4b6c2'); ground.addColorStop(1, '#8798a8');
  g.fillStyle = ground; g.fillRect(0, 256, 1024, 256);
  return c;
}

/**
 * The scene the game is drawn in: the engine's stage with a night sky and the aurora across it, the highway, the
 * blizzard, and the lights. `update(game, t, dt)` puts the camera where the driver's eyes are and the lights and
 * shaders where they should be for this frame. Things on the road are added to `stage.scene` by `things.js`.
 */
export async function createWorld(host, { particles = 40000, reduceMotion = false } = {}) {
  const stage = await createStage(host, {
    backdrop: '#03050c', room: paintNightRoom(), shadows: false, pixelRatio: 2, label: 'neverending-tunnel-iv',
    lights: {
      hemisphere: { sky: '#2c8f72', ground: '#5d6c8c', intensity: 1.1 },
      key: { color: '#9aa6ff', intensity: 0.35, from: new GFX.Vector3(-0.4, 0.8, -0.3).normalize() },
      fill: null,
    },
    depth: { far: 620 },
  });
  const { scene, camera } = stage;
  const sky = createSky(GFX);
  scene.fog = new GFX.FogExp2('#4a6670', FOG_DENSITY);
  const terrain = createTerrain(GFX);
  const snow = createSnow(GFX, particles);
  scene.add(sky.mesh, terrain.mesh, snow.mesh);

  // The headlights light what the road shader does not: the robots and cars ahead of you.
  const headlights = [0, 1].map(() => {
    const light = new GFX.PointLight(0xfff2d8, 0, 38, 1.6);
    scene.add(light);
    return light;
  });

  const view = { fov: 60, aspect: 1 };
  const state = { eye: [0, 2.5, 0], target: [0, 1, 10], up: [0, 1, 0], was: { eye: [0, 2.5, 0], target: [0, 1, 10], up: [0, 1, 0] } };
  stage.look = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    const aspect = w / h;
    // As the game always had it: a tall screen sees as much across as a wide one.
    const tanY = Math.min(1.1, Math.max(0.62, 0.6 / aspect));
    camera.aspect = aspect;
    camera.fov = (2 * Math.atan(tanY) * 180) / Math.PI;
    camera.near = 0.05;
    camera.far = 620;
    camera.updateProjectionMatrix();
    camera.up.set(...state.up);
    camera.position.set(...state.eye);
    camera.lookAt(...state.target);
    camera.updateMatrixWorld();
    view.fov = camera.fov; view.aspect = aspect;
  };

  let windAcc = 0;
  const prevCam = new GFX.PerspectiveCamera(60, 1, 0.05, 620);
  // The snow is drawn in screen space, from where each flake is to where it was a moment ago as the camera then saw it: it needs that
  // camera's view and projection, and the size of the screen, which are only settled as the frame is drawn.
  snow.mesh.onBeforeRender = (renderer, scene2, cam) => {
    const su = snow.uniforms, w = renderer.domElement.width, h = renderer.domElement.height;
    su.uRes.value.set(w, h);
    su.uA.value.y = w / Math.max(1, host.clientWidth);
    su.uOpt.value.set(h / 2 / Math.tan((cam.fov * Math.PI) / 360), h * 0.03, STREAK);
    prevCam.fov = cam.fov; prevCam.aspect = cam.aspect; prevCam.near = cam.near; prevCam.far = cam.far;
    prevCam.updateProjectionMatrix();
    prevCam.up.set(...state.was.up);
    prevCam.position.set(...state.was.eye);
    prevCam.lookAt(...state.was.target);
    prevCam.updateMatrixWorld();
    // (Only the view: the projection is whichever the backend draws with, WebGPU's flipped one included, and both ends of a streak must use it.)
    su.uPrevView.value.copy(prevCam.matrixWorldInverse);
  };
  const hlAt = (F, p) => add(F.o, add(add(scale(F.fx, p[0]), scale(F.fy, p[1])), scale(F.fz, p[2])));
  const lampMatrix = (m, lamps) => {
    const e = m.elements;
    e.fill(0);
    lamps.slice(0, 4).forEach((l, i) => { const p = mirror(l.pos); e[i * 4] = p[0]; e[i * 4 + 1] = p[1]; e[i * 4 + 2] = p[2]; e[i * 4 + 3] = l.k; });
  };

  return {
    stage, scene, camera, sky, terrain, snow, view, headlights,
    /**
     * One frame: the camera from the game, the lights, the sky's and the road's uniforms. `dt` is 0 while paused.
     */
    update(game, t, dt, { gain = 1, density = 1 } = {}) {
      const S = game.S;
      const cam = game.camera(reduceMotion);
      const { now } = cam;
      state.eye = mirror(now.eye); state.target = mirror(now.target); state.up = mirror(now.up);
      const F = cam.truck;
      sky.update(t, gain);

      // The lights: where your headlights are, in the engine's frame.
      const hlOn = S.mode === 'over' ? 0.6 : 1;
      const L = [-1, 1].map((side) => mirror(hlAt(F, [HEADLIGHTS.at[0] + side * HEADLIGHTS.spread, HEADLIGHTS.at[1], HEADLIGHTS.at[2]])));
      const hlDir = hlAt({ o: [0, 0, 0], fx: F.fx, fy: F.fy, fz: F.fz }, HEADLIGHTS.dir);
      const dir = mirror(hlDir);
      terrain.update(S.s, t);
      const U = terrain.uniforms;
      U.uHL0.value.set(...L[0]); U.uHL1.value.set(...L[1]); U.uHLDir.value.set(...dir);
      U.uHL.value.x = 3.2 * hlOn * gain;
      U.uSkyAmb.value.set(0.2 + sky.light.sky.r * 0.5, 0.29 + sky.light.sky.g * 0.35, 0.31 + sky.light.sky.b * 0.3);
      U.uGroundAmb.value.set(0.1, 0.13, 0.18);
      // The storm: a thick haze, lit from within by the aurora, that the road, the banks and everything on them fade into.
      const g = sky.light.strength;
      const fog = [0.3 + 0.03 * g, 0.4 + 0.06 * g, 0.45 + 0.03 * g];
      U.uFog.value.set(...fog);
      U.uFogK.value.set(FOG_DENSITY, 2, 0);
      sky.uniforms.uHorizon.value.set(...fog);
      // (What the engine draws is not tone-mapped as the road is, so its fog is the same colour as it comes out.)
      scene.fog.color.setRGB(...fog.map((c) => c / (1 + 0.18 * c)));
      scene.fog.density = FOG_DENSITY;

      // Lamps: the nearest tail lights and amber markers ahead.
      const parts = game.parts();
      const lamps = parts.lamps.filter((l) => !l.reflector && l.pos[2] > 0.5 && l.pos[2] < FAR + 20 && l.k > 0.02).sort((a, b) => a.pos[2] - b.pos[2]);
      lampMatrix(U.uTail.value, lamps.filter((l) => l.tail));
      lampMatrix(U.uAmber.value, lamps.filter((l) => !l.tail));

      // The weather: the original's blizzard and the plume off your blade (shaders.js), in game space.
      const step = S.paused ? 0 : dt;
      const windV = reduceMotion ? 1.5 : 4 + 3 * Math.sin(S.T * 0.11) + 1.5 * Math.sin(S.T * 0.37 + 1);
      windAcc = (windAcc + windV * step) % 26000;
      const su = snow.uniforms;
      su.uPh.value.copy(U.uPh.value);
      su.uA.value.x = S.T % 3600;
      su.uA.value.z = gain;
      su.uWindOff.value.set(windowOffset(S.s), windAcc, windAcc - windV * STREAK);
      su.uTruck.value.set(S.speed, S.load, hlOn);
      su.uHLAt.value.set(...hlAt(F, HEADLIGHTS.at));
      su.uHLDir.value.set(...hlDir);
      su.uHLRight.value.set(...F.fx);
      // The amber beacon going round, as the original had it: it lights the flakes near the cab.
      const beacon = Math.pow(Math.max(0, Math.sin(S.T * Math.PI * 2 * 0.9)), 6);
      su.uHLHalf.value.set(HEADLIGHTS.spread, beacon, 0);
      su.uTO.value.set(...F.o); su.uTX.value.set(...F.fx); su.uTY.value.set(...F.fy); su.uTZ.value.set(...F.fz);
      su.uTint.value.set(sky.light.sky.r, sky.light.sky.g, sky.light.sky.b);
      state.was = { eye: mirror(cam.was.eye), target: mirror(cam.was.target), up: mirror(cam.was.up) };

      // The engine's lights, for what is lit by them: the sky's colour, the moon-like key, the headlamps ahead.
      // (Cool and fairly neutral: the aurora tints it, but orange paint has to stay orange under it.)
      stage.hemi.color.setRGB(0.52 + sky.light.sky.r * 0.5, 0.58 + sky.light.sky.g * 0.25, 0.66 + sky.light.sky.b * 0.2);
      stage.hemi.groundColor.setRGB(0.2, 0.23, 0.3);
      stage.hemi.intensity = 0.42 + 0.12 * sky.light.strength;
      headlights.forEach((light, i) => {
        const p = [L[i][0] + dir[0] * 9, L[i][1] - 0.3 + dir[1] * 9, L[i][2] + dir[2] * 9];
        light.position.set(...p);
        light.intensity = 95 * hlOn * gain;
      });
      stage.target.set(...state.eye);
      return { F, view, parts, lights: { at: L, dir } };
    },
  };
}
