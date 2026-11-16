import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createGame, lightLeft, HEADLIGHTS } from '../src/game.js';
import { MESH } from '../src/meshes.js';
import { ROAD_W, X_MAX, bankH, pathXY } from '../src/constants.js';

const KNOWN = new Set(Object.values(MESH));

/** The game rolls dice for what turns up and where; a seeded roll makes the same road every run. */
function seeded(seed, run) {
  const real = Math.random;
  let a = seed >>> 0;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { return run(); } finally { Math.random = real; }
}
const noEvents = () => {
  const log = [];
  const events = new Proxy({}, { get: (_, name) => (...args) => { log.push([name, ...args]); } });
  return { events, log };
};

/**
 * The game, rolled out and driven down the road by its own planner (the way through it works out) for `seconds`; rolled out
 * again after a crash, as a player would.
 */
function drive(seconds, { dt = 1 / 30 } = {}) {
  const { events, log } = noEvents();
  const game = createGame(events);
  game.start();
  const seen = new Map();
  let crashes = 0, best = 0;
  for (let t = 0; t < seconds; t += dt) {
    // Steer for where the planner says to be a moment from now.
    const path = game.passable(true);
    const want = path && path.length ? path[Math.min(path.length - 1, 2)] : 0;
    game.S.steer = [Math.max(-1, Math.min(1, (want - game.S.x) * 3)), 0];
    game.update(dt);
    if (game.S.mode === 'over') { crashes++; best = Math.max(best, game.meters()); game.start(); }
    else if (game.S.mode === 'run') for (const p of game.parts()) seen.set(p.id, p);
  }
  return { game, log, seen, crashes, best: Math.max(best, game.meters()) };
}

test('the plow rolls out and drives a few minutes of road, and nothing it draws is broken', () => {
  const { game, seen, log, best } = seeded(7, () => drive(300));
  assert.ok(best > 100, `it got somewhere (${best.toFixed(0)} m at best)`);
  assert.ok(seen.size > 30, 'and passed things on the way');
  for (const p of seen.values()) {
    assert.ok(KNOWN.has(p.mesh), `${p.mesh} is a model the scene has`);
    assert.ok(p.pos.every(Number.isFinite) && p.q.every(Number.isFinite) && p.scl.every(Number.isFinite), `${p.id} has finite numbers`);
    if (p.phase !== undefined) assert.ok(p.phase >= 0 && p.phase <= 1, `${p.id}'s phase is a fraction`);
  }
  assert.ok(log.some(([name]) => name === 'start'), 'the game told the sound what happened');
  assert.ok(game.S.s > 0);
});

test('every kind of thing on the road is drawn with a model the scene has, as a robot, a vehicle, snow or a tire', () => {
  const { events } = noEvents();
  const game = createGame(events);
  game.start();
  const T = game.things, z = game.S.s;
  const made = [
    ['robot', T.robot(z + 20, 1)], ['crew', null], ['walker', T.walker(z + 22, -3, 1)], ['leaper', T.leaper(z + 24)],
    ['car', T.car(z + 26, 0)], ['spin', T.spinner(z + 28)], ['buried', T.buried(z + 30, 3)], ['drift', T.drift(z + 32, 0)],
    ['tire', T.looseTire(z + 34, 0)], ['jackknife', T.jackknife(z + 40, 0.2)], ['freighter', T.car(z + 50, 3.6, { model: 'freighter' })],
  ];
  T.crew(z + 60, 0.2);
  const parts = game.parts();
  const meshes = new Set(parts.map((p) => p.mesh));
  for (const mesh of [MESH.ROBOT_DIG, MESH.ROBOT_WALK, MESH.ROBOT_LEAP, MESH.CAR, MESH.FREIGHTER, MESH.MOUND, MESH.TIRE, MESH.POST, MESH.BLADE, MESH.ROD]) assert.ok(meshes.has(mesh), `${mesh} is drawn`);
  const kinds = new Set(parts.map((p) => p.kind).filter(Boolean));
  for (const [kind] of made) if (kind !== 'crew' && kind !== 'freighter') assert.ok(kinds.has(kind === 'spin' ? 'spin' : kind), `${kind} is drawn`);
  assert.ok(kinds.has('crew'), 'a crew is drawn');
  for (const p of parts) assert.ok(KNOWN.has(p.mesh) && p.pos.every(Number.isFinite), `${p.id}`);
});

test('a thing is drawn once: each part has an id of its own', () => {
  const { game } = seeded(11, () => drive(40));
  const ids = game.parts().map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('the freighter jackknifed across the road leaves a way through, and a car or freighter ahead is where its model stands', () => {
  const { events } = noEvents();
  const game = createGame(events);
  game.start();
  const truck = game.things.jackknife(game.S.s + 40, 0.5);
  assert.equal(truck.parts[0].mesh, MESH.FREIGHTER);
  assert.ok(truck.cols[0].r > 1.2, 'a freighter is more than a car wide');
  assert.ok(game.passable(false, 0.35, 0.4), 'there is a way past it');
  const car = game.things.car(game.S.s + 60, 0, { model: 'freighter' });
  assert.equal(car.parts[0].mesh, MESH.FREIGHTER);
  assert.ok(car.truck && car.vz <= 7 && car.change === null, 'a freighter keeps its lane and crawls');
});

test('the numbers the scene leans on are sane', () => {
  assert.ok(lightLeft(0) === 800 && lightLeft(300) === 400, 'the exit halves every 300 m');
  assert.ok(HEADLIGHTS.spread > 0.5 && HEADLIGHTS.dir[2] > 0.9, 'the headlights point down the road');
  assert.ok(ROAD_W > X_MAX, 'the truck can only get as far as the bank');
  const [x, y] = pathXY(0);
  assert.ok(Number.isFinite(x) && Number.isFinite(y));
  assert.equal(bankH(0, 123), 0, 'the road is bare');
  assert.ok(bankH(ROAD_W + 4, 123) > 1, 'and the banks are heaped');
});
