import { CatmullRomCurve3, Color } from 'three';

import { V } from '../scene/kit';
import { ease, mix } from '../sim/course';
import type { Studio } from './anatomy';
import type { DragonName } from './bonds';
import { patch, shade, type Form } from './cranium';
import { vec, type Point3, type Ring } from './loft';

type Surface = (row: number, r: number, side: number, lower?: boolean) => Point3;
type Horn = [number, Point3, Point3, Point3, Point3];
// Root girth and the centreline of the animal's principal pair. These are
// profiled in three dimensions, including silhouettes seen during a bank.
const paths: Record<DragonName, Horn> = {
  Tairn: [0.364, [0.818, 6.66, 5.491], [1.057, 7.079, 5.076], [1.15, 7.556, 4.608], [1.03, 8.05, 4.275]],
  Andarna: [0.25, [0.912, 6.61, 5.688], [1.075, 7.071, 5.914], [0.896, 7.39, 6.217], [0.542, 7.284, 6.389]],
  Feirge: [0.267, [0.876, 6.68, 5.56], [1.124, 7.205, 5.264], [1.084, 7.651, 5.13], [0.712, 7.997, 5.355]],
  Aotrom: [0.353, [0.873, 6.656, 5.598], [1.174, 7.051, 5.196], [1.19, 7.43, 4.845], [0.754, 7.816, 4.963]],
  Sliseag: [0.342, [0.941, 6.731, 5.52], [1.343, 7.169, 5.06], [1.747, 7.37, 4.664], [2.201, 7.231, 4.404]],
  Deigh: [0.274, [0.86, 6.677, 5.403], [1.193, 7.087, 4.886], [1.474, 7.463, 4.337], [1.678, 7.82, 3.488]],
  Baide: [0.334, [0.888, 6.59, 5.654], [1.179, 6.983, 5.408], [1.407, 7.477, 5.289], [1.401, 7.875, 5.391]],
  Cath: [0.286, [1.007, 6.521, 5.601], [1.621, 6.729, 5.322], [2.121, 6.977, 5.273], [2.168, 7.398, 5.513]],
  Glane: [0.253, [0.841, 6.676, 5.54], [1.247, 7.073, 5.179], [1.746, 7.505, 4.773], [2.115, 7.71, 4.455]],
  Cuir: [0.361, [0.888, 6.7, 5.557], [1.138, 7.162, 5.263], [1.256, 7.466, 5.273], [1.058, 7.89, 5.544]],
  Sgaeyl: [0.304, [0.879, 6.7, 5.568], [1.123, 7.209, 5.27], [1.041, 7.704, 4.946], [0.642, 8.189, 4.735]],
  Chradh: [0.328, [1.081, 6.442, 5.45], [1.493, 6.525, 5.196], [1.917, 6.664, 5.008], [1.986, 7.12, 5.116]]
};

function mainHorn(s: Studio, side: number) {
  const { spec, full, horn, head } = s,
    [radius, ...path] = paths[spec.name];
  const curve = new CatmullRomCurve3([V(0.557, 6.17, 5.807), ...path.map(vec)]);
  const rings: Ring[] = [];
  const coarse = spec.name === 'Chradh' || spec.name === 'Sliseag';
  const ivory = spec.name === 'Andarna';
  const growth = coarse ? 12 : ivory ? 14 : spec.name === 'Tairn' || spec.name === 'Sgaeyl' ? 17 : 15;
  const n = full ? growth * 5 : 5;
  // A keratin growth line slopes across the shaft, dark at the undercut,
  // paler on the more exposed annular lip. The lines thin toward the tip.
  const lip = [0.23, 0.82, 0.664, 0.486, 0.311];
  const d = full ? 22 : 5,
    start = horn.pos.length;
  const age = (k: number) => {
    const u = k / n;
    return u + 0.015 * Math.sin(Math.PI * u * 3) + 0.01 * Math.sin(u * Math.PI * 5);
  };
  for (let i = 0; i <= n; i++) {
    const t = age(i),
      p = curve.getPoint(t);
    const band = full ? lip[i % 5] : 0.5;
    const relief = coarse ? 0.161 : ivory ? 0.088 : 0.121;
    const width = radius * (1 - t) ** (coarse ? 0.728 : 0.813) * (1 + 0.142 * Math.sin(t * Math.PI));
    const r = 0.002 + width * (1 + relief * (band - 0.3) * ease((1 - t) * 5.15));
    rings.push([p.x * side, p.y, p.z, r, r * (coarse ? 1.177 : 1.048)]);
  }
  horn.sweep(
    rings,
    d,
    (t, a) => {
      const band = full ? lip[Math.round(t * n) % 5] : 0.5;
      const light = 0.63 + 0.565 * band + 0.125 * Math.cos(8 * a - t * 17.4) + 0.088 * Math.cos(16 * a - 4.21 * t);
      const foot = shade(spec.hide, spec.horn, ease((t - 0.101) / 0.291));
      const tip = ivory ? 0.061 : spec.name === 'Aotrom' || spec.name === 'Baide' ? 0.164 : 0.34;
      return shade(foot, spec.tip, 0.017 + tip * ease((t - 0.626) / 0.416) + (band > 0.8 ? 0.122 : 0), light);
    },
    head,
    { twist: side * 0.52, ridge: coarse ? 0.076 : 0.032, shape: coarse ? 0.818 : 0.925, scale: 1.38 }
  );
  if (!full) return;
  for (let i = 1; i < n; i++) {
    const t = age(i),
      axis = curve.getTangent(t);
    const f = (ivory ? 0.62 : 1) * ease(t * 5) * ease((1 - t) * 4);
    for (let j = 0; j <= d; j++) {
      const k = start + (i * (d + 1) + j) * 3,
        phi = (j * 2 * Math.PI) / d;
      const wear =
        f *
        (0.026 * Math.sin(3 * phi + t * 8.41) +
          0.011 * Math.cos(8 * phi - t * 19.21) +
          0.005 * Math.cos(phi * 9 + t * 73));
      horn.pos[k] += side * axis.x * wear;
      horn.pos[k + 1] += axis.y * wear;
      horn.pos[k + 2] += axis.z * wear;
    }
  }
}

