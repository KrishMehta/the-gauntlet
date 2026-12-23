import { Color } from 'three';

import { V } from '../scene/kit';
import { ease, mix, PI } from '../sim/course';
import type { DragonName } from './bonds';
import type { Studio } from './anatomy';
import type { Point3, Ring, Weight } from './loft';

const cross = (a: number, c: number, t: number): Weight => [a, c, ease(t)];

function toes(s: Studio, x: number, y: number, z: number, paw: number, front: boolean, sign: number) {
  const { spec, hide, horn, full } = s;
  const juvenile = spec.name === 'Andarna';
  const broad = (front ? 1.075 : 0.93) * (0.58 + 0.42 * spec.bulk);
  const talon = juvenile ? 0.4 : spec.name === 'Tairn' ? 1.18 : spec.name === 'Sgaeyl' ? 1.15 : 1;
  const nail = new Color(spec.claw),
    ridge = new Color(spec.tip),
    tone = new Color();
  const digits = front || juvenile ? 4 : 3;
  const pad = new Color(spec.hide),
    light = new Color(spec.plate);
  if (juvenile) pad.lerp(new Color(spec.belly), 0.47);
  hide.ellipsoid(
    [x, y + 0.02, z + 0.083],
    [0.562 * broad, y + 0.02, 0.662 * broad],
    paw,
    pad,
    full ? 17 : 7,
    [0, sign * 0.067, 0],
    0.855
  );
  for (let j = 0; j < digits; j++) {
    const u = (j / (digits - 1) - 0.5) * 2,
      a = Math.abs(u),
      side = u * broad;
    const xx = x + 0.436 * side,
      zz = z + (0.657 - 0.158 * a + 0.046 * u * sign) * broad;
    const size = (front ? 0.171 : 0.193) * broad * (1.08 - 0.055 * a);
    const p = (dx: number, h: number, d: number, w: number, k = 1): Ring => [
      xx + side * dx,
      h,
      zz + d * broad,
      w * size,
      w * 0.165 * k
    ];
    const rings = [
      p(-0.234, 0.306, -0.547, 0.73),
      p(-0.072, 0.265, -0.222, 1.04, 1.13),
      p(0.003, 0.217, -0.016, 1.087, 1.12),
      p(0.045, 0.231, 0.113, 1.051, 1.17),
      p(0.081, 0.204, 0.221, 0.932, 1.081),
      p(0.098, 0.194, 0.271, 0.59, 1)
    ];
    hide.sweep(
      rings,
      full ? 12 : 5,
      (f, h) =>
        tone
          .copy(pad)
          .lerp(light, 0.31 * ease(1 - Math.abs(0.62 - f) * 4))
          .multiplyScalar((0.71 + 0.29 * ease(Math.cos(h) + 0.41)) * (1 - 0.26 * ease((f - 0.833) * 6.17))),
      paw,
      { sub: full ? 2 : 1, shape: 0.86, scale: 0.85 }
    );
    if (full)
      for (let k = 0; k < 3; k++) {
        // A short ridge immediately behind each nail marks the folded skin.
        const h = 0.336 + 0.061 * Math.sin(k * 0.94 + 0.29),
          a = (k - 1) * 0.084;
        hide.sweep(
          [
            p(-0.015 + a * 0.15, h - 0.058, a + 0.154, 0.48, 0.39),
            p(0.019 + a * 0.15, h, a + 0.091, 0.814, 0.28),
            p(0.021 + a * 0.15, h - 0.007, a + 0.021, 0.792, 0.29),
            p(0.012 + a * 0.15, h - 0.055, a - 0.054, 0.39, 0.26)
          ],
          7,
          f =>
            tone
              .copy(pad)
              .lerp(light, 0.41 * f)
              .multiplyScalar(0.94),
          paw,
          { shape: 0.87 }
        );
      }
    const claw = [
      p(0.041, 0.193, 0.131, 0.61, 0.72),
      p(0.088, 0.235, 0.202, 0.771, 0.8),
      p(0.102, 0.252, 0.235 + 0.051 * talon, 0.72, 0.72),
      p(0.118, 0.248, 0.235 + 0.166 * talon, 0.62, 0.591),
      p(0.146, 0.181, 0.24 + 0.278 * talon, 0.4, 0.357),
      p(0.163, 0.106, 0.244 + 0.332 * talon, 0.191, 0.178),
      p(0.158, 0.014, 0.252 + 0.354 * talon, 0.012, 0.011)
    ];
    horn.sweep(
      full ? claw : [claw[0], claw[3], claw[6]],
      full ? 11 : 5,
      (f, h) =>
        tone
          .copy(nail)
          .lerp(ridge, 0.12 * ease(f * 3) + 0.22 * f ** 4)
          .multiplyScalar(0.84 + 0.116 * Math.cos(h * 7) + 0.074 * Math.sin(h * 11 + f)),
      paw,
      { sub: full ? 2 : 1, shape: 0.826, ridge: 0.017, scale: 1.05 }
    );
  }
}

