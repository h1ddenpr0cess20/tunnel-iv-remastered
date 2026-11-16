import * as GFX from 'madness-engine/gfx';

/** A lumpy low heap of snow, flat underneath: a unit half-ellipsoid (radius 1, height 1) pushed about by a few waves. */
export function moundGeometry() {
  const g = new GFX.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.1 * Math.sin(x * 4.1 + z * 2.3) * Math.cos(z * 3.7 - x * 1.7) + 0.05 * Math.sin(x * 9.3 + z * 7.7 + y * 3.0) + 0.025 * Math.sin(x * 21 + z * 17);
    p.setXYZ(i, x * k, y * (0.92 + 0.08 * Math.sin(x * 3 + z * 5)), z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** The snow everything is heaped in. */
export function snowMaterial() {
  return new GFX.MeshPhysicalMaterial({ color: '#e6ebf4', roughness: 0.9, metalness: 0, sheen: 0.5, sheenColor: new GFX.Color('#ffffff'), sheenRoughness: 0.35 });
}