function brow(s: Studio, side: number, shape: Form) {
  const { spec, head, full, hide, horn } = s;
  const { young, crest } = shape;
  if (young) return;
  const proud = spec.name === 'Cath' || spec.name === 'Chradh';
  const soft = spec.name === 'Aotrom' || spec.name === 'Glane';
  const rise = proud ? -0.048 : soft ? 0.002 : -0.032;
  const h = (x: number, y: number, z: number, r: number, k = 1): Ring => [side * x, y + rise, z, r, r * k];
  const thickness = soft ? 0.112 : proud ? 0.143 : 0.131;
  hide.sweep(
    [
      h(0.237, 6.015, 6.823, 0.025),
      h(0.383, 6.068, 6.719, thickness * 0.62),
      h(0.587, 6.167, 6.607, thickness * 0.93, 0.82),
      h(0.795, 6.295, 6.379, thickness),
      h(0.914, 6.377, 6.132, thickness * 1.15),
      h(1.033, 6.441, 5.905, thickness * 0.86),
      h(1.146, 6.548, 5.628, 0.009)
    ],
    full ? 11 : 5,
    t => shade(spec.hide, spec.plate, 0.26 + 0.56 * t),
    head,
    { sub: full ? 3 : 1, shape: 0.81, scale: 1.08 }
  );
  if (!full) return;
  // Shingled superciliary scales bridge the snout and the horns.
  for (let i = 0; i < 7; i++) {
    const t = i / 6,
      w = thickness * (0.62 + 0.406 * t + 0.1 * Math.cos(i * 7.57)),
      x = 0.347 + 0.768 * t - 0.142 * t * t;
    const y = 6.122 + 0.524 * t + 0.036 * Math.sin(8.34 * i),
      z = 6.791 - 0.732 * t - 0.172 * t * t;
    hide.sweep(
      [
        h(x - 0.126, y - 0.065, z + 0.054, w * 0.14),
        h(x - 0.032, y + 0.005, z, w),
        h(x + 0.042, y + 0.074, z - 0.028, w * 0.92),
        h(x + 0.131, y + (0.194 + 0.046 * Math.sin(8.64 * i)) * crest, z - 0.135, w * 0.349),
        h(x + 0.195, y + (0.246 + 0.067 * Math.sin(8.64 * i)) * crest, z - 0.225, 0.004)
      ],
      9,
      t => shade(spec.hide, spec.plate, 0.236 + t * 0.682),
      head,
      { shape: 0.815, scale: 1.63 }
    );
  }
  // Angular bosses on the temples catch the rim light behind the brow.
  for (let j = 0; j < 3; j++) {
    const x = 0.876 + j * 0.04,
      y = 6.316 - j * 0.109,
      z = 5.99 - j * 0.207;
    horn.sweep(
      [
        h(x - 0.133, y - 0.11, z + 0.216, 0.152),
        h(x + 0.05, y + 0.073, z, 0.113),
        h(x + 0.171, y + 0.286, z - 0.222, 0.069),
        h(x + 0.283, y + 0.425, z - 0.384, 0.003)
      ],
      9,
      t => shade(spec.hide, spec.tip, 0.393 * t),
      head,
      { sub: 2, ridge: 0.084 }
    );
  }
}

