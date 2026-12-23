import { Color } from 'three';

import type { Studio } from './anatomy';
import { type Ring, type Weight } from './loft';
import { random, V } from '../scene/kit';
import { clamp, ease, mix, PI, TAU } from '../sim/course';

// Distances along the last three vertebrae are positive towards the tail.
// Match the neighbouring skin weights, including the bend before the stinger.
function terminal(s: Studio, tail: number[]) {
  const [a, b, c, d] = tail.slice(-4);
  const [A, B, C, D] = [a, b, c, d].map(i => s.art.points[i]);
  const bind = (z: number): Weight =>
    z >= -D.z
      ? d
      : z >= -C.z
        ? [c, d, ease((z + C.z) / (C.z - D.z))]
        : z >= -B.z
          ? [b, c, ease((z + B.z) / (B.z - C.z))]
          : [a, b, ease((z + A.z) / (A.z - B.z))];
  const y = (z: number) =>
    z >= -C.z
      ? mix(C.y, D.y, clamp((z + C.z) / (C.z - D.z)))
      : z >= -B.z
        ? mix(B.y, C.y, (z + B.z) / (B.z - C.z))
        : mix(A.y, B.y, (z + A.z) / (A.z - B.z));
  return { d, bind, y };
}

type End = ReturnType<typeof terminal>;

// Tairn. The iron-black scales wrap the flail, with a ring of raised
// keratin at the root of each spike. Leave a socket for the tail itself.
function mace(s: Studio, { d, bind }: End) {
  const { spec, full, hide, horn } = s;
  hide.sweep(
    [
      [0, 1.32, -9.92, 0.16],
      [0, 1.22, -10.76, 0.191],
      [0, 1.18, -11.32, 0.236],
      [0, 1.17, -11.82, 0.388]
    ],
    full ? 15 : 6,
    t => (t < 0.64 ? spec.hide : spec.plate),
    (_, p) => bind(-p.z),
    { sub: full ? 3 : 1 }
  );
  const mid = V(0, 1.161, -12.039);
  hide.ellipsoid([mid.x, mid.y, mid.z], [0.642, 0.631, 0.651], d, spec.hide, full ? 25 : 8, [0, 0, 0], 1);
  const rnd = random(508),
    n = full ? 35 : 17;
  const ridge = new Color(spec.plate),
    root = new Color(spec.horn),
    tip = new Color(spec.tip),
    c = new Color();
  for (let j = 0; j < n; j++) {
    const z = -1 + (1.87 * (j + 0.5)) / n,
      a = 2.399963 * j + 0.34,
      r = Math.sqrt(1 - z * z);
    const x = r * Math.sin(a),
      y = r * Math.cos(a);
    const at = (t: number, b: number): Ring => [mid.x + x * t, mid.y + y * t, mid.z + z * t, b];
    if (full)
      hide.sweep(
        [at(0.574, 0.133), at(0.622, 0.155), at(0.686, 0.137), at(0.728, 0.083)],
        10,
        t => c.copy(root).lerp(ridge, ease(t * 1.74)),
        d,
        { shape: 0.84 }
      );
    const size = 1.008 + rnd() * 0.19;
    const h = (t: number, b: number) => at(mix(0.621, size, t), b);
    horn.sweep(
      full
        ? [h(0, 0.126), h(0.16, 0.129), h(0.25, 0.104), h(0.58, 0.061), h(1, 0.003)]
        : [h(-0.09, 0.163), h(1, 0.006)],
      full ? 9 : 4,
      (t, a) =>
        c
          .copy(root)
          .lerp(tip, t * t)
          .multiplyScalar(0.92 + 0.1 * Math.cos(a * 3)),
      d,
      { ridge: 0.068 }
    );
  }
}

type Blade = 'Aotrom' | 'Sliseag' | 'Cath' | 'Cuir';
const blades = {
  // Length, width, depth, twist, polished edge. Cath has a flared shoulder.
  Aotrom: [13.82, 0.245, 0.104, -0.55, 0xc09770],
  Sliseag: [13.46, 0.222, 0.134, 0.35, 0xe18170],
  Cath: [13.98, 0.303, 0.119, 0.54, 0xd88965],
  Cuir: [13.63, 0.226, 0.148, -0.27, 0xb2bb69]
} as const;

