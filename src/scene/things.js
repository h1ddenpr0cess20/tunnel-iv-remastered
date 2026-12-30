import * as GFX from 'madness-engine/gfx';
import { createElectricCar, createFreighter } from 'madness-classics/vehicles';
import { wheelKit } from 'madness-classics/vehicles/parts';
import { MESH } from '../meshes.js';
import { mirror, mirrorQ } from './world.js';
import { createRobots } from './robots.js';
import { createTruck } from './truck.js';
import { moundGeometry, snowMaterial as makeSnowMaterial } from './shapes.js';

/** The paint the cars and freighters come in, by the `paint` the game gives each. */
export const PAINTS = ['#e9edf0', '#a81c2a', '#1d4cae', '#d9a521', '#23704a', '#2a2d35'];

/** A soft round glow, white in the middle and clear at its edge: the halo a light makes in falling snow. */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,0.65)'); r.addColorStop(0.5, 'rgba(255,255,255,0.14)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new GFX.CanvasTexture(c);
  t.colorSpace = GFX.SRGBColorSpace;
  return t;
}

/** A pool: objects made when first wanted, kept when let go, and given out again. */
class Pool {
  constructor(make) { this.make = make; this.free = new Map(); }
  take(key) {
    const list = this.free.get(key);
    return list?.length ? list.pop() : this.make(key);
  }
  give(key, object) {
    if (!this.free.has(key)) this.free.set(key, []);
    this.free.get(key).push(object);
  }
}

/**
 * Everything on the road, drawn: the engine's robots (with their shovels), electric cars and freighters, a tire, heaps of snow,
 * the reflector posts, and your own plow's blade. The game says what is where each frame (its `parts()`); this keeps a model for each
 * (made once, from a pool), puts it there, and lets it go when it is out of sight behind you.
 */
