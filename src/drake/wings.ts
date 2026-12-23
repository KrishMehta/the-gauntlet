import * as T from 'three';

import { V } from '../scene/kit';
import { clamp, ease, mix, PI } from '../sim/course';
import { point, vec, type Point3, type Ring, type Weight } from './loft';
import type { Studio } from './anatomy';
import type { DragonName } from './bonds';

// Span measured from the shoulder, chord, wrist height offset, depth
// of each trailing scallop, length of the thumb claw, sweep and extent of
// the leading finger. In flight those last two define the wingtip silhouette.
const plan: Record<DragonName, [number, number, number, number, number, number, number]> = {
  Tairn: [1.06, 1.11, 0.411, 0.143, 1.19, 0.235, 0.35],
  Andarna: [0.698, 0.78, 0.37, 0.221, 0.65, 0.82, -1.21],
  Feirge: [1.04, 0.967, 0.28, 0.169, 1.04, -1.24, 0.611],
  Aotrom: [0.98, 1, 0.097, 0.138, 0.96, 0.335, -0.41],
  Sliseag: [1.02, 1.076, 0.21, 0.176, 1.14, 0.546, 0.31],
  Deigh: [1.03, 1.04, 0.12, 0.131, 1.07, -0.674, 0.713],
  Baide: [0.957, 0.948, 0.421, 0.19, 1.11, -0.857, -0.131],
  Cath: [0.989, 1.054, 0.555, 0.116, 0.923, 0.829, -0.71],
  Glane: [1.086, 0.922, -0.129, 0.197, 1.01, -1.675, 0.957],
  Cuir: [0.972, 1.093, 0.487, 0.136, 0.991, 0.128, -0.72],
  Sgaeyl: [1.089, 1.046, 0.237, 0.181, 1.18, -0.967, 0.643],
  Chradh: [1.013, 1.13, 0.644, 0.122, 1.11, -0.211, -0.094]
};

// The broad-winged adults drape the wrist further down the flank.
// Scorpion tails require room to rise inside the leading edge.
const rest: Record<DragonName, number> = {
  Tairn: 0.637,
  Andarna: 0.535,
  Feirge: 0.669,
  Aotrom: 0.683,
  Sliseag: 0.632,
  Deigh: 0.586,
  Baide: 0.478,
  Cath: 0.773,
  Glane: 0.557,
  Cuir: 0.743,
  Sgaeyl: 0.625,
  Chradh: 0.473
};

function span(a: Weight, b: Weight, t: number): Weight {
  const pair = (w: Weight) =>
    typeof w === 'number' ? [w, w, 0] : Array.isArray(w) ? w : [w.ids[0], w.ids[1], w.amount[1]];
  const [i, j, q] = pair(a),
    [k, l, r] = pair(b);
  return { ids: [i, j, k, l], amount: [(1 - t) * (1 - q), (1 - t) * q, t * (1 - r), t * r] };
}

