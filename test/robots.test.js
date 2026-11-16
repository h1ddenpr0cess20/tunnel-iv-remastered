import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createRobots, FRAMES, SHELLS, strokeAt } from '../src/scene/robots.js';

const lib = createRobots();

test('every robot is traffic-cone orange with the robot\'s own trim in white', () => {
  assert.equal(SHELLS.length, 1);
  const [shell, trim] = lib.materials[0];
  assert.equal(shell.name, 'robot shell');
  assert.equal(trim.name, 'robot resin trim');
  assert.equal(`#${shell.color.getHexString()}`, '#ff5e0e');
  assert.equal(`#${trim.color.getHexString()}`, '#e9e9ec', 'the engine\'s white resin');
});

test('the strokes are baked once: a flip-book of the same 19k-vertex robot, each frame with its own pose and its shovel at its hand', () => {
  for (const [name, count] of [['dig', FRAMES.dig], ['walk', FRAMES.walk], ['leap', FRAMES.leap]]) {
    const family = lib.families[name];
    assert.equal(family.count, count);
    const [a, b] = [family.frames[0], family.frames[Math.floor(count / 2)]];
    assert.equal(a.attributes.position.count, 19219, 'the engine robot');
    assert.notEqual(a.attributes.position.array[1000], b.attributes.position.array[1000] + 1e9);
    assert.ok(a.attributes.position.array.some((v, i) => v !== b.attributes.position.array[i]), `${name}: the frames differ`);
    assert.equal(a.attributes.uv, b.attributes.uv, 'and share the rest');
    assert.equal(a.index, b.index);
    assert.ok(family.hands.every((m) => m.length === 16 && m.every(Number.isFinite)), `${name}: the shovel's matrix is there for every frame`);
  }
});

test('a robot is a mesh pointed at a frame, with the shovel riding its hand', () => {
  const r = lib.robot('dig', 0);
  assert.equal(r.frames, FRAMES.dig);
  r.set(5);
  const body = r.group.children[0];
  assert.equal(body.geometry, lib.families.dig.frames[5]);
  r.set(5 + FRAMES.dig);
  assert.equal(body.geometry, lib.families.dig.frames[5], 'frames wrap');
  const holder = r.group.children[1];
  assert.deepEqual([...holder.matrix.elements], [...lib.families.dig.hands[5]]);
  // The shovel's meshes are shared: a robot's own are only pointers.
  const another = lib.robot('dig', 0);
  assert.equal(another.group.children[1].children[0].children[0].geometry, holder.children[0].children[0].geometry);
});

test('the stroke goes down on the snow, lifts, swings round to throw, and comes back to the snow', () => {
  const down = strokeAt(0.1), lift = strokeAt(0.48), throwing = strokeAt(0.7), back = strokeAt(0.999);
  assert.ok(down.lean > lift.lean && lift.lean > throwing.lean, 'he straightens as he lifts');
  assert.ok(throwing.twist > 0.5 && down.twist < 0, 'and turns to throw');
  assert.ok(Math.abs(back.lean - strokeAt(0).lean) < 0.08 && Math.abs(back.twist - strokeAt(0).twist) < 0.1, 'and is back where he began');
});