function dagger(s: Studio, { bind, y }: End, name: Blade) {
  const { full, spec, horn } = s;
  const [length, width, depth, twist, edge] = blades[name];
  const ring = full
    ? [
        [0, 1],
        [-0.246, 0.82],
        [-0.882, 0.088],
        [-1, 0],
        [-0.882, -0.088],
        [-0.246, -0.82],
        [0, -1],
        [0.246, -0.82],
        [0.882, -0.088],
        [1, 0],
        [0.882, 0.088],
        [0.246, 0.82]
      ]
    : [
        [0, 1],
        [-1, 0],
        [0, -1],
        [1, 0]
      ];
  const metal = new Color(spec.plate),
    steel = new Color(spec.back),
    shine = new Color(edge);
  const rows = [
    [9.86, 0.165, 0.162],
    [10.32, 0.181, 0.165],
    [10.77, 0.202, 0.153],
    [11.31, width * (name === 'Cath' ? 0.72 : 1), depth * 1.15],
    [11.79, width, depth],
    [12.26, width * (name === 'Cath' ? 0.96 : 0.82), depth * 0.82],
    [mix(12.26, length, 0.66), width * 0.337, depth * 0.361],
    [length, 0.003, 0.002]
  ];
  // Keep the bevels sharp by not sharing normals across neighbouring facets.
  for (let i = 0; i < ring.length; i++) {
    const bevel = full ? i % 6 === 0 || i % 6 === 5 : i % 2 === 1;
    const facet = new Color().copy(metal).lerp(steel, i % 3 === 1 ? 0.49 : 0.23);
    if (bevel) facet.lerp(shine, full ? 0.67 : 0.22);
    const pigment = new Color();
    for (let j = 0; j < rows.length; j++) {
      const [z, ry, rx] = rows[j],
        t = (z - 9.86) / (length - 9.86);
      const a = 0.174 + twist * ease(t * 1.4),
        cs = Math.cos(a),
        sn = Math.sin(a);
      for (let k = 0; k < 2; k++) {
        const [x0, y0] = ring[(i + k) % ring.length];
        const x = rx * x0,
          h = ry * y0;
        pigment
          .copy(metal)
          .lerp(facet, ease(t * 2.74))
          .lerp(shine, t ** 9 * 0.63);
        const ix = horn.add(
          V(x * cs - h * sn, y(z) + h * cs + x * sn, -z),
          pigment,
          bind(z),
          (i + k) * 0.011,
          t * 0.927
        );
        if (k && j) horn.quad(ix - 3, ix - 1, ix, ix - 2);
      }
    }
  }
}

type Barb = 'Feirge' | 'Deigh' | 'Glane' | 'Sgaeyl';
const barbs = {
  // Pairs, reach, sweep, blade width and first barb position.
  Feirge: [9, 0.502, 0.613, 0.149, 8.96],
  Deigh: [13, 0.464, 0.535, 0.111, 8.68],
  Glane: [9, 0.617, 0.618, 0.103, 9.13],
  Sgaeyl: [12, 0.559, 0.601, 0.139, 8.77]
} as const;

function barbed(s: Studio, { bind, y }: End, name: Barb) {
  const { full, spec, hide, horn } = s;
  const [count, reach, slant, width, start] = barbs[name];
  const n = full ? count : Math.ceil(count * 0.61);
  const spine: Ring[] = [
    [0, 1.46, -9.16, 0.19],
    [0, 1.32, -9.91, 0.196],
    [0, 1.22, -10.76, 0.166],
    [0, 1.16, -11.79, 0.136],
    [0, 1.153, -12.33, 0.088],
    [0, 1.14, -12.77, 0.042],
    [0, 1.164, -13.4, 0.003]
  ];
  hide.sweep(
    spine,
    full ? 13 : 6,
    t => (t > 0.77 ? spec.tip : spec.plate),
    (_, p) => bind(-p.z),
    { sub: full ? 3 : 1, shape: 0.88 }
  );
  const root = new Color(spec.hide),
    plate = new Color(spec.plate),
    light = new Color(spec.tip);
  const leaf = name === 'Feirge',
    rnd = random(379);
  const c = new Color();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1),
      z = mix(start, 12.51, t) + 0.066 * (rnd() - 0.5);
    const spread = 0.89 + 0.132 * Math.sin(t * 4.5) - 0.28 * ease((t - 0.8) / 0.21);
    const length = reach * spread * (0.901 + 0.194 * rnd()),
      r = width * spread * (full ? 1 : 1.26);
    const base = 0.218 - 0.137 * t;
    const set = full ? 4 : 2;
    for (let j = 0; j < set; j++) {
      const a = 0.21 + 0.375 * t + 0.14 * (rnd() - 0.5) + PI * j + (j > 1 ? PI * 0.5 : 0);
      const side = j > 1 ? 0.424 : 1;
      const at = (d: number, f: number, w: number): Ring => [
        Math.sin(a) * d,
        y(z) + Math.cos(a) * d,
        -z - slant * f,
        w * r * (leaf ? 0.466 : 0.628),
        w * r
      ];
      const p = (f: number, v: number, w: number) => at(base + length * v * side, f * side, w * side);
      horn.sweep(
        full
          ? [
              p(-0.35, -0.24, 0.49),
              p(-0.094, 0.04, 1.24),
              p(leaf ? 0.288 : 0.17, 0.509, leaf ? 0.917 : 0.709),
              p(0.559, 0.829, 0.367),
              p(1, 1, 0.018)
            ]
          : [p(-0.27, -0.14, 1), p(0.29, 0.616, 0.717), p(1, 1, 0.032)],
        full ? 8 : 4,
        (t, a) => {
          c.copy(root)
            .lerp(plate, ease(t * 1.81))
            .lerp(light, t ** 3 * 0.86);
          return c.multiplyScalar(0.91 + 0.117 * Math.cos(2 * a));
        },
        bind(z),
        { sub: full && j < 2 ? 2 : 1, shape: leaf ? 0.913 : 0.794, axis: V(Math.sin(a), Math.cos(a), 0) }
      );
    }
  }
}