export function makeWing(s: Studio, u: number) {
  const { art, full, core, hide, horn, sail, spec } = s;
  const [reach, chord, arch, split, talon, sweep, lead] = plan[spec.name];
  const p = (x: number, y: number, z: number): Point3 => [
    u * (0.911 + (x - 0.911) * reach),
    4.053 + (y - 4.053) * Math.sqrt(reach) + arch * ease((x - 1) / 5),
    1.171 + (z - 1.171) * chord + sweep * ease((x - 6.42) / 10)
  ];
  const root = p(0.911, 4.053, 1.171),
    elbow = p(3.573, 4.994, -0.42),
    wrist = p(6.411, 5.735, 2.841);
  const upper = art.add(root, core, 'Wing root');
  const lower = art.add(elbow, upper, 'Wing elbow');
  const carpal = art.add(wrist, lower, 'Wing wrist');
  const dark = new T.Color(spec.back),
    hideTone = new T.Color(spec.hide),
    scale = new T.Color(spec.plate);
  const nail = new T.Color(spec.claw),
    light = new T.Color(spec.tip),
    web = new T.Color(spec.wing);
  const shade = new T.Color();
  const hand = spec.bulk ** 0.74 * reach ** 0.4;
  const arm = (t: number): Weight =>
    t < 0.17
      ? [core, upper, ease(t * 6)]
      : t < 0.56
        ? [upper, lower, ease((t - 0.39) * 6.06)]
        : [lower, carpal, ease((t - 0.89) * 8.1)];
  const bone = (x: number, y: number, z: number, r: number, d = r): Ring => [...p(x, y, z), r * hand, d * hand];
  const path: Ring[] = [
    bone(0.911, 4.053, 1.171, 0.555, 0.501),
    bone(1.685, 4.331, 0.854, 0.5, 0.534),
    bone(2.331, 4.613, 0.291, 0.393, 0.516),
    bone(3.111, 4.856, -0.262, 0.259, 0.316),
    bone(3.573, 4.994, -0.42, 0.281),
    bone(4.091, 5.135, -0.018, 0.299, 0.325),
    bone(4.872, 5.337, 0.93, 0.277),
    bone(5.798, 5.609, 2.163, 0.184),
    bone(6.411, 5.735, 2.841, 0.203)
  ];
  const limb = new T.CatmullRomCurve3(path.map(vec));
  hide.sweep(
    path,
    full ? 16 : 7,
    (t, a) =>
      shade
        .copy(hideTone)
        .lerp(dark, 0.12 + 0.47 * ease(t * 1.84))
        .lerp(scale, 0.4 * ease((Math.cos(a) - 0.46) * 2)),
    arm,
    { sub: full ? 4 : 1, shape: 0.88, ridge: 0.024 }
  );
  horn.sweep(
    [bone(3.573, 4.994, -0.42, 0.259), bone(3.84, 5.106, -0.686, 0.158), bone(4.382, 5.319, -1.347, 0.007)],
    full ? 10 : 4,
    t => shade.copy(dark).lerp(light, t ** 3 * 0.77),
    upper,
    { sub: full ? 3 : 1 }
  );
  if (full) {
    // Scutes on the extensor muscles, graduating into the thin forearm.
    for (let i = 0; i < 6; i++) {
      const t = 0.146 + 0.059 * i,
        q = limb.getPoint(t),
        r = hand * (0.594 - 0.061 * i);
      const at = (f: number, d: number, w: number): Ring => [
        q.x + u * f * r,
        q.y + d * r,
        q.z - f * r * 0.87,
        w * r,
        w * r * 0.693
      ];
      hide.sweep(
        [at(-0.41, 0.655, 0.235), at(-0.063, 0.867, 0.44), at(0.396, 1.01, 0.318), at(0.997, 1.138, 0.025)],
        9,
        i % 2 === 0 ? scale : hideTone,
        arm(t),
        { sub: 2, shape: 0.811 }
      );
    }
  }
  // The enlarged wrist ends in a recurved claw above the five flight fingers.
  hide.ellipsoid(wrist, [0.324 * hand, 0.294 * hand, 0.39 * hand], carpal, hideTone, full ? 14 : 6);
  const hook = (x: number, y: number, z: number, r: number): Ring => [
    wrist[0] + u * x * talon,
    wrist[1] + y * talon,
    wrist[2] + z * talon,
    r * hand,
    r * hand * 1.182
  ];
  horn.sweep(
    [
      hook(-0.17, 0.013, -0.218, 0.14),
      hook(0.033, 0.144, 0.079, 0.203),
      hook(0.122, 0.221, 0.322, 0.161),
      hook(0.152, 0.208, 0.526, 0.111),
      hook(0.135, 0.091, 0.701, 0.068),
      hook(0.091, -0.173, 0.799, 0.005)
    ],
    full ? 13 : 5,
    t =>
      shade
        .copy(hideTone)
        .lerp(nail, ease((t - 0.211) * 2.79))
        .lerp(light, t ** 5 * 0.55),
    carpal,
    { sub: full ? 4 : 1, shape: 0.82, ridge: 0.041 }
  );
  const spars: [Point3, Point3][] = [
    [p(10.141 + 0.24 * lead, 5.991, 3.471), p(16.426 + lead, 4.593 + (spec.name === 'Glane' ? 1.03 : 0), 1.36)],
    [p(9.481, 5.891, 1.894), p(14.851, 4.266, -1.838)],
    [p(8.556, 5.811, 0.228), p(12.367, 3.915, -4.817)],
    [p(7.147, 5.463, -1.094), p(8.211, 3.268, -6.593)],
    [p(5.632, 5.048, -1.421), p(4.437, 3.326, -6.796)]
  ];
  const digits = spars.map(([knuckle, tip], j) => {
    const bone = art.add(wrist, carpal, 'Wing ray ' + j);
    const joint = art.add(knuckle, bone, 'Finger ' + j);
    const q0 = vec(wrist),
      q1 = vec(knuckle),
      q2 = vec(tip);
    const path = new T.CatmullRomCurve3([
      q0,
      q1,
      q1
        .clone()
        .lerp(q2, 0.66)
        .add(V(0.113 * u, 0.29, 0.109)),
      q2
    ]);
    const bind = (t: number): Weight => [bone, joint, ease((t - 0.293) * 9.52)];
    const at = (t: number) => path.getPoint(t);
    const r = (j === 0 ? 0.231 : 0.133) * hand;
    const nodes = Array.from({ length: full ? 19 : 6 }, (_, n): Ring => {
      const t = n / (full ? 18 : 5),
        thick = r * (1 - t * 0.878) * (0.843 + 0.29 * ease(1 - Math.abs(t - 0.33) * 19)) + 0.009;
      return [...point(at(t)), thick, thick * 0.914];
    });
    hide.sweep(
      nodes,
      full ? 10 : 4,
      (t, a) => shade.copy(dark).lerp(hideTone, 0.451 + 0.184 * Math.cos(a) + 0.29 * t),
      t => bind(t),
      { scale: 0.94 }
    );
    if (full) {
      hide.ellipsoid(knuckle, [r * 0.961, r * 0.905, r * 0.977], joint, hideTone, 9);
      if (j === 0)
        horn.sweep(
          [
            [...knuckle, 0.115],
            [q1.x + 0.243 * u, q1.y + 0.129, q1.z + 0.268, 0.078],
            [q1.x + 0.422 * u, q1.y + 0.206, q1.z + 0.346, 0.003]
          ],
          8,
          t => shade.copy(nail).lerp(light, t * t * 0.72),
          joint,
          { sub: 3 }
        );
    }
    const tipPoint = q2
      .clone()
      .sub(at(0.92))
      .multiplyScalar(0.732 * talon)
      .add(q2);
    tipPoint.y -= 0.131;
    horn.sweep(
      [
        [...point(at(0.965)), 0.055],
        [...tip, 0.042],
        [...point(tipPoint), 0.003]
      ],
      full ? 7 : 3,
      t => shade.copy(nail).lerp(light, t * t),
      joint
    );
    return { bone, joint, at, bind };
  });

  // Carry the proximal panel back along the actual forearm, including the
  // joint weights. This keeps it attached even with a fully flexed wrist.
  const spine = new T.CatmullRomCurve3([
    vec(elbow),
    V(2.813 * u, 4.314, -0.575),
    V(0.766 * u, 3.741, -1.044),
    V(0.328 * u, 3.25, -2.031)
  ]);
  const inner = {
    at: (t: number) => (t < 0.5 ? limb.getPoint(1 - t) : spine.getPoint((t - 0.5) * 2)),
    bind: (t: number): Weight =>
      t < 0.5
        ? arm(1 - t)
        : t < 0.566
          ? [upper, lower, 0.5 * (1 - ease((t - 0.5) * 15.16))]
          : [upper, core, ease((t - 0.566) * 4.39)]
  };
  const rays = [...digits, inner];
  const tissue = dark.clone().lerp(web, 0.139),
    vein = tissue.clone().lerp(hideTone, 0.37);
  const scar = new T.Color(0xce9e85);
  const worn = spec.name === 'Tairn' || spec.name === 'Chradh';
  for (let j = 0; j < rays.length - 1; j++) {
    const a = rays[j],
      b = rays[j + 1];
    const across = full ? 20 : 6,
      along = full ? 32 : 8;
    const scars = full && worn && u === 1 && (j === 2 || (spec.name === 'Tairn' && j === 1));
    const branches = Array.from({ length: 3 }, (_, i) => 0.236 + 0.171 * i + 0.018 * Math.sin(j * 5.64 + i));
    const curve = (t: number, k: number) => {
      const gap = clamp(Math.sin(k * PI));
      const tear = worn && j === 3 ? 0.073 * ease(1 - 12 * Math.abs(k - (u > 0 ? 0.32 : 0.68))) : 0;
      const chip = worn ? 0.023 * Math.sin(k * PI * 13 + j * 3.96 + u) * gap : 0;
      const tt = t - t ** 5 * (gap ** 0.75 * split * (j === 4 ? 1.185 : 1) + tear + chip);
      const q = a.at(tt).lerp(b.at(tt), k);
      q.y += gap * (0.099 + 0.307 * t) * Math.sin(t * 2.816);
      q.y += 0.051 * Math.sin(k * PI * 7 + 2 * t) * t * gap;
      return q;
    };
    const bind = (t: number, k: number) => span(a.bind(t), b.bind(t), k);
    for (let m = 0; m <= along; m++) {
      for (let n = 0; n <= across; n++) {
        let k = n / across,
          t = m / along,
          mark = 0;
        if (scars) {
          // Compress two crossing strips of membrane into healed ridges.
          // They are part of the surface, so no decal can lift on a fold.
          const x = k - 0.5,
            y = t - 0.5;
          const dx = x * (0.108 + 0.892 * ease(Math.abs(x) * 3.1));
          const dy = y * (0.126 + 0.874 * ease(Math.abs(y) * 4.9));
          k = mix(k, 0.5 + dx, Math.sin(t * PI));
          t = mix(t, 0.5 + dy, Math.sin(k * PI));
          k += 4 * k * (1 - k) * Math.sin(t * PI) * (-0.534 * dy + 0.009 * Math.sin(36 * dy));
          t += 4 * t * (1 - t) * Math.sin(k * PI) * (0.277 * dx + 0.006 * Math.sin(30 * dx));
          if (!x) mark = (j === 2 ? 0.54 : 0.271) * ease((0.221 - Math.abs(y + 0.052)) / 0.144);
          if (!y) mark = (j === 2 ? 0.61 : 0.279) * ease((0.343 - Math.abs(x - 0.046)) / 0.201);
        }
        const gap = clamp(Math.sin(k * PI)),
          p = curve(t, k);
        p.y += mark * 0.061;
        // Tapering blood vessels are embedded in the membrane. Separate
        // subpixel tubes would catch the sun in a row of bright sparks.
        let vessel = 0;
        if (full)
          for (let i = 0; i < branches.length; i++) {
            const f = (t - branches[i]) / 0.268;
            if (f <= 0 || f >= 1) continue;
            const delta = (i === 1 ? 1 - k : k) - f * 0.34;
            vessel += ease(1 - Math.abs(delta) / 0.066) * (1 - f) * ease(gap * 6);
          }
        p.y -= vessel * 0.019;
        const density = (0.4 + 0.6 * gap ** 0.42) * ease((t + 0.043) * 2.36) * (0.53 + 0.47 * ease((1 - t) * 21.2));
        const pigment =
          spec.name === 'Andarna' ? 1.09 : spec.name === 'Deigh' ? 0.84 : spec.name === 'Cuir' ? 0.79 : 0.93;
        const c = shade
          .copy(tissue)
          .lerp(web, density * (j === 0 ? 0.711 : j === 4 ? 0.841 : 1) * pigment)
          .lerp(vein, 0.45 * vessel)
          .lerp(scar, mark);
        const ix = sail.add(p, c, bind(t, k), k + 0.247 * j + 0.065 * u, t * 1.71 + 0.409 * j);
        if (m > 1 && n) sail.quad(ix - across - 2, ix - across - 1, ix, ix - 1);
        else if (m === 1 && n) sail.triangle(ix - across - 2, ix, ix - 1);
      }
    }
    if (full) {
      // The trailing edge has a keratin thread.
      const seam = Array.from({ length: across + 1 }, (_, k): Ring => [...point(curve(1, k / across)), 0.024]);
      horn.sweep(seam, 5, vein, t => bind(1, t));
    }
  }
  // The axillary web bridges humerus and flank. Its outside edge follows
  // the same samples and bone weights as the last membrane panel above.
  const rootRows = full ? 12 : 3,
    fold = full ? 5 : 2;
  for (let j = 0; j <= rootRows; j++) {
    const t = j / rootRows,
      front = 0.5 * (1 - t),
      rear = 0.5 + 0.375 * t;
    for (let i = 0; i <= fold; i++) {
      const k = i / fold;
      const position = limb.getPoint(front).lerp(inner.at(rear), k);
      position.y += 0.048 * t * Math.sin(PI * k);
      const c = shade.copy(hideTone).lerp(tissue, k);
      const ix = sail.add(position, c, span(arm(front), inner.bind(rear), k), k, t);
      if (i && j > 1) sail.triangle(ix - fold - 2, ix - fold - 1, ix);
      if (i && j) sail.triangle(ix - fold - 2, ix, ix - 1);
    }
  }
  // The thicker forward membrane follows both arms to the base of the thumb.
  const segments = full ? 32 : 8,
    depth = full ? 6 : 3;
  for (let j = 0; j <= segments; j++) {
    const t = j / segments;
    const edge = vec(root).lerp(vec(wrist), t);
    edge.y += Math.sin(t * PI) * 0.145;
    edge.z -= Math.sin(t * PI) * 0.441;
    for (let i = 0; i <= depth; i++) {
      const f = i / depth;
      const position = edge.clone().lerp(limb.getPoint(t), f);
      position.y += Math.sin(t * PI) * 0.17 * Math.sin(PI * f);
      const c = shade.copy(dark).lerp(tissue, Math.sin(f * PI) * Math.sin(t * PI));
      const ix = sail.add(position, c, span([upper, lower, ease((t - 0.249) * 2)], arm(t), f), t, f);
      if (i && j > 1) sail.triangle(ix - depth - 2, ix - depth - 1, ix);
      if (i && j && j < segments) sail.triangle(ix - depth - 2, ix, ix - 1);
    }
  }
  return { u, upper, lower, carpal, digits, fold: rest[spec.name] };
}
