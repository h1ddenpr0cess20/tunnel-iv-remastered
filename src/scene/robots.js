import * as GFX from 'madness-engine/gfx';
import { createRobot } from 'madness-engine/people/robot';
import { createSnowShovel } from 'madness-engine/props/snow-shovel';

/**
 * The robots on the road: the engine's robot (a sleek humanoid with resin shell panels over a metal frame), each with the engine's
 * metal snow shovel.
 *
 * The robot is skinned on the CPU, which is a few milliseconds a pose: far too much for a crew of a dozen, every frame. So each
 * movement is posed once, at the start, into a short flip-book: the robot's vertices (and the matrix of its hand, which the
 * shovel follows) for each frame of a digging stroke, a stride and a leap. Every robot on the road then shares those frames,
 * and is only ever a mesh pointed at one of them, a few shovel meshes riding its hand, and a colour.
 *
 * Digging is a real shovelling stroke, held as a person holds a shovel: the shovel down the middle in front of him, the right hand
 * on the D-handle by his hip, the left on the shaft, bent over it with the scoop flat on the snow; then he straightens, lifting it, and
 * swings it round to throw, and comes back to the snow. (The pose is the one the engine's shovel test holds him in.)
 */

/** The shell every robot has: traffic-cone orange resin, and the robot's own trim panels in white. */
export const SHELLS = [{ color: '#ff5e0e', trim: 'white' }];

export const FRAMES = { dig: 28, walk: 16, leap: 12 };

const ease = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const set = (k, name, x, y = 0, z = 0) => { const r = k.bone(name).rot; r[0] = x; r[1] = y; r[2] = z; };

/** How he is bent over the shovel at the bottom of the stroke: the scoop flat on the snow ahead of him. */
const PUSH = { lean: 0.8, knee: 0.9, arm: -1.4, az: -0.45, wrist: 0.9, twist: -0.3 };
/** Straightening up with the scoop off the snow. */
const LIFT = { lean: 0.52, knee: 0.55, arm: -1.45, az: -0.5, wrist: 1.3, twist: -0.1 };
/** And turned to throw it to the side. */
const THROW = { lean: 0.4, knee: 0.5, arm: -1.15, az: -0.25, wrist: 1.15, twist: 0.75 };

/** The stroke: `u` 0 to 1 goes down on the snow, drives forward, lifts, swings round to throw, and comes back. */
export function strokeAt(u) {
  const blend = (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, mix(a[k], b[k], ease(t))]));
  let p;
  if (u < 0.28) p = { ...PUSH, arm: PUSH.arm + 0.12 * Math.sin((u / 0.28) * Math.PI), lean: PUSH.lean - 0.05 * Math.sin((u / 0.28) * Math.PI) };
  else if (u < 0.48) p = blend(PUSH, LIFT, (u - 0.28) / 0.2);
  else if (u < 0.7) p = blend(LIFT, THROW, (u - 0.48) / 0.22);
  else p = blend(THROW, PUSH, (u - 0.7) / 0.3);
  return p;
}

/** The posing of the arms and body at one point of the stroke, for the human's `after` hook. */
function diggingHook(P) {
  return (k) => {
    k.reset();
    k.move('hips', 0, -0.89 * (1 - Math.cos(P.knee)), 0);
    set(k, 'thighL', -P.knee, 0, 0.06); set(k, 'thighR', -P.knee, 0, -0.06);
    set(k, 'shinL', P.knee * 1.6); set(k, 'shinR', P.knee * 1.6);
    set(k, 'chest', P.lean * 0.45);
    set(k, 'neck', -P.lean * 0.3); set(k, 'head', -P.lean * 0.3);
    set(k, 'armR', P.arm, 0, -0.05);
    set(k, 'armL', P.arm, 0, P.az);
    set(k, 'spine', P.lean * 0.55, P.twist);
    set(k, 'foreR', 0, -0.1); set(k, 'foreL', 0, 0.1);
    set(k, 'handR', P.wrist); set(k, 'handL', P.wrist);
  };
}

/** Carrying the shovel by its shaft in the right hand, at his side, its scoop low and forward; the left arm swings. */
const CARRY = { arm: 0.1, az: -0.1, fore: -0.3, wrist: 1.1, grip: 0.85 };
function carryingHook(k) {
  set(k, 'armR', CARRY.arm, 0, CARRY.az); set(k, 'foreR', CARRY.fore); set(k, 'handR', CARRY.wrist);
}