export function createThings(scene, { reduceMotion = false } = {}) {
  const glow = glowTexture();
  const robots = createRobots();
  const truck = createTruck(GFX, scene);

  const sprite = (color, size) => {
    const m = new GFX.SpriteMaterial({ map: glow, color, transparent: true, depthWrite: false, blending: GFX.AdditiveBlending, opacity: 0 });
    const s = new GFX.Sprite(m);
    s.scale.set(size, size, 1);
    s.renderOrder = 10;
    return s;
  };
  const lamp = (parent, at, color, size, material) => {
    const s = sprite(color, size);
    s.position.set(...at);
    parent.add(s);
    const m = new GFX.Mesh(new GFX.BoxGeometry(0.16, 0.07, 0.04), material);
    m.position.set(...at);
    parent.add(m);
    return s;
  };

  // ---- vehicles
  const vehicles = new Pool((key) => {
    const [model, paint] = key.split(':');
    const color = PAINTS[Number(paint) % PAINTS.length];
    const car = model === 'freighter' ? createFreighter(GFX, { paint: color }) : createElectricCar(GFX, { paint: color });
    const group = new GFX.Group();
    group.add(car.group);
    // Hazards (amber) at the four corners, tail lights (red) at the back.
    const amberMat = new GFX.MeshBasicMaterial({ color: 0x1a0d02 });
    const redMat = new GFX.MeshBasicMaterial({ color: 0x200404 });
    const corners = model === 'freighter'
      ? { front: [[-1.12, 0.95, 9.32], [1.12, 0.95, 9.32]], back: [[-1.28, 1.05, -1.33], [1.28, 1.05, -1.33]], tail: [[-0.85, 0.82, -1.34], [0.85, 0.82, -1.34]] }
      : { front: [[-0.82, 0.66, 3.37], [0.82, 0.66, 3.37]], back: [[-0.84, 0.72, -0.74], [0.84, 0.72, -0.74]], tail: [[-0.5, 0.78, -0.75], [0.5, 0.78, -0.75]] };
    const hazards = [...corners.front, ...corners.back].map((at) => lamp(car.group, at, 0xffa21a, 0.9, amberMat));
    const tails = corners.tail.map((at) => lamp(car.group, at, 0xff2412, 0.8, redMat));
    return { car, group, hazards, tails, amberMat, redMat, wheelR: model === 'freighter' ? 0.6 : 0.36, model, roll: 0 };
  });
  const setVehicleGlow = (v, glowK, hazard) => {
    const on = hazard ? glowK : 0;
    for (const s of v.hazards) { s.material.opacity = 0.9 * on; }
    v.amberMat.color.setRGB(0.1 + 1.0 * on, 0.05 + 0.55 * on, 0.01 + 0.07 * on);
    const tail = 0.35 + 0.65 * Math.max(glowK, 0.35);
    for (const s of v.tails) s.material.opacity = 0.7 * tail;
    v.redMat.color.setRGB(0.15 + 1.1 * tail, 0.02, 0.01);
    if (v.car.materials?.tail) v.car.materials.tail.emissiveIntensity = 0.4 + 2.2 * tail;
  };

  // ---- a loose tire
  const tireKit = wheelKit(GFX, {
    tire: new GFX.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9, metalness: 0.04 }),
    rim: new GFX.MeshStandardMaterial({ color: 0xdfe3e7, roughness: 0.3, metalness: 0.5 }),
    trim: new GFX.MeshStandardMaterial({ color: 0x22262a, roughness: 0.55, metalness: 0.22 }),
  }, { radius: 0.37, width: 0.25, style: 'treaded' });
  const tires = new Pool(() => { const g = new GFX.Group(); g.add(tireKit.make('loose', 1)); return { group: g }; });

  // ---- snow
  const snowMaterial = makeSnowMaterial();
  const moundShape = moundGeometry();
  const mounds = new Pool(() => ({ group: (() => { const g = new GFX.Group(); g.add(new GFX.Mesh(moundShape, snowMaterial)); return g; })() }));

  // ---- the reflector posts
  const postBody = new GFX.BoxGeometry(0.08, 1.2, 0.08);
  const postMaterial = new GFX.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.6, metalness: 0.2 });
  const bandMaterial = new GFX.MeshStandardMaterial({ color: 0xf0a020, roughness: 0.5 });
  const posts = new Pool(() => {
    const g = new GFX.Group();
    g.add(new GFX.Mesh(postBody, postMaterial));
    const band = new GFX.Mesh(new GFX.BoxGeometry(0.085, 0.14, 0.085), bandMaterial);
    band.position.y = 0.42;
    g.add(band);
    const reflect = new GFX.MeshBasicMaterial({ color: 0x000000 });
    const patch = new GFX.Mesh(new GFX.BoxGeometry(0.06, 0.1, 0.02), reflect);
    patch.position.set(0, 0.48, -0.05);
    g.add(patch);
    const halo = sprite(0xcfeeff, 0.7);
    halo.position.set(0, 0.48, -0.07);
    g.add(halo);
    return { group: g, reflect, halo };
  });

  const slots = new Map();
  const kinds = {
    [MESH.ROBOT_DIG]: { key: (p) => `dig:${p.tint}`, make: (p) => robots.robot('dig', p.tint) },
    [MESH.ROBOT_WALK]: { key: (p) => `walk:${p.tint}`, make: (p) => robots.robot('walk', p.tint) },
    [MESH.ROBOT_LEAP]: { key: (p) => `leap:${p.tint}`, make: (p) => robots.robot('leap', p.tint) },
  };
  const robotFree = new Map();
  const roboPool = {
    take(p) {
      const key = kinds[p.mesh].key(p);
      const list = robotFree.get(key);
      return list?.length ? list.pop() : kinds[p.mesh].make(p);
    },
    give(p, obj) { const key = kinds[p.mesh].key(p); if (!robotFree.has(key)) robotFree.set(key, []); robotFree.get(key).push(obj); },
  };

  /** What a part is drawn with, taken from its pool: `{ obj, give() }`. */
  function acquire(p) {
    switch (p.mesh) {
      case MESH.CAR: case MESH.FREIGHTER: {
        const key = `${p.mesh}:${p.tint}`;
        const v = vehicles.take(key);
        scene.add(v.group);
        return { obj: v, root: v.group, give: () => vehicles.give(key, v) };
      }
      case MESH.TIRE: { const t = tires.take('t'); scene.add(t.group); return { obj: t, root: t.group, give: () => tires.give('t', t) }; }
      case MESH.MOUND: { const m = mounds.take('m'); scene.add(m.group); return { obj: m, root: m.group, give: () => mounds.give('m', m) }; }
      case MESH.POST: { const o = posts.take('p'); scene.add(o.group); return { obj: o, root: o.group, give: () => posts.give('p', o) }; }
      case MESH.ROBOT_DIG: case MESH.ROBOT_WALK: case MESH.ROBOT_LEAP: {
        const r = roboPool.take(p);
        scene.add(r.group);
        return { obj: r, root: r.group, give: () => roboPool.give(p, r) };
      }
      default: return null;
    }
  }

  const reflectorLit = (pos, lights) => {
    // How much the headlights light a reflector facing them: two cones, falling off with distance.
    let k = 0;
    for (const L of lights.at) {
      const dx = pos[0] - L[0], dy = pos[1] - L[1], dz = pos[2] - L[2];
      const dist = Math.hypot(dx, dy, dz) || 1;
      const c = (dx * lights.dir[0] + dy * lights.dir[1] + dz * lights.dir[2]) / dist;
      k += Math.min(1, Math.max(0, (c - 0.86) / 0.1)) / (1 + dist * dist * 0.004);
    }
    return Math.min(1.2, k * 1.6);
  };

  return {
    robots, truck,
    /**
     * Puts everything where the game says it is. `parts` is the game's `parts()`; `lights` where the headlights are (`at`: two
     * points, `dir`, in the engine's frame); `T` the game's clock; `S` its state.
     */
    update(parts, dt, { lights, T, S, F }) {
      const seen = new Set();
      for (const p of parts) {
        if (p.mesh === MESH.BLADE || p.mesh === MESH.ROD || p.mesh === MESH.ROLL) continue;
        let slot = slots.get(p.id);
        if (!slot) {
          slot = acquire(p);
          if (!slot) continue;
          slot.mesh = p.mesh;
          slot.roll = 0;
          slots.set(p.id, slot);
        }
        seen.add(p.id);
        const root = slot.root;
        const pos = mirror(p.pos);
        root.position.set(...pos);
        root.quaternion.set(...mirrorQ(p.q));
        root.scale.set(p.scl[0], p.scl[1], p.scl[2]);
        root.visible = true;
        const o = slot.obj;
        switch (p.mesh) {
          case MESH.ROBOT_DIG: o.set(p.phase * o.frames); break;
          case MESH.ROBOT_WALK: o.set(p.phase * o.frames); break;
          case MESH.ROBOT_LEAP: o.set(Math.min(o.frames - 1, p.phase * o.frames)); break;
          case MESH.CAR: case MESH.FREIGHTER: {
            // Wheels turn with the way it goes.
            slot.roll += (p.speed ?? 0) * dt / o.wheelR;
            for (const w of o.car.wheels) w.rotation.x = -slot.roll;
            setVehicleGlow(o, p.anim[1], p.hazard);
            break;
          }
          case MESH.POST: {
            const k = reflectorLit(pos, lights);
            o.reflect.color.setRGB(0.2 + 2.2 * k, 0.12 + 0.9 * k, 0.1 + 0.9 * k);
            o.halo.material.opacity = Math.min(1, k * 0.9);
            break;
          }
          default: break;
        }
      }
      for (const [id, slot] of slots) {
        if (seen.has(id)) continue;
        slot.root.visible = false;
        scene.remove(slot.root);
        slot.give();
        slots.delete(id);
      }
      truck.update(parts, { T, S, F, lights, dt });
    },
    count: () => slots.size,
  };
}
