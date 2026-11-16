import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NEAR, WINDOW, FAR } from '../src/constants.js';
import { flakeDepth, windowOffset } from '../src/scene/snow.js';

test('the flakes fill a window of road ahead of you, from just behind the eye to the edge of what you can see', () => {
  assert.equal(WINDOW, FAR + NEAR);
  for (const s of [0, 3.3, 1000, 123456.78, -50]) {
    assert.ok(windowOffset(s) >= 0 && windowOffset(s) < WINDOW);
    for (const place of [0, 0.01, 0.5, 0.999]) {
      const z = flakeDepth(place, s);
      assert.ok(z >= -NEAR - 1e-9 && z < FAR + 1e-9, `a flake is ${z.toFixed(1)} m ahead`);
    }
  }
});

test('you drive through them: go 10 m down the road and every flake is 10 m nearer', () => {
  for (const place of [0.13, 0.5, 0.87]) {
    const before = flakeDepth(place, 1000), after = flakeDepth(place, 1010);
    // (Where it has gone out behind the eye it comes round again at the far end of the window.)
    const moved = (((before - after) % WINDOW) + WINDOW) % WINDOW;
    assert.ok(Math.abs(moved - 10) < 1e-9, `${place}: ${moved}`);
  }
});

test('the window wraps seamlessly: a whole window further on, the flakes are where they were', () => {
  for (const place of [0.2, 0.7]) assert.ok(Math.abs(flakeDepth(place, 500) - flakeDepth(place, 500 + WINDOW)) < 1e-9);
});
