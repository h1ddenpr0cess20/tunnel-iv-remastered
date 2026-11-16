import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createGame, lightLeft, HEADLIGHTS } from '../src/game.js';
import { MESH } from '../src/meshes.js';
import { ROAD_W, X_MAX, bankH, pathXY } from '../src/constants.js';

const KNOWN = new Set(Object.values(MESH));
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

test('the plow rolls out and drives a few minutes of road with every kind of thing on it, and nothing it draws is broken', () => {
  const { game, seen, log, best } = drive(300);
  assert.ok(best > 400, `it got somewhere (${best.toFixed(0)} m at best)`);
  const kinds = new Set([...seen.values()].map((p) => p.kind).filter(Boolean));
  for (const kind of ['robot', 'car', 'crew', 'walker', 'buried', 'jackknife', 'drift', 'tire', 'leaper']) assert.ok(kinds.has(kind), `${kind} turned up`);
  const meshes = new Set([...seen.values()].map((p) => p.mesh));
  for (const mesh of meshes) assert.ok(KNOWN.has(mesh), `${mesh} is a model the scene has`);
  for (const mesh of [MESH.ROBOT_DIG, MESH.ROBOT_WALK, MESH.CAR, MESH.FREIGHTER, MESH.MOUND, MESH.TIRE, MESH.POST, MESH.BLADE]) assert.ok(meshes.has(mesh), `${mesh} was drawn`);
  for (const p of seen.values()) {
    assert.ok(p.pos.every(Number.isFinite) && p.q.every(Number.isFinite) && p.scl.every(Number.isFinite), `${p.id} has finite numbers`);
    if (p.phase !== undefined) assert.ok(p.phase >= 0 && p.phase <= 1, `${p.id}'s phase is a fraction`);
  }
  assert.ok(log.some(([name]) => name === 'horn' || name === 'start'), 'the game told the sound what happened');
});

test('a thing is drawn once: each part has an id of its own', () => {
  const { game } = drive(40);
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
