import { ExtrudeGeometry, Path, Shape } from 'three';

import { blade, wing } from '../emblem';
import type { Batch } from './kit';
import { PI, TAU } from '../sim/course';

// Reuse the heraldry from the silk standards for the raised stamp on the
// counterweights. The small cutouts in the feathers are part of the die.
function cut(path: string, side: number) {
  const result = new Shape();
  const contours = path.split('M').slice(1);
  for (const [i, outline] of contours.entries()) {
    const part = i === 0 ? result : new Path();
    if (i) result.holes.push(part);
    for (const cmd of ('M' + outline).match(/[MLCQ][\d ]+/g)!) {
      const v = cmd
        .slice(1)
        .trim()
        .split(/ +/)
        .map((n, j) => (j % 2 ? 59 - Number(n) : side * (Number(n) - 110)));
      if (cmd[0] === 'M') part.moveTo(v[0], v[1]);
      if (cmd[0] === 'L') part.lineTo(v[0], v[1]);
      if (cmd[0] === 'Q') part.quadraticCurveTo(v[0], v[1], v[2], v[3]);
      if (cmd[0] === 'C') part.bezierCurveTo(v[0], v[1], v[2], v[3], v[4], v[5]);
    }
    part.closePath();
  }
  return result;
}

const stamp = new ExtrudeGeometry([cut(wing, -1), cut(wing, 1), cut(blade, 1)], {
  depth: 0.95,
  curveSegments: 3,
  bevelEnabled: true,
  bevelThickness: 0.75,
  bevelSize: 0.65,
  bevelSegments: 1
});

export function badge(b: Batch, y: number, side: number, r: number, order: number) {
  const z = side * (r + 0.065);
  b.rod('iron', [0, y, side * (r - 0.048)], [0, y, z], 0.247, 28, 0xc2b4a2, 0.933);
  b.rod('iron', [0, y, z], [0, y, z + side * 0.006], 0.202, 28, 0x49484a);
  b.hoop('brass', [0, y, z], 0.211, 0.011, [0, 0, 0], 26, 5, 0xb7936d);
  b.hoop('brass', [0, y, z + side * 0.006], 0.183, 0.004, [0, 0, 0], 26, 4, 0xd6aa72);
  b.put(
    stamp,
    'brass',
    [0, y + 0.006, z + side * 0.007],
    [0.00137, 0.00137, 0.003],
    [0, side === 1 ? 0 : PI, 0],
    0xffd898,
    [0.003, 0.003, order * 0.14, 0.35]
  );
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8,
      px = 0.219 * Math.sin(a),
      py = y + 0.219 * Math.cos(a);
    b.rod('brass', [px, py, z - 0.01 * side], [px, py, z + 0.014 * side], 0.015, 6, 0x9b8666, 0.75);
  }
  // A punched tally on the dark lower rim identifies each weight from below.
  for (let i = 0; i <= order; i++) {
    const x = (i - order * 0.5) * 0.021;
    b.box('brass', [x, y - 0.128, z + side * 0.008], [0.008, 0.034, 0.006], 0, 0xe8c081, [0, 0, -0.22]);
  }
}