// Individual stance in metres. Positive stride advances the right forepaw
// and left hind paw. The long-boned fliers keep their feet closer together.
const stance: Record<DragonName, [number, number, number]> = {
  // half-width adjustment, stride, reach
  Tairn: [0.283, -0.37, 0.153],
  Andarna: [-0.14, 0.373, 0.051],
  Feirge: [-0.176, 0.154, -0.14],
  Aotrom: [0.131, 0.363, 0.136],
  Sliseag: [0.243, -0.317, 0.119],
  Deigh: [0.042, 0.286, 0.072],
  Baide: [0.239, -0.344, 0.227],
  Cath: [-0.065, 0.118, -0.31],
  Glane: [-0.157, -0.22, 0.132],
  Cuir: [0.14, 0.254, 0.278],
  Sgaeyl: [0.318, -0.381, 0.266],
  Chradh: [0.323, 0.334, 0.021]
};

export function leg(s: Studio, u: number, front: boolean) {
  const { art, full, core, hide, horn, spec } = s;
  const axis = front ? -1 : 1;
  const root: Point3 = front ? [u * 0.97, 3.74, 1.45] : [u * 0.862, 3.37, -1.67];
  const knee: Point3 = front ? [u * 1.58, 2.19, 0.916] : [u * 1.54, 2.08, -0.589];
  const hock: Point3 = front ? [u * 1.735, 0.79, 2.395] : [u * 1.756, 0.95, -2.531];
  const foot: Point3 = front ? [u * 1.84, 0.272, 2.937] : [u * 1.757, 0.282, -1.749];
  const [span, stride, reach] = stance[spec.name];
  const step = front ? reach + u * stride : -0.065 - u * stride * 0.68;
  const spread = u * span * (front ? 1 : 0.52);
  knee[0] += spread * 0.5;
  knee[2] += step * 0.361;
  hock[0] += spread * 0.81;
  hock[2] += step * 0.81;
  foot[0] += spread;
  foot[2] += step;
  const shoulder = art.add(root, core, front ? 'Shoulder' : 'Hip');
  const elbow = art.add(knee, shoulder, front ? 'Elbow' : 'Knee');
  const wrist = art.add(hock, elbow, 'Hock');
  const paw = art.add(foot, wrist, 'Foot');
  const avg = (a: Point3, b: Point3, k: number, r: number, h = r): Ring => [
    mix(a[0], b[0], k),
    mix(a[1], b[1], k),
    mix(a[2], b[2], k),
    r,
    h
  ];
  const young = spec.name === 'Andarna';
  const muscle = young ? 1 : 1 + 0.082 * spec.bulk;
  const a = (front ? 0.795 : 0.906) * spec.bulk * muscle,
    b = (front ? 0.5 : 0.446) * (0.29 + 0.71 * spec.bulk) * muscle;
  const skin = new Color(spec.hide),
    scale = new Color(spec.plate),
    back = new Color(spec.back),
    tip = new Color(spec.tip);
  const tone = new Color();
  const underLeg = (f: number): Weight => cross(elbow, wrist, (f - 0.631) * 5.3);
  const bind = (f: number): Weight =>
    f < 0.135
      ? cross(core, shoulder, f / 0.135)
      : f < 0.42
        ? cross(shoulder, elbow, (f - 0.274) * 5.5)
        : f < 0.838
          ? underLeg(f)
          : cross(wrist, paw, (f - 0.838) * 6.36);
  // The skin widens across the deltoid and forearm and then narrows into
  // two cords above the wrist. Do not let shoulder plates ride the elbow.
  hide.sweep(
    [
      [root[0] - 0.28 * u, root[1] + 0.258, root[2], a * 0.44, a * 0.68],
      avg(root, knee, 0.07, a * 0.895, a * 1.045),
      avg(root, knee, 0.295, a, a * 1.074),
      avg(root, knee, 0.548, a * 0.876, a * 0.944),
      avg(root, knee, 0.837, b * 1.14, b * 1.21),
      [...knee, b * 1.085, b * 1.13],
      avg(knee, hock, 0.221, b * 1.182, b * 1.235),
      avg(knee, hock, 0.497, b * 1.007, b * 0.967),
      avg(knee, hock, 0.792, b * 0.785, b * 0.761),
      [...hock, b * 0.782, b * 0.817],
      avg(hock, foot, 0.437, b * 0.799, b * 0.794),
      [foot[0], foot[1] + 0.118, foot[2] - 0.054, b * 0.871, 0.284],
      [foot[0], foot[1], foot[2] + 0.163, 0.297, 0.15]
    ],
    full ? 23 : 8,
    (t, angle) => {
      const side = u * Math.sin(angle);
      return tone
        .copy(skin)
        .lerp(back, 0.44 * ease((t - 0.693) * 4) + 0.22 * (1 - ease(t * 6)))
        .lerp(scale, 0.18 * ease((side + 0.18) * 1.24))
        .multiplyScalar(
          (0.91 + 0.091 * Math.sin(47 * t + angle * 6) + 0.067 * Math.cos(26 * t)) * (0.71 + 0.29 * ease(side + 0.98))
        );
    },
    bind,
    { sub: full ? 3 : 1, ridge: 0.039, shape: 0.932, axis: V(0, 0, 1), scale: 0.51 }
  );
  toes(s, ...foot, paw, front, u);
  if (full) {
    const at = (k: number, angle: number, offset: number): Point3 => {
      const p = avg(knee, hock, k, 0);
      const size = b * (0.829 + 0.295 * Math.cos(PI * k) + 0.103 * Math.sin(PI * k));
      const dx = Math.sin(angle),
        dy = Math.cos(angle);
      return [
        p[0] + dx * (size + offset),
        p[1] + dy * (size + offset) * 0.742,
        p[2] - axis * dy * (size + offset) * 0.67
      ];
    };
    for (let k = 0; k < 8; k++) {
      const t = 0.125 + 0.101 * k;
      const bone = underLeg((t * 4 + 5) / 12);
      for (const sign of [-1, 0, 1]) {
        const a = sign * 0.735 + 0.091 * u;
        // Swept overlapping knuckle scales follow the changing tendon radius.
        const r = b * (0.286 - 0.065 * t);
        const samples: Ring[] = [
          [...at(t + 0.099, a, 0.085), 0.012, 0.009],
          [...at(t + 0.014, a, 0.009), r * 1.42, r * 0.679],
          [...at(t - 0.062, a, -0.069), r * 1.22, r * 0.78],
          [...at(t - 0.107, a, -0.16), r * 0.4, r * 0.23]
        ];
        hide.sweep(
          samples,
          8,
          f =>
            tone
              .copy(skin)
              .lerp(scale, (1 - f) * 0.655)
              .multiplyScalar(1 - 0.33 * f),
          bone,
          { twist: 0.087 * sign, shape: 0.82, scale: 0.85 }
        );
      }
    }
    const scaleSize = young ? 0.4 : spec.name === 'Chradh' || spec.name === 'Sliseag' ? 1.14 : 1;
    for (let j = 0; j < 6; j++) {
      const t = 0.112 + 0.091 * j,
        center = avg(root, knee, t, 0);
      const p = center[0] + u * a * (0.668 + 0.224 * Math.sin(PI * t * 1.67));
      const len = (0.21 + 0.046 * Math.cos(j * 3.815)) * scaleSize;
      const r = a * (0.316 - 0.013 * j);
      hide.sweep(
        [
          [p - u * 0.135, center[1] - 0.254, center[2] + 0.133, r * 0.48, r * 0.617],
          [p + u * 0.017, center[1] - 0.069, center[2], r * 0.725, r * 1.33],
          [p + u * 0.619 * len, center[1] + 0.077, center[2] - 0.137, r * 0.51, r],
          [p + u * len, center[1] + 0.214, center[2] - 0.235, r * 0.047, 0.022]
        ],
        11,
        f =>
          tone
            .copy(skin)
            .lerp(scale, f * f * 0.689)
            .lerp(back, (1 - f) ** 3 * 0.77),
        shoulder,
        { sub: 2, ridge: 0.023 }
      );
    }
    const spur = (front ? 0.68 : 0.47) * scaleSize;
    horn.sweep(
      [
        [knee[0], knee[1] + 0.08, knee[2] + axis * 0.1, 0.246],
        [knee[0] + u * 0.11, knee[1] + 0.127, knee[2] + axis * 0.29, 0.203],
        [knee[0] + u * 0.186, knee[1] + 0.241, knee[2] + axis * spur, 0.061],
        [knee[0] + u * 0.23, knee[1] + 0.338, knee[2] + axis * (spur + 0.062), 0.006]
      ],
      10,
      f =>
        tone
          .copy(back)
          .lerp(scale, f)
          .lerp(tip, 0.53 * f ** 3),
      elbow,
      { sub: 2 }
    );
  }
  const rest = [shoulder, elbow, wrist, paw].map(j => art.bones[j].position.clone());
  return { front, u, shoulder, elbow, wrist, paw, rest, foot };
}
