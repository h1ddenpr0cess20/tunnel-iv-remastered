// What a part of a thing on the road is drawn as. The game says which (and where, and how it is moving); the
// scene (src/scene/things.js) knows the models: the engine's robot with its shovel, its electric car and
// freighter, a tire, a heap of snow, a reflector post, and your plow's blade.
export const MESH = Object.freeze({
  ROBOT_DIG: 'robot-dig',     // bent over a shovel, digging (its phase 0..1 is the stroke)
  ROBOT_WALK: 'robot-walk',   // walking with the shovel in one hand (phase: the stride)
  ROBOT_LEAP: 'robot-leap',   // in the air, the shovel in hand (phase: how far across)
  CAR: 'car',                 // the engine's electric car
  FREIGHTER: 'freighter',     // the engine's electric freighter
  TIRE: 'tire',
  MOUND: 'mound',             // a heap of snow
  POST: 'post',               // a reflector post at the road's edge
  BLADE: 'blade',             // your plow's blade (its frame is your truck's)
  ROD: 'rod',                 // a marker rod on the end of it
  ROLL: 'roll',               // the snow rolling off it
});

/** How far the blade is turned (radians), its right end trailing. */
export const BLADE_YAW = 0.26;