function spines(s: Studio, side: number, shape: Form) {
  const { spec, hide, horn, head, jaw, full } = s;
  const { young, fan } = shape;
  const broad = spec.name === 'Sliseag' || spec.name === 'Chradh';
  const tall = spec.name === 'Glane' || spec.name === 'Feirge' || spec.name === 'Baide';
  const n = full ? (young ? 9 : broad ? 7 : tall ? 6 : 8) : 3;
  // Stagger the lengths so each cheek has a fan of interlocking spurs.
  for (let j = 0; j < n; j++) {
    const t = j / (n - 1),
      alt = j % 2;
    const cx = 0.946 + 0.088 * Math.sin(t * Math.PI);
    const y = 6.16 - 0.778 * t;
    const z = 5.752 + 0.348 * t;
    const long = broad && j === (full ? 3 : 1);
    const span = fan * (0.637 + 0.12 * Math.sin(j * 2.57) - 0.078 * alt) * (1 - 0.37 * t) * (long ? 1.55 : 1);
    const w = (full ? 0.163 : 0.19) * (1 - 0.39 * t);
    const lift = (tall ? 0.684 : 0.446) - (tall ? 0.862 : 0.653) * t + alt * 0.042;
    const offset = span * (long ? 0.246 : tall ? 1.39 : 1.21);
    const root = young || long ? horn : hide;
    root.sweep(
      [
        [side * (cx - 0.206), y, z + 0.18, w * 0.87],
        [side * (cx - 0.023), y + 0.11 * lift, z, w * 1.13, w * 1.37],
        [side * (cx + span * 0.528), y + lift * 0.379 - (long ? 0.081 : 0), z - offset * 0.516, w * 0.76],
        [side * (cx + span), y + lift + (long ? 0.065 : 0), z - offset, 0.004]
      ],
      full ? 9 : 4,
      t => shade(spec.hide, young ? spec.plate : spec.horn, ease(t * 1.242), 0.813 + 0.444 * t),
      head,
      { sub: full ? 2 : 1, shape: young ? 0.93 : 0.765, ridge: 0.049 }
    );
  }
  if (!full || young) return;
  for (let j = 0; j < 6; j++) {
    const t = j / 5,
      x = 0.871 - 0.314 * t,
      y = 5.261 - 0.167 * t,
      z = 5.998 + 0.812 * t;
    const scale = (shape.fan * 0.642 + 0.105 - 0.441 * t) * (1 + 0.16 * Math.sin(4.317 * j));
    const bound = j === 0 && spec.name === 'Sliseag' ? 0.7 : 0.44;
    horn.sweep(
      [
        [side * (x - 0.13), y + 0.138, z + 0.129, 0.133],
        [side * x, y, z, 0.086],
        [side * (x + 0.11 * scale), y - 0.184 * scale, z - 0.28 * scale, 0.062],
        [side * (x + 0.267 * scale), y - bound * scale, z - 0.64 * scale, 0.003]
      ],
      9,
      t => shade(spec.back, spec.hide, t),
      jaw,
      { sub: 2, shape: 0.86 }
    );
  }
}

function shields(s: Studio, shape: Form, surface: Surface) {
  const { hide, spec, full, head } = s;
  const blade = spec.name === 'Sgaeyl' || spec.name === 'Deigh' || spec.name === 'Cath';
  const count = full ? (shape.young ? 10 : blade ? 9 : spec.name === 'Tairn' ? 11 : 13) : 4;
  for (let j = 0; j < count; j++) {
    const f = j / (count - 1),
      row = 1.45 + 9.84 * f;
    const [, y, z] = surface(row, 0, 1);
    const r = (0.154 - 0.098 * f) * (shape.young ? 0.872 : blade ? 0.68 : 1) * (0.955 + 0.095 * Math.cos(j * 4.554));
    const h =
      (0.398 - 0.382 * f) * shape.crest * (blade ? 1.31 : 1) * (1 + 0.175 * Math.cos(j * 5.102)) +
      (shape.young ? 0.236 * ease((8 - row) / 2) : 0);
    hide.sweep(
      [
        [0, y - 0.049, z + r * 1.561, r * 0.376, r * 0.37],
        [0, y + 0.021, z, r, r * 0.75],
        [0, y + h * 0.387, z - 0.123, r * 0.877, r * 0.651],
        [0, y + h * 0.744, z - h * 0.597 - 0.128, r * 0.496, r * 0.399],
        [0, y + h + 0.021, z - h * (blade ? 1.25 : 0.939) - 0.169, 0.004, 0.008]
      ],
      full ? 10 : 4,
      t => shade(spec.hide, spec.plate, 0.267 + 0.659 * t),
      head,
      { sub: full ? 2 : 1, shape: 0.766, ridge: 0.073 }
    );
  }
  if (!full) return;
  for (const side of [-1, 1]) {
    for (let band = 1; band <= 3; band++) {
      for (let j = 0; j < (band === 1 ? 12 : band === 2 ? 10 : 6); j++) {
        const row = 2.26 + 0.866 * j - 0.376 * (band % 2) + 0.091 * Math.sin(j * 5.141 + band * 0.454);
        const [x, h, z] = surface(row, 0.832 * band, side);
        const y = h + (shape.young ? 0.118 * ease((9 - row) / 2) : 0);
        const w = 0.16 - 0.0071 * row;
        const rise = 0.134 * shape.crest * ease((11 - row) / 8) + 0.057 * Math.sin(j * 9.18 + band * 2);
        hide.sweep(
          [
            [x - side * w * 0.281, y - 0.074, z + 0.136, w * 0.172],
            [x, y + 0.017, z, w, w * 0.656],
            [x + side * w * 0.34, y + 0.011 + rise, z - 0.14, w * 0.671, w * 0.46],
            [x + side * w * 0.61, y + 0.038 + rise, z - 0.29, 0.005]
          ],
          8,
          t => shade(spec.hide, spec.plate, 0.069 + 0.564 * t),
          head,
          { shape: 0.78, scale: 1.497 }
        );
      }
    }
  }
}