function stinger(s: Studio, { d, bind }: End) {
  const { full, spec, hide, horn } = s;
  const broad = spec.name === 'Chradh';
  const k = broad ? 1.15 : 1;
  const bulb: Ring[] = [
    [0, 1.31, -10, 0.153],
    [0, 1.224, -10.76, 0.204],
    [0, 1.17, -11.18, 0.225],
    [0, 1.16, -11.44, 0.31 * k],
    [0, 1.17, -11.78, 0.367 * k],
    [0, 1.225, -12.08, 0.289 * k],
    [0, 1.31, -12.37, 0.126]
  ];
  const color = new Color(),
    plate = new Color(spec.plate),
    shell = new Color(spec.hide);
  hide.sweep(
    bulb,
    full ? 22 : 7,
    (t, a) => color.copy(shell).lerp(plate, ease((t - 0.28) * 3) * (0.7 + 0.18 * Math.cos(a * 6))),
    (_, p) => bind(-p.z),
    { sub: full ? 4 : 1, ridge: 0.045, shape: 0.92 }
  );
  if (full) {
    for (let i = 0; i < 4; i++) {
      const [, h, z, r] = bulb[2 + i];
      const [, y, b, w] = bulb[3 + i];
      for (let j = 0; j < 9; j++) {
        const a = ((j + i * 0.5) * TAU) / 9;
        const at = (t: number, d: number, x: number): Ring => {
          const v = d * mix(r, w, t);
          return [v * Math.sin(a), mix(h, y, t) + v * Math.cos(a), mix(z, b, t), x, x * 0.45];
        };
        hide.sweep(
          [at(-0.3, 0.79, 0.047), at(0.34, 0.98, 0.123), at(0.73, 1.072, 0.11), at(1.29, 1.1, 0.012)],
          7,
          j % 3 ? spec.plate : spec.hide,
          (_, p) => bind(-p.z),
          { axis: V(Math.sin(a), Math.cos(a), 0), shape: 0.81 }
        );
      }
    }
  }
  const base = new Color(spec.claw),
    tip = new Color(spec.tip);
  const hook: Ring[] = [
    [0, 1.223, -12.116, 0.213 * k],
    [0, 1.314, -12.343, 0.163 * k],
    [0, 1.433, -12.579, 0.115],
    [0, 1.613, -12.788, 0.082],
    [0, 1.86, -12.963, 0.047],
    [0, 2.093, -13.018, 0.02],
    [0, broad ? 2.392 : 2.23, broad ? -12.953 : -13.019, 0.002]
  ];
  horn.sweep(hook, full ? 14 : 5, t => color.copy(base).lerp(tip, t ** 4 * 0.49), d, {
    sub: full ? 4 : 1,
    shape: 0.88,
    ridge: 0.041
  });
}

