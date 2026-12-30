import { across } from 'madness-classics/vehicles/parts';
import { BLADE } from '../constants.js';
import { MESH, BLADE_YAW } from '../meshes.js';
import { mirror, mirrorQ } from './world.js';
import { moundGeometry, snowMaterial } from './shapes.js';

/** Hazard stripes, yellow and black on the slant: the top of the blade. */
function stripes(GFX) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f2b51c'; g.fillRect(0, 0, 512, 64);
  g.fillStyle = '#16181c';
  for (let x = -64; x < 576; x += 64) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 32, 64); g.lineTo(x + 64, 0); g.lineTo(x + 32, 0); g.closePath(); g.fill(); }
  const t = new GFX.CanvasTexture(c);
  t.colorSpace = GFX.SRGBColorSpace;
  t.wrapS = t.wrapT = GFX.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * Your plow, the part of it you see from the cab: the push frame and hydraulics, the curved blade with its steel cutting
 * edge and hazard stripes, the bumper and headlamps, the marker rods at the blade's ends, and the snow rolling off it. It is
 * the game's truck frame (the part with id 'blade'); `update` puts it there. An amber beacon on the roof pulses over it all.
 */
export function createTruck(GFX, scene) {
  const group = new GFX.Group();
  group.name = 'plow';
  scene.add(group);
  const mesh = (geo, mat, parent = group) => { const m = new GFX.Mesh(geo, mat); m.castShadow = false; parent.add(m); return m; };

  const paint = new GFX.MeshPhysicalMaterial({ name: 'plow paint', color: '#ff7a10', roughness: 0.45, metalness: 0.1, clearcoat: 0.4, clearcoatRoughness: 0.3, side: GFX.DoubleSide });
  const steel = new GFX.MeshPhysicalMaterial({ name: 'plow steel', color: '#6c7178', roughness: 0.34, metalness: 1, clearcoat: 0.1 });
  const dark = new GFX.MeshStandardMaterial({ name: 'plow dark', color: '#1b1e23', roughness: 0.6, metalness: 0.35 });
  const hazard = new GFX.MeshStandardMaterial({ name: 'hazard stripes', map: stripes(GFX), roughness: 0.5, metalness: 0.1 });
  hazard.map.repeat.set(5, 1);
  const lens = new GFX.MeshBasicMaterial({ color: 0xfff1d6 });

  // The blade: a curved moldboard (concave to the front, curling over at the top), turned by BLADE_YAW, its right end trailing.
  const blade = new GFX.Group();
  blade.name = 'blade';
  blade.position.set(0, 0, BLADE.z);
  blade.rotation.y = -BLADE_YAW;
  group.add(blade);
  const profile = new GFX.Shape();
  const back = [[0.0, 0.1], [-0.12, 0.28], [-0.24, 0.52], [-0.29, 0.78], [-0.24, 1.03], [-0.1, 1.2], [0.06, 1.27]];
  // The plate has a thickness: the front face is the back one moved along its normals (forward and up), so the outline never crosses itself.
  const front = back.map(([z, y], i) => {
    const a = back[Math.max(0, i - 1)], b = back[Math.min(back.length - 1, i + 1)];
    const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1;
    return [z + (dy / l) * 0.03, y - (dz / l) * 0.03];
  });
  profile.moveTo(...back[0]);
  for (const p of back.slice(1)) profile.lineTo(...p);
  for (const p of [...front].reverse()) profile.lineTo(...p);
  const moldboard = mesh(across(GFX, profile, BLADE.w * 2, 0.012), paint, blade);
  moldboard.name = 'moldboard';
  const edge = mesh(new GFX.BoxGeometry(BLADE.w * 2 - 0.04, 0.09, 0.07), steel, blade);
  edge.position.set(0, 0.075, 0.035);
  const strip = mesh(new GFX.BoxGeometry(BLADE.w * 2 - 0.1, 0.16, 0.03), hazard, blade);
  strip.position.set(0, 1.12, -0.062);
  strip.rotation.x = 0.55;
  for (const x of [-1.5, -0.75, 0, 0.75, 1.5]) {
    const rib = mesh(new GFX.BoxGeometry(0.06, 1.0, 0.08), dark, blade);
    rib.position.set(x, 0.72, -0.34);
    rib.rotation.x = 0.1;
  }

  // The push frame: two arms from the bumper to the back of the blade, a cross-tube, and hydraulic rams from the cab.
  for (const x of [-0.78, 0.78]) {
    const arm = mesh(new GFX.BoxGeometry(0.1, 0.12, 1.4), dark);
    arm.position.set(x, 0.6, 1.5);
    const ram = mesh(new GFX.CylinderGeometry(0.035, 0.035, 1.4, 16), steel);
    ram.rotation.x = Math.PI / 2 - 0.42;
    ram.position.set(x * 0.7, 1.05, 1.55);
    const sleeve = mesh(new GFX.CylinderGeometry(0.055, 0.055, 0.7, 16), dark);
    sleeve.rotation.x = Math.PI / 2 - 0.42;
    sleeve.position.set(x * 0.7, 1.2, 1.15);
  }
  const hitch = mesh(new GFX.BoxGeometry(1.75, 0.1, 0.12), dark);
  hitch.position.set(0, 0.62, 2.05);

  // The bumper, and the headlamps in it.
  const bumper = mesh(new GFX.BoxGeometry(2.5, 0.42, 0.3), dark);
  bumper.position.set(0, 0.55, 1.0);
  const grille = mesh(new GFX.BoxGeometry(1.5, 0.5, 0.05), steel);
  grille.position.set(0, 0.88, 1.0);
  for (const x of [-0.95, 0.95]) {
    const bezel = mesh(new GFX.BoxGeometry(0.36, 0.2, 0.08), dark);
    bezel.position.set(x, 1.25, 1.09);
    const lamp = mesh(new GFX.BoxGeometry(0.3, 0.14, 0.04), lens);
    lamp.position.set(x, 1.25, 1.14);
  }

  // The marker rods on the blade's ends: a pole, an orange flag, a reflective tip.
  const rodMaterial = new GFX.MeshStandardMaterial({ color: '#f2b51c', roughness: 0.5 });
  const tipMaterial = new GFX.MeshBasicMaterial({ color: 0xff8a5a });
  const rods = [0, 1].map(() => {
    const g = new GFX.Group();
    const pole = mesh(new GFX.CylinderGeometry(0.018, 0.018, 1.3, 10), rodMaterial, g);
    pole.position.y = 0.65;
    const tip = mesh(new GFX.SphereGeometry(0.05, 12, 8), tipMaterial, g);
    tip.position.y = 1.32;
    const flag = mesh(new GFX.BoxGeometry(0.28, 0.2, 0.01), paint, g);
    flag.position.set(0, 1.12, 0);
    g.visible = false;
    scene.add(g);
    return g;
  });

  // The snow rolling off the blade.
  const roll = new GFX.Mesh(moundGeometry(), snowMaterial());
  roll.visible = false;
  scene.add(roll);

  // The beacon on the roof.
  const beacon = new GFX.PointLight(0xffa31a, 0, 16, 1.6);
  beacon.position.set(0, 3.3, 0.6);
  group.add(beacon);

  return {
    group,
    update(parts, { T }) {
      for (const p of parts) {
        if (p.mesh === MESH.BLADE) {
          group.position.set(...mirror(p.pos));
          group.quaternion.set(...mirrorQ(p.q));
        } else if (p.mesh === MESH.ROD) {
          const r = rods[p.id === 'rod0' ? 0 : 1];
          r.position.set(...mirror(p.pos));
          r.quaternion.set(...mirrorQ(p.q));
          r.visible = true;
        } else if (p.mesh === MESH.ROLL) {
          roll.position.set(...mirror(p.pos));
          roll.quaternion.set(...mirrorQ(p.q));
          // (A low bow-wave of snow off the blade, never so tall that it hides the road.)
          roll.scale.set(p.scl[0] * 0.9, p.scl[1] * 0.38, p.scl[2] * 0.6);
          roll.visible = true;
        }
      }
      if (!parts.some((p) => p.mesh === MESH.ROLL)) roll.visible = false;
      beacon.intensity = 70 * Math.pow(Math.max(0, Math.sin(T * Math.PI * 2 * 0.9)), 6);
    },
  };
}