// Scutes grow toward the ear, overlapping at their free edges. Build these
// in the chart of the cheek so even the aft row curls around the zygoma.
function zygoma(s: Studio, side: number, shape: Form, surface: Surface) {
  const { hide, spec, head, jaw } = s;
  const cross = [
    [0.51, 0.31, -0.37],
    [0.17, 0.89, 0.53],
    [-0.28, 1, 1],
    [-0.83, 0.64, 0.79],
    [-1.28, 0.03, -0.27]
  ];
  function shingle(row: number, r: number, span: number, radius: number, lift: number, lower = false) {
    const rear = vec(surface(row - 0.04, r, side, lower)),
      front = vec(surface(row + 0.04, r, side, lower));
    const down = vec(surface(row, r + 0.04, side, lower)),
      up = vec(surface(row, r - 0.04, side, lower));
    const normal = front
      .sub(rear)
      .cross(down.sub(up))
      .normalize()
      .multiplyScalar(lower ? -side : side);
    const muted = Math.cos(r * 7.11 + row * 3.47);
    const field = shade(spec.hide, spec.plate, 0.28 + 0.162 * muted);
    if (lower) field.lerp(new Color(spec.belly), 0.26);
    const n = 6;
    for (let i = 0; i < cross.length; i++) {
      const [t, w, alt] = cross[i];
      for (let j = 0; j <= n; j++) {
        const f = (2 * j) / n - 1;
        const k = r + f * w * radius + 0.592 * t + 0.022 * muted;
        const u = row + span * (t - 0.368 * f * f * w);
        const p = vec(surface(u, k, side, lower));
        if (lower) p.x *= mix(0.906, 1, ease((k - 1) / 9));
        const ridge = 1 - 0.635 * Math.abs(f) - 0.618 * f * f;
        const z = lift * (alt - 0.369 * (1 - ridge)) - 0.012;
        p.addScaledVector(normal, z * (shape.young ? 0.724 : 1));
        const c = field.clone().multiplyScalar(0.704 + 0.325 * alt + 0.17 * ridge + 0.067 * muted);
        const ix = hide.add(p, c, lower ? jaw : head, k * 0.224 + row * 0.173, u * 0.366);
        if (i && j) patch(hide, ix, n, side === (lower ? -1 : 1));
      }
    }
  }
  for (let j = 0; j < 13; j++) {
    const t = j / 12,
      row = 4.722 + 7.319 * t + 0.061 * Math.sin(j * 6.52);
    shingle(row, 8.625 + 0.175 * Math.cos(t * 6.92), 0.573, 0.847, 0.059 - 0.022 * t);
    if (!shape.young && j > 1) shingle(row - 0.218, 7.145 + 0.465 * t, 0.72, 1.314, 0.054 - 0.012 * t, true);
  }
  for (let i = 0; i < 9; i++) {
    const row = 4.923 + i * 0.729;
    shingle(row, 7.323 - 0.921 * ease((row - 8) / 2.7), 0.792, 0.917, 0.083 - 0.0055 * i);
  }
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      shingle(
        2.38 + 0.751 * i + 0.291 * (j % 2),
        3.51 + 1.263 * j + 0.174 * Math.cos(i * 5.34),
        0.87,
        1.11,
        0.098 - 0.007 * j
      );
    }
}

export function crests(s: Studio, shape: Form, surface: Surface) {
  shields(s, shape, surface);
  for (const side of [-1, 1]) {
    mainHorn(s, side);
    brow(s, side, shape);
    spines(s, side, shape);
    if (s.full) zygoma(s, side, shape, surface);
  }
}
