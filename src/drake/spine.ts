import { CatmullRomCurve3, Color } from 'three';

import { random, V } from '../scene/kit';
import { clamp, ease, mix, PI, TAU } from '../sim/course';
import type { Studio } from './anatomy';
import type { DragonName } from './bonds';
import { point, vec, type Point3, type Ring, type Weight } from './loft';

// Scale height, sweep, breadth, number, webbing. These control the silhouette
// along the spine, separately from each dragon's crown and tail armament.
const crests: Record<DragonName, number[]> = {
  Tairn: [0.89, 0.87, 1.34, 39, 0.42],
  Andarna: [0.25, 0.97, 0.76, 42, 0],
  Feirge: [0.76, 0.76, 1.11, 34, 0.67],
  Aotrom: [0.55, 0.79, 1.4, 33, 0.31],
  Sliseag: [0.94, 0.97, 1.33, 31, 0.32],
  Deigh: [0.84, 0.68, 1.06, 42, 0.4],
  Baide: [0.69, 0.56, 0.97, 32, 0.18],
  Cath: [0.64, 0.83, 0.89, 41, 0.57],
  Glane: [0.58, 0.86, 0.7, 35, 0.21],
  Cuir: [0.48, 0.52, 1.52, 30, 0.51],
  Sgaeyl: [0.97, 0.69, 0.98, 43, 0.22],
  Chradh: [0.56, 0.8, 1.45, 33, 0]
};

