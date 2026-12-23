import { BufferGeometry, Float32BufferAttribute, Uint8BufferAttribute, Vector3 } from 'three';

interface Slope {
  surface(x: number, z: number, anchor: Vector3, up: Vector3, light: Vector3): void;
}

/** Jointed stone, talus and broken bed edges along the walls of the ravine.
 * Each anchor is sampled on the active mesh, including its overhangs. Each
 * group of fragments follows the same local fracture angle.
 */
export function outcrops(ground: Slope, quality: number) {
  let seed = 1087;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const parts = Array.from({ length: 4 }, () => ({
    positions: [] as number[],
    colors: [] as number[],
    indices: [] as number[],
    slopes: [] as number[]
  }));
  const anchor = new Vector3(),
    slope = new Vector3(),
    light = new Vector3();
  const tangent = new Vector3(),
    up = new Vector3(),
    normal = new Vector3(),
    point = new Vector3();
  const bed = new Vector3(),
    surfaceNormal = new Vector3(),
    exposure = new Vector3();
  const sides = 7;
  function fragment(x: number, z: number, radius: number, strike: number, secondary: boolean) {
    ground.surface(x, z, anchor, slope, light);
    if (anchor.y < -266 || slope.y > 0.88 || slope.y < -0.06) return;
    if (
      (Math.abs(x - 44) < 24 && Math.abs(z + 169) < 25) ||
      (Math.abs(x - 326) < 25 && Math.abs(z + 218) < 24) ||
      (Math.abs(x - 146) < 25 && Math.abs(z - 295) < 25)
    )
      return;
    if (anchor.y > -149 && x > 68 && x < 279 && z > -317 && z < -91) return;
    if (anchor.y > -148 && x > 5 && x < 58 && z > -230 && z < -175) return;
    if (
      anchor.y > -172 &&
      (Math.hypot(x - 376, z + 140) < 52 ||
        Math.hypot(x - 290, z - 186) < 46 ||
        Math.hypot(x - 140, z - 332) < 55 ||
        Math.hypot(x + 18, z + 365) < 28)
    )
      return;
    const part = parts[(x >= 0 ? 1 : 0) + (z >= 0 ? 2 : 0)];
    // Work in a local fracture plane, intentionally tilted against the
    // incline. Roots and the low rear edge remain buried in the slope.
    normal.copy(slope);
    normal.y = Math.max(0.04, normal.y * 0.94);
    normal.normalize();
    tangent.set(normal.z, 0, -normal.x).normalize();
    up.crossVectors(normal, tangent);
    tangent.applyAxisAngle(normal, strike);
    up.applyAxisAngle(normal, strike);
    const rx = radius * (0.61 + 0.34 * random());
    const ry = radius * (1.04 + 1.28 * random());
    const rz = radius * (0.45 + 0.43 * random());
    const bias = 0.56 + random() * 0.19,
      lean = (random() - 0.5) * 0.63;
    const capSlope = (random() - 0.5) * 1.21;
    const hue = 0.79 + 0.27 * random();
    // Avoid a floating wedge if the underlying ridge changes direction
    // sharply under the lip. A broad buried foot supports the full block.
    point
      .copy(anchor)
      .addScaledVector(normal, -1.46 * rz)
      .addScaledVector(up, -1.28 * ry);
    ground.surface(point.x, point.z, bed, surfaceNormal, exposure);
    if (point.y > bed.y - 1.2) return;
    function vertex(u: number, v: number, w: number, occlusion: number) {
      point
        .copy(anchor)
        .addScaledVector(normal, rz * (w - bias))
        .addScaledVector(up, ry * v)
        .addScaledVector(tangent, rx * (u + lean * v));
      part.positions.push(point.x, point.y, point.z);
      const blend = v < -0.54 ? 0.82 : 0.39;
      part.slopes.push(slope.x * blend, slope.y * blend, slope.z * blend);
      part.colors.push(
        Math.round(255 * light.x * occlusion),
        Math.min(255, Math.round(255 * light.y * occlusion * hue)),
        0
      );
    }
    const start = part.positions.length / 3;
    vertex(0, -1.28, -1.46, 0.51);
    const offset = random() * 0.65;
    const count = secondary ? 2 : 3;
    for (let band = 0; band < count; band++) {
      const f = band / (count - 1);
      for (let i = 0; i < sides; i++) {
        const angle = (i * Math.PI * 2) / sides + offset + (random() - 0.5) * 0.36;
        const scale = 0.83 + 0.29 * random() - 0.06 * f;
        const edge = (s: number) => Math.sign(s) * Math.pow(Math.abs(s), 0.64) * scale;
        const u = edge(Math.sin(angle)),
          w = edge(Math.cos(angle));
        const v = f * 1.26 - 0.81 + (random() - 0.5) * 0.42 + u * capSlope * 0.47;
        if (band === 0) vertex(u, v, w * 0.64 - 0.37, 0.76);
        else vertex(u, v, w, 0.78 + 0.16 * f + random() * 0.115);
      }
    }
    const top = part.positions.length / 3;
    vertex(capSlope * 0.69, 0.72, -0.72, 1);
    for (let i = 0; i < sides; i++) {
      const a = start + 1 + i,
        b = start + 1 + ((i + 1) % sides),
        d = sides * (count - 1);
      part.indices.push(start, b, a, a + d, b + d, top);
      for (let j = 0; j < count - 1; j++) {
        const x = a + j * sides,
          y = b + j * sides;
        part.indices.push(x, y, y + sides, x, y + sides, x + sides);
      }
    }
  }

  const cells = quality === 0 ? 38 : 27;
  for (let z = -785; z < 785; z += cells) {
    for (let x = -464; x < 795; x += cells) {
      const a = x + (random() - 0.5) * cells,
        b = z + (random() - 0.5) * cells;
      const r = Math.hypot(a, b);
      if (r < 91 || r > 813 || (a < -85 && Math.abs(b) < 184)) continue;
      ground.surface(a, b, anchor, slope, light);
      if (
        slope.y > 0.75 ||
        slope.y < 0.04 ||
        light.z > 0.74 ||
        (a * slope.x + b * slope.z) / r > 0.19 ||
        anchor.y < -257
      )
        continue;
      const scale = (4.3 + random() * 9.3) * (0.89 + r * 0.00091);
      const strike = 0.17 * Math.sin(0.052 * a + 0.024 * b) + (random() - 0.5) * 0.23;
      const dx = slope.z,
        dz = -slope.x;
      fragment(a, b, scale, strike, false);
      if (quality === 0) continue;
      for (const dir of [-1, 1]) {
        const off = scale * (0.59 + 0.71 * random()) * dir;
        fragment(a + dx * off, b + dz * off, scale * (0.31 + 0.42 * random()), strike, true);
      }
    }
  }
  return parts.map(part => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(part.positions, 3));
    geometry.setAttribute('exposure', new Uint8BufferAttribute(part.colors, 3, true));
    geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array((part.positions.length * 2) / 3), 2));
    geometry.setIndex(part.indices);
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) {
      const k = 3 * i;
      normal.fromBufferAttribute(normals, i);
      normal.x += part.slopes[k];
      normal.y += part.slopes[k + 1];
      normal.z += part.slopes[k + 2];
      normal.normalize();
      normals.setXYZ(i, normal.x, normal.y, normal.z);
    }
    geometry.computeBoundingSphere();
    return geometry;
  });
}