/** One movement baked: each frame's vertices and where the shovel is. */
function bake(bot, shovel, frames, poseAt) {
  const mesh = bot.garment('robot');
  const out = [];
  for (let i = 0; i < frames; i++) {
    poseAt(i / frames, i);
    out.push({
      position: Float32Array.from(mesh.geometry.attributes.position.array),
      normal: Float32Array.from(mesh.geometry.attributes.normal.array),
      shovel: Float32Array.from(shovel.group.matrix.elements),
    });
  }
  return out;
}

/** A family of frames as geometries that share everything but the positions and normals. */
function family(bot, shovel, baked, turn) {
  const source = bot.garment('robot').geometry;
  const frames = baked.map((f) => {
    const g = new GFX.BufferGeometry();
    g.setAttribute('position', new GFX.BufferAttribute(f.position, 3));
    g.setAttribute('normal', new GFX.BufferAttribute(f.normal, 3));
    g.setAttribute('uv', source.attributes.uv);
    g.setAttribute('color', source.attributes.color);
    g.setIndex(source.index);
    for (const grp of source.groups) g.addGroup(grp.start, grp.count, grp.materialIndex);
    return g;
  });
  return { frames, hands: baked.map((f) => f.shovel), turn, count: frames.length };
}

/**
 * Builds the library: poses and bakes everything (about a second), and gives out robots.
 *   `robot(kind, tint)`: a robot view `{ group, set(frame, dodge) , dispose }` for 'dig', 'walk' or 'leap'.
 */
export function createRobots() {
  // One robot to pose for each way of holding the shovel (the digging one leads with the left hand), and one of each shell for its materials.
  const poser = (hand) => {
    const bot = createRobot(GFX, { detail: 0.3 });
    const shovel = createSnowShovel(GFX);
    return { bot, shovel, hold: (grip) => { bot.release('R'); bot.release('L'); bot.hold(shovel, { hand, grip }); } };
  };

  const digger = poser('L');
  digger.hold(0.62);
  digger.shovel.setTurn(-Math.PI / 2);
  const dig = family(digger.bot, digger.shovel, bake(digger.bot, digger.shovel, FRAMES.dig, (u) => {
    digger.bot.setStyle({ attack: 'chop', after: diggingHook(strokeAt(u)) });
    digger.bot.pose({ clip: 'attack', t: 0.5, time: 0.5 });
  }), -Math.PI / 2);

  const walker = poser('R');
  walker.hold(CARRY.grip);
  walker.bot.setStyle({ after: carryingHook });
  const walk = family(walker.bot, walker.shovel, bake(walker.bot, walker.shovel, FRAMES.walk, (u) => {
    walker.bot.pose({ clip: 'walk', t: u, time: u });
  }), 0);
  const leap = family(walker.bot, walker.shovel, bake(walker.bot, walker.shovel, FRAMES.leap, (u) => {
    walker.bot.pose({ clip: 'leap', t: u, time: u });
  }), 0);

  // The materials, a set for each shell.
  const materials = SHELLS.map((shell) => createRobot(GFX, { detail: 0.3, ...shell, accent: '#39d0ff' }).garment('robot').material);

  // The shovel every robot carries: its meshes are shared, so a robot's own are only pointers.
  const proto = createSnowShovel(GFX);
  const parts = proto.tool.children.filter((c) => c.geometry && c.visible !== false);

  const families = { dig, walk, leap };
  function robot(kind, tint = 0) {
    const fam = families[kind];
    const group = new GFX.Group();
    group.name = `robot ${kind}`;
    const body = new GFX.Mesh(fam.frames[0], materials[tint % materials.length]);
    body.name = 'robot';
    body.frustumCulled = false;
    body.castShadow = false;
    group.add(body);
    const holder = new GFX.Group();
    holder.name = 'shovel';
    holder.matrixAutoUpdate = false;
    const tool = new GFX.Group();
    tool.rotation.y = fam.turn;
    for (const p of parts) {
      const m = new GFX.Mesh(p.geometry, p.material);
      m.frustumCulled = false;
      tool.add(m);
    }
    holder.add(tool);
    group.add(holder);
    let at = -1;
    return {
      group, kind, frames: fam.count,
      /** Shows frame `i` (an integer, wrapped) of this movement. */
      set(i) {
        i = ((Math.floor(i) % fam.count) + fam.count) % fam.count;
        if (i === at) return;
        at = i;
        body.geometry = fam.frames[i];
        holder.matrix.fromArray(fam.hands[i]);
        holder.matrixWorldNeedsUpdate = true;
      },
      setTint(t) { body.material = materials[t % materials.length]; },
    };
  }
  return { robot, FRAMES, families, materials };
}