export function spine(s: Studio) {
  const { art, full, core, neck, throat, atlas, head, hide, horn, sail, spec } = s;
  const tail: number[] = [];
  const profile: Ring[] = [
    [0, 1.16, -11.9, 0.017, 0.019],
    [0, 1.16, -11.79, 0.118, 0.118],
    [0, 1.22, -10.76, 0.145, 0.151],
    [0, 1.46, -9.16, 0.222, 0.24],
    [0, 1.79, -7.62, 0.339, 0.353],
    [0, 2.22, -6.06, 0.493, 0.476],
    [0, 2.76, -4.59, 0.664, 0.613],
    [0, 3.08, -3.25, 0.837, 0.796],
    [0, 3.2, -2.34, 1.039, 0.989],
    [0, 3.22, -1.71, 1.165, 1.061],
    [0, 3.216, -0.67, 1.124, 1.168],
    [0, 3.264, 0.28, 1.3, 1.356],
    [0, 3.43, 1.22, 1.4, 1.466],
    [0, 3.66, 1.98, 1.254, 1.239],
    [0, 4.046, 2.58, 1.049, 1.102],
    [0, 4.71, 3.06, 0.897, 0.914],
    [0, 5.27, 3.57, 0.759, 0.79],
    [0, 5.64, 4.13, 0.725, 0.709],
    [0, 5.813, 4.72, 0.732, 0.738],
    [0, 5.85, 5.31, 0.599, 0.557],
    [0, 5.83, 5.53, 0.198, 0.204]
  ];
  const [height, sweep, breadth, number, fins] = crests[spec.name];
  const juvenile = spec.name === 'Andarna';
  for (let i = 3; i < profile.length; i++) {
    const r = profile[i];
    const delta = (spec.bulk - 1) * ease((i - 3) / 4) * (0.86 - 0.23 * ease((i - 11) / 6));
    const collar = ease((i - 10) / 5) * (1 - ease((i - 16) / 3.2));
    const mass = juvenile
      ? 0.061
      : spec.name === 'Feirge' || spec.name === 'Glane'
        ? 0.123
        : spec.name === 'Chradh' || spec.name === 'Sliseag' || spec.name === 'Tairn'
          ? 0.361
          : 0.26;
    r[3] *= 1 + delta + mass * collar;
    r[4]! *= 1 + 0.85 * delta + mass * collar * 0.83;
  }
  for (let i = 8; i > 0; i--) {
    const r = profile[i];
    tail.push(art.add([0, r[1], r[2]], tail.at(-1) ?? core, 'Tail ' + (9 - i)));
  }
  // Use the longitudinal station for all the vertices on one section.
  // The plates follow their skin, even when the throat folds during a roar.
  const bind = (t: number): Weight => {
    if (t < 9) {
      if (t <= 1) return tail.at(-1)!;
      const j = 8 - Math.floor(t);
      return [j === 0 ? core : tail[j - 1], tail[j], ease(9 - j - t)];
    }
    if (t < 11.84) return core;
    if (t < 14) return [core, neck, ease((t - 11.84) / 2.16)];
    if (t < 16) return [neck, throat, ease((t - 14) / 2)];
    if (t < 17.72) return [throat, atlas, ease((t - 16) / 1.72)];
    return [atlas, head, ease((t - 17.72) / 1.65)];
  };
  const body = new CatmullRomCurve3(profile.map(vec));
  const radius = new CatmullRomCurve3(
    profile.map(r => V(r[3], r[4]!, 0)),
    false,
    'catmullrom',
    0.48
  );
  const sample = (t: number) => {
    const a = clamp(t / 20),
      c = body.getPoint(a),
      v = body.getTangent(a);
    const { x: w, y: h } = radius.getPoint(a);
    const place = (theta: number, extrude = 0) => {
      const x = Math.sin(theta),
        y = Math.cos(theta);
      const f = 1 + 0.018 * Math.cos(theta * 6 + t * 0.48) + 0.011 * Math.cos(t * 3.37 - 2 * y);
      const d = y * (h * f + extrude);
      return V(x * (w * f + extrude), c.y + v.z * d, c.z - v.y * d);
    };
    return { c, w, h, v, place, b: bind(t) };
  };
  const flank = new Color(spec.hide),
    back = new Color(spec.back),
    breast = new Color(spec.belly);
  const rim = new Color(spec.plate),
    end = new Color(spec.tip),
    ink = new Color(),
    rnd = random(478 + number);
  const n = full ? 40 : 12,
    N = full ? 117 : 23;
  let length = 0,
    last = profile[0][2];
  for (let i = 0; i <= N; i++) {
    const t = (20 * i) / N;
    const a = sample(t);
    length += (a.c.z - last) / Math.max(0.43, a.v.z);
    last = a.c.z;
    for (let j = 0; j <= n; j++) {
      const theta = (TAU * j) / n,
        y = Math.cos(theta);
      const shade =
        (0.96 + 0.077 * Math.cos(t * 3.64 - y) * Math.cos(theta * 8) + 0.063 * Math.sin(t * 12 + y * 6)) *
        (1 - 0.33 * ease((y - 0.33) * 2) - 0.18 * ease((-y - 0.64) * 4));
      ink
        .copy(flank)
        .lerp(back, ease((y - 0.21) * 1.47) * 0.88)
        .lerp(breast, ease((-y - 0.47) * 3.14));
      const id = hide.add(a.place(theta), ink.multiplyScalar(shade), a.b, (j / n) * 4, length * 0.47);
      if (j && i) hide.quad(id - n - 2, id - 1, id, id - n - 1);
      if (j === n) hide.seams.push([id - n, id]);
    }
  }
  // A central keel with swept, ridged blades. The small web at their bases
  // shares the adjacent vertebrae instead of sliding when the head turns.
  let previous: { base: Point3; peak: Point3; b: Weight } | undefined;
  const count = full ? number : Math.round(number * 0.57);
  for (let j = 0; j < count; j++) {
    const t = 3.36 + (15.15 * (j + rnd() * 0.17)) / (count - 1);
    const { w, place, v, b } = sample(t);
    const collar = ease((t - 12.18) / 4.2);
    const peak = height * (0.8 + rnd() * 0.35) * (0.42 + 0.62 * collar) * ease((t - 2.04) / 4);
    const r = Math.min(breadth * (0.104 + 0.027 * collar), w * 0.31);
    const at = (f: number, x: number): Ring => {
      const a = place(0, peak * (f - 0.093) - r * 0.49 * (1 - f));
      const d = peak * sweep * (0.18 * f + 0.81 * f * f);
      return [Math.sin(j * 6.73) * 0.042 * f, a.y - d * v.y, a.z - d * v.z, r * x, r * 1.62 * x];
    };
    const path = full
      ? [at(0, 1.06), at(0.22, 1), at(0.48, 0.731), at(0.75, 0.43), at(1, 0.025)]
      : [at(-0.1, 1.2), at(0.46, 0.75), at(1, 0.04)];
    horn.sweep(
      path,
      full ? 8 : 4,
      f =>
        ink
          .copy(back)
          .lerp(rim, f * 0.91)
          .lerp(end, ease((f - 0.79) * 4) * 0.62),
      b,
      { shape: 0.83, ridge: 0.096 }
    );
    const base = point(place(0)),
      p = point(vec(at(fins, 1)));
    if (fins && t > 13.13 && previous) {
      const a = sail.add(vec(previous.base), back, previous.b, 0.2, 0);
      sail.add(vec(base), back, b, 0.81, 0);
      sail.add(vec(p), rim, b, 0.81, 0.67);
      sail.add(vec(previous.peak), rim, previous.b, 0.2, 0.67);
      sail.quad(a, a + 1, a + 2, a + 3);
    }
    previous = { base, peak: p, b };
  }
  if (!full) return tail;
  // Overlapping articulated shields from belly to chin. The V of each
  // shingle stays raised as the throat swells, with a dark, rolled bevel.
  for (let j = 0; j < 33; j++) {
    const t = 5.89 + j * 0.386;
    const w = mix(0.62, 0.81, ease((t - 8) / 5));
    const base = 0.81 + rnd() * 0.19;
    for (let i = 0; i <= 5; i++) {
      const f = i / 5;
      for (let k = 0; k <= 12; k++) {
        const u = k / 6 - 1,
          a = Math.abs(u);
        const z = t + 0.551 * f + 0.244 * a ** 0.83 * (1 - 0.54 * f);
        const ridge = [0.001, 0.087, 0.086, 0.057, 0.021, -0.036][i];
        const scale = sample(z);
        const extra = ridge * (1 - 0.61 * a * a) + 0.038 * (1 - a) - 0.035 * a ** 6;
        const p = scale.place(PI + w * u * (0.935 + 0.065 * Math.sin(f * PI)), extra);
        ink
          .copy(breast)
          .lerp(flank, 0.27 * a ** 3)
          .multiplyScalar(base * [0.36, 1, 0.97, 0.87, 0.61, 0.46][i] * (1 - 0.21 * a));
        const ix = horn.add(p, ink, scale.b, k / 27, (t + f * 0.62) * 0.35);
        if (i && k) horn.quad(ix - 14, ix - 1, ix, ix - 13);
      }
    }
  }
  // Smaller pointed osteoderms overlap the hide along both sides of the
  // neck, along the back and all the way to the base of the tail blades.
  for (const side of [-1, 1])
    for (let row = 0; row < 5; row++) {
      const count = row > 2 ? 24 : 38;
      for (let j = 0; j < count; j++) {
        const t =
          (row > 2 ? 9.58 : 3.61) + ((j + 0.53 * (row % 2) + rnd() * 0.137) / (count - 0.4)) * (row > 2 ? 8.82 : 14.83);
        const a = (0.299 + row * 0.352 + 0.052 * Math.cos(t * 1.9 + row * 0.46) + rnd() * 0.051) * side;
        const lift = (0.052 + 0.114 * ease((t - 11) / 5.31)) * (1.23 - row * 0.145) * Math.min(1, sample(t).w * 2);
        const width = 0.188 + rnd() * 0.08;
        const len = 0.48 + 0.25 * rnd();
        const value = 0.44 - rnd() * 0.17 + 0.07 * Math.sin(t * 0.9 + row);
        for (let i = 0; i <= 4; i++) {
          const f = i / 4,
            z = t + len * (f - 0.54);
          const p = sample(z);
          for (let k = 0; k <= 4; k++) {
            const lateral = k / 2 - 1,
              u = Math.abs(lateral);
            const depth =
              lift * (1 - 0.52 * u ** 1.43) * (1 - f ** 2) * [1, 0.925, 0.73, 0.32, 0][i] -
              0.03 * (i === 4 ? 2 : 1) * (0.5 + u);
            const theta = a + lateral * width * [0.028, 0.56, 0.957, 1, 0.69][i];
            const pigment = ink
              .copy(row >= 2 ? flank : back)
              .lerp(rim, value + 0.42 * (1 - f))
              .multiplyScalar(1 - 0.24 * u - 0.41 * f);
            const ix = hide.add(p.place(theta, depth), pigment, p.b, (k + row) * 0.047, (f * 0.32 + t) * 0.38);
            if (i && k) hide.quad(ix - 6, ix - 1, ix, ix - 5);
          }
        }
      }
    }
  return tail;
}
