import * as T from 'three';

import { A, Batch, random, V, type Swatch, type XYZ } from './kit';
import { direction, lane, path, PI, RADIUS, turnPos, type Surface } from '../sim/course';

/** The switchbacks are built over half-round watchtowers. The corbels
 * step the weight of the turn back into the rock below the galleries. */
export function bastion(b: Batch, d: Surface) {
  const dir = direction(d.row),
    rand = random(7471 + d.row * 919);
  const centre = lane(d.row) - RADIUS,
    z = path(d.row),
    base = d.y - 4.81;
  const cast = (
    top: number,
    btm: number,
    rTop: number,
    rBottom: number,
    offset: number,
    tint: number,
    material: Swatch = 'granite',
    start = 0
  ) => {
    const h = top - btm,
      g = new T.CylinderGeometry(rTop, rBottom, h, 45, 1, false, dir * A, PI);
    if (offset) {
      const pts = g.getAttribute('position');
      for (let j = 0; j < pts.count; ++j) pts.setX(j, pts.getX(j) - offset * (0.5 - pts.getY(j) / h));
      g.computeVertexNormals();
    }
    b.put(g, material, [centre - start, (top + btm) / 2, z], undefined, undefined, tint, [
      4.85,
      Math.max(0.22, h / 2.72),
      rand(),
      rand()
    ]);
    g.dispose();
  };
  // The inner crown sits well below the walkable surface, leaving a
  // hollow behind the inner rail. Narrow astragals separate the courses.
  cast(base + 0.09, base - 0.38, 4.98, 4.91, 0, 0xa8a49c, 'stone');
  cast(base - 0.35, base - 0.52, 4.82, 4.75, 0, 0x6e7477);
  cast(base - 0.51, base - 0.73, 4.85, 4.82, 0, 0xb5aea2, 'stone');
  cast(base - 0.71, base - 4.38, 4.74, 2.12, 2.17, 0x898c90);
  cast(base - 4.35, base - 5.47, 2.08, 1.59, 1.14, 0x747478, 'granite', 2.13);
  cast(base + 0.59, base + 0.37, 4.94, 4.94, 0, 0x8f8d87, 'stone');
  cast(base + 0.385, base + 0.049, 4.88, 4.88, 0, 0x88898c);
  // Tie the flat back of the tower to the live rock.
  b.box(
    'granite',
    [centre - 1.23, base - 1.37, z - dir * 0.33],
    [7.57, 3.19, 0.86],
    0,
    0x777e85,
    [0, 0, 0],
    [2.6, 1.1]
  );
  const axis = V(0, 1, 0),
    local = V(1, 0, 0);
  const bays = 7;
  for (let n = 0; n < bays; n++) {
    const t = (n + 0.5) / bays,
      a = t * PI * dir,
      ca = Math.cos(a),
      sa = Math.sin(a);
    const top = turnPos(d.row, t).y;
    const centreY = top - 1.64,
      bot = centreY - 1.48;
    const spot = (r: number, y: number, u: number): XYZ => [centre + ca * r + sa * u, y, z - sa * r + ca * u];
    const rot = new T.Quaternion().setFromAxisAngle(axis, a);
    const block = (
      r: number,
      y: number,
      u: number,
      w: number,
      h: number,
      length: number,
      tint: number,
      angle = 0,
      bevel = 0
    ) => {
      const q = angle === 0 ? rot : rot.clone().multiply(new T.Quaternion().setFromAxisAngle(local, angle));
      b.box('stone', spot(r, y, u), [w, h, length], bevel, tint, q, [0.37, 0.51, rand(), rand()]);
    };
    // Deep, narrow iron-grated lancets within cut stone surrounds.
    b.box('dark', spot(4.899, centreY - 0.742, 0), [0.052, 1.492, 0.55], 0, 0x8d8784, rot);
    b.rod('dark', spot(4.87, centreY, 0), spot(4.924, centreY, 0), 0.276, 18, 0x8d8784);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        block(4.944, bot + 0.182 + 0.37 * j, 0.385 * side, 0.245, 0.361, 0.226, j % 2 ? 0xbdb6a9 : 0xb1aba2);
      }
      b.rod('iron', spot(4.95, bot, side * 0.093), spot(4.95, centreY + 0.244, side * 0.093), 0.024, 6, 0x7b756f);
    }
    for (const delta of [0.24, 0.96])
      b.box('iron', spot(4.958, bot + delta, 0), [0.049, 0.037, 0.61], 0, 0xaba399, rot);
    if ((n + d.row) % 3 === 1) b.box('ember', spot(4.93, bot + 0.73, -0.01), [0.006, 0.82, 0.047], 0, 0x644025, rot);
    for (let j = -3; j <= 3; j++) {
      const angle = (j * PI) / 7;
      block(
        4.951,
        centreY + 0.394 * Math.cos(angle),
        0.394 * Math.sin(angle),
        j ? 0.25 : 0.314,
        j ? 0.247 : 0.318,
        0.174,
        j ? (j % 2 ? 0xaba89f : 0xc4bdb0) : 0xd7cbb7,
        angle
      );
    }
    block(4.957, bot - 0.11, 0, 0.31, 0.21, 1.12, 0xc5bbaa, 0, 0.022);
    block(4.946, bot - 0.255, 0, 0.184, 0.083, 1.01, 0x928e86);
  }
  for (let n = 1; n < bays; n++) {
    const t = n / bays,
      a = t * PI * dir,
      ca = Math.cos(a),
      sa = Math.sin(a);
    const top = turnPos(d.row, t).y - 0.94;
    const at = (r: number, y: number): XYZ => [centre + ca * r, y, z - sa * r];
    b.box(
      'granite',
      at(4.905, (base + top) * 0.5),
      [0.379, top - base, 0.478],
      0,
      0xa2a6a3,
      [0, a, 0],
      [0.45, (top - base) / 2.73, rand(), rand()]
    );
    for (const [h, w, v, l, color] of [
      [base + 0.24, 0.58, 0.91, 0.723, 0x958f85],
      [base + 0.76, 0.68, 0.17, 0.751, 0xc4baac],
      [base + 0.91, 0.51, 0.15, 0.59, 0xb4ae9e],
      [top - 0.29, 0.51, 0.234, 0.568, 0xa6a49b],
      [top - 0.093, 0.631, 0.181, 0.693, 0xb7b2a4]
    ]) {
      b.box('stone', at(4.917, h), [w, v, l], 0, color, [0, a, 0], [0.58, 0.63, rand(), rand()]);
    }
    const bottom = at(2.14, base - 4.21);
    bottom[0] -= 2.05;
    b.beam('stone', at(4.97, base - 0.16), bottom, 0.435, 0.474, 0.015, 0x979991);
  }
}