function plume(s: Studio, { d, bind, y }: End) {
  const { art, spec, full, hide, sail, horn } = s;
  const quill = art.add([0, y(11.79), -11.79], d, 'Quill');
  const fringe = art.add([0, 1.091, -13.052], quill, 'Vanes');
  const flex = (z: number): Weight =>
    z < 11.68 ? bind(z) : z < 12.31 ? [d, quill, ease((z - 11.68) / 0.63)] : [quill, fringe, ease((z - 12.75) / 0.966)];
  const c = new Color(),
    amber = new Color(spec.hide),
    honey = new Color(spec.plate),
    light = new Color(0xffeab7);
  hide.sweep(
    [
      [0, 1.233, -10.59, 0.13],
      [0, 1.162, -11.426, 0.151],
      [0, 1.15, -11.771, 0.151],
      [0, 1.09, -12.004, 0.109],
      [0, 0.981, -12.69, 0.008]
    ],
    full ? 12 : 5,
    t => c.copy(amber).lerp(honey, t),
    (_, p) => flex(-p.z),
    { sub: full ? 3 : 1 }
  );
  const count = full ? 17 : 7;
  for (let i = 0; i < count; i++) {
    const central = i === 0,
      sign = i % 2 ? -1 : 1,
      pair = Math.ceil(i * 0.5);
    const k = pair / Math.ceil((count - 1) * 0.5),
      a = 2.4 * i;
    const axis = central ? 0.85 : 1.028 + 0.51 * Math.cos(a);
    const z0 = 10.81 + 0.51 * k,
      span = central ? 3.924 : 3.66 - 1.226 * k + 0.211 * Math.cos(a * 5);
    const spread = central ? 0 : sign * (0.029 + 0.568 * k);
    const curl = 0.213 + 0.127 * Math.sin(a * 2);
    const n = full ? 21 : 7,
      across = full ? 6 : 2;
    const at = (t: number, r: number): Ring => {
      const z = z0 + span * t;
      const radiate = ease(t * 1.916) * spread * (1 - 0.321 * t * t);
      const w = (central ? 0.284 : 0.217 - 0.061 * k) * Math.max(0, Math.sin(t * PI)) ** 0.666 * ease(t * 4.4);
      const cut = 0.947 + 0.07 * Math.cos(14.67 * t + 2 * a) - 0.172 * Math.abs(r) ** 4 * Math.sin(61 * t + a);
      const folded = 0.05 * Math.cos(t * 5.89 + a) * t;
      const off = r * w * cut;
      const x = 0.167 * Math.cos(a) * ease(t * 2.37) + off * Math.cos(axis) + folded;
      const h = y(z) + radiate - curl * Math.sin(PI * t) + 0.116 * t * t + off * Math.sin(axis);
      return [x, h, -z - 0.548 * Math.abs(r) * w, 0.016 * (1 - t * 0.94)];
    };
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      for (let l = 0; l <= across; l++) {
        const r = (l / across) * 2 - 1;
        const [x, h, z] = at(t, r);
        c.copy(amber)
          .lerp(honey, 0.3 + 0.39 * t)
          .lerp(light, t * t * 0.53 + 0.17 * Math.abs(r));
        c.multiplyScalar((0.82 + 0.18 * Math.cos(a * 2 + t * 3 - r)) * (0.914 + 0.1 * Math.sin(73 * t + a)));
        const ix = sail.add(V(x, h, z), c, flex(-z), 0.014 * i + r * 0.046, t * 0.733);
        if (j && l) sail.quad(ix - across - 2, ix - across - 1, ix, ix - 1);
      }
    }
    if (full) {
      horn.sweep(
        Array.from({ length: n + 1 }, (_, j) => at(j / n, 0)),
        4,
        t => c.copy(honey).lerp(light, 0.16 + 0.84 * t),
        (_, p) => flex(-p.z)
      );
      // Fine curved barbs float just beyond the vanes. They use the
      // same flexible quill joints as the shaft along their full length.
      for (let j = 0; j < 9; j++) {
        const from = 0.169 + j * 0.076 + 0.019 * Math.cos(a + j * 2.36);
        for (let l = 0; l <= 4; l++) {
          const f = l / 4;
          for (let k = 0; k < 2; k++) {
            const r = sign * (0.604 + 0.799 * f + 0.113 * (k - 0.5) * (1 - f));
            const [x, h, z] = at(from + f * 0.172, r);
            c.copy(honey).lerp(light, 0.39 + 0.49 * f);
            const ix = sail.add(V(x, h, z), c, flex(-z), k * 0.05, f * 0.44);
            if (l && k) sail.quad(ix - 3, ix - 2, ix, ix - 1);
          }
        }
      }
    }
  }
  return [quill, fringe];
}

/** The terminal silhouette stays in the flying model even at distance. */
export function tip(s: Studio, tail: number[]): number[] {
  const end = terminal(s, tail);
  const { name } = s.spec;
  switch (name) {
    case 'Andarna':
      return plume(s, end);
    case 'Tairn':
      mace(s, end);
      break;
    case 'Baide':
    case 'Chradh':
      stinger(s, end);
      break;
    case 'Aotrom':
    case 'Sliseag':
    case 'Cath':
    case 'Cuir':
      dagger(s, end, name);
      break;
    case 'Feirge':
    case 'Deigh':
    case 'Glane':
    case 'Sgaeyl':
      barbed(s, end, name);
      break;
  }
  return [];
}
