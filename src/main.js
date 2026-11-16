import './styles.css';
import { createWorld } from './scene/world.js';
import { createThings } from './scene/things.js';
import { createWindscreen } from './scene/windscreen.js';
import { createGame } from './game.js';
import { createHud } from './hud.js';
import { bindInput } from './input.js';
import { Sound, store } from './sound.js';

const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
const params = new URLSearchParams(location.search);
let particles = Number(params.get('particles')) || (coarse ? 30000 : 60000);

const hud = createHud(store);
hud.sound(Sound.muted);
let overAt = 0;
let input = null;

const game = createGame({
  start: () => { hud.start(); Sound.start(); },
  pause: p => { hud.pause(p); Sound.suspend(p); },
  die: kind => { hud.die(); Sound.crash(kind); },
  over: (kind, m) => { overAt = performance.now(); hud.over(kind, m); },
  nearMiss: (side, k) => {
    Sound.nearMiss(side, k);
    game.S.shake = Math.max(game.S.shake, 0.3 * k);
  },
  horn: n => { Sound.horn(); if (n) Sound.servos(n); },
  plow: k => Sound.plow(k),
  scrape: k => Sound.scrape(k),
  leap: () => Sound.leap(),
  wipe: () => Sound.wipe(),
  approach: kind => hud.approach(kind, input?.touch),
  progress: m => { if (hud.progress(m)) Sound.chime(); },
});
const S = game.S;

function primary() {
  Sound.init();
  if (S.mode === 'title') game.start();
  else if (S.mode === 'over') { if (performance.now() - overAt > 450) game.start(); }
  else if (S.paused) game.setPaused(false);
  else game.horn();
}
function toggleMute() {
  Sound.init();
  Sound.setMuted(!Sound.muted);
  hud.sound(Sound.muted);
}

input = bindInput({
  primary,
  steer: v => { S.steer = v; },
  nudge: (dx, dy) => game.nudge(dx, dy),
  pause: () => game.setPaused(!S.paused),
  mute: toggleMute,
});
hud.buttons.sound.addEventListener('click', toggleMute);
hud.buttons.pause.addEventListener('click', () => game.setPaused(!S.paused));
document.addEventListener('visibilitychange', () => { if (document.hidden) game.setPaused(true); });
window.addEventListener('blur', () => game.setPaused(true));

async function boot() {
  let world;
  try {
    world = await createWorld(document.getElementById('tunnel'), { particles, reduceMotion });
  } catch (err) {
    hud.error(err.message);
    console.error(err);
    return;
  }
  document.documentElement.dataset.renderer = world.stage.renderer.isWebGPU ? 'webgpu' : 'webgl';
  const things = createThings(world.scene, { reduceMotion });
  const screen = createWindscreen(document.getElementById('cab'), document.getElementById('glass'), { reduceMotion });
  let start = null, meters = 0, slow = 0, frames = 0;
  world.stage.run((dtRaw) => {
    const now = performance.now();
    start ??= now;
    const t = (now - start) / 1000;
    const dt = Math.min(0.05, dtRaw);
    game.update(dt);
    if (S.mode !== 'title') meters = game.meters();
    const frame = world.update(game, t, S.paused ? 0 : dt, { gain: Math.min(1, t / 1.5) });
    things.update(frame.parts, S.paused ? 0 : dt, { lights: frame.lights, T: S.T, S, F: frame.F });
    screen.update(S, S.paused ? 0 : dt, t);
    if (!S.paused) Sound.update(dt, S.speed, S.load, S.mode);
    // If frames run slow, thin the snow out until they don't.
    if (!params.get('particles') && !document.hidden && dt > 0) {
      frames++;
      if (dt > 1 / 40) slow++;
      if (frames >= 90) {
        if (slow > 45) world.snow.setDensity(world.snow.uniforms.uTime.value.z * 0.8);
        frames = 0; slow = 0;
      }
    }
  });
  window.__world = world;
  window.__things = things;
}

boot();

// Hooks for automated checks.
window.__road = game;
window.__sound = Sound;
