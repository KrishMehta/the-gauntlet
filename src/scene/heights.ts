import * as T from 'three';

import { A, Batch, random, V, type Kit, type XYZ } from './kit';
import {
  CHIMNEY as C,
  lane,
  LIP,
  mix,
  PI,
  POST_R,
  RAMP as R,
  surfaces,
  TAU,
  woodRoll,
  zAt,
  type Surface
} from '../sim/course';
import { cliffX, vegetation } from './cliff';

const signs = [-1, 1];
const tones = [0xcdc0af, 0xb4a697, 0xb9ad9c, 0xe0d4be, 0xe6dcca];
const wood = [0xd8bea0, 0xe1cdb5, 0xd1b195, 0xb29c82, 0xc6a887, 0xbca089, 0xe6ceb3];
const pick = (colors: number[], r: () => number) => colors[Math.floor(r() * colors.length)];

function roller(kit: Kit, body: Batch, d: Surface) {
  const root = new T.Group();
  const { x, n = 0, w } = d,
    y = d.y - POST_R,
    z = zAt(3, (d.a + d.b) / 2);
  const b = new Batch(),
    rand = random(n * 56 + 156);
  const end = w / 2;
  root.position.set(x, y, z);
  const along = (u: number, v: number, dr = 0): XYZ => [u, Math.cos(v) * (POST_R + dr), Math.sin(v) * (POST_R + dr)];
  const planks = 21;
  b.rod('bark', [-end, 0, 0], [end, 0, 0], POST_R - 0.046, 32, 0xdcc7a8);
  for (let j = 0; j < planks; j++) {
    const a = (j * TAU) / planks;
    b.box(
      'timber',
      along(0, a, -0.039),
      [w - 0.034, 0.071, (TAU * POST_R) / planks - 0.009],
      0.012,
      pick(wood, rand),
      [a, 0, 0],
      [2.19, 0.13, rand(), rand()]
    );
  }
  for (const side of signs) {
    const stop = end * side;
    b.rod('iron', [stop * 0.98, 0, 0], [stop * 1.045, 0, 0], POST_R + 0.011, 36);
    b.rod('timber', [stop * 1.044, 0, 0], [stop * 1.052, 0, 0], POST_R - 0.085, 30, 0xb7a182);
    b.rod('brass', [stop * 1.04, 0, 0], [stop * 1.06, 0, 0], POST_R - 0.17, 24);
    for (const band of [end - 0.19, end - 0.422]) {
      const u = side * band;
      b.rod('iron', [u - 0.059, 0, 0], [u + 0.059, 0, 0], POST_R + 0.009, 36);
      b.hoop('brass', [u + 0.05 * side, 0, 0], POST_R + 0.01, 0.012, [0, A, 0], 32, 5);
      for (let j = 0; j < 8; j++) {
        const a = (j * PI) / 4;
        b.rod('brass', along(u, a), along(u, a, 0.031), 0.032, 7);
      }
    }
    const post = x + side * (end + 0.32);
    body.box('iron', [post, y, z], [0.38, 0.63, 0.758], 0.05, 0xbbaea4);
    body.rod('iron', [x + stop, y, z], [post + 0.4 * side, y, z], 0.207, 14);
    body.rod('brass', [post + 0.31 * side, y, z], [post + 0.41 * side, y, z], 0.27, 8);
    body.beam('timber', [post, y - 0.91, z], [post, y + 0.041, z], 0.36, 0.476, 0.018, 0x927861);
    for (let j = 0; j < 3; j++) {
      const a = (j * TAU) / 3;
      for (let i = 0; i < 2; i++) {
        const direction = Math.sign(woodRoll(n));
        const mid = a + i * 0.19;
        b.beam(
          'paint',
          along(side * 0.355, mid, 0.002),
          along(side * 0.032, mid + 0.094 * direction, 0.004),
          0.033,
          0.02,
          0,
          0xc7b083
        );
      }
    }
  }
  body.beam('timber', [x - 6.55, y - 0.78, z], [x + end + 0.61, y - 0.78, z], 0.44, 0.48, 0.028, 0x8d755f);
  body.beam('timber', [x - 6.77, y - 6.74, z], [x + end + 0.19, y - 0.91, z], 0.268, 0.308, 0.018, 0x867865);
  if (n % 3 === 0) {
    const abut = Math.min(x - 5.99, cliffX(y + 3.12, z) - 0.17);
    body.chain([x - end - 0.3, y - 0.28, z], [abut, y + 3.12, z], 0.078, true);
    body.rod('iron', [abut - 0.27, y + 3.12, z], [abut + 0.31, y + 3.12, z], 0.18, 9);
    body.box('iron', [abut + 0.12, y + 3.12, z], [0.21, 0.62, 0.644], 0.021);
    body.beam('iron', [x - end - 0.3, y - 0.31, z], [x - end - 0.3, y + 0.03, z], 0.17, 0.19, 0.019);
  }
  b.bake(kit, root);
  return root;
}

function chimney(b: Batch, kit: Kit) {
  const rand = random(1831);
  const z0 = zAt(3, C.begin),
    z1 = zAt(3, C.end),
    h = C.top - C.base,
    x = C.x;
  // The rear spine is built first, leaving two cut, opposing walls for the hands.
  b.box('strata', [x, C.base + h * 0.41, z1 + 1.3], [4.95, h * 1.122, 2.56], 0.086, 0x9f958c, [0, 0, 0], [1.34, 2.26]);
  for (const side of signs) {
    const inner = x + side * C.half,
      outer = x + side * 1.29;
    const dx = (inner + outer) * 0.5;
    const height = h + (side < 0 ? 0.28 : 1.14);
    b.box(
      'schist',
      [dx, C.base + height / 2 - 0.217, (z0 + z1) / 2],
      [0.634, height + 0.43, z1 - z0 + 0.07],
      0.089,
      0xb6aca1,
      [0, 0, 0],
      [0.81, 2.24, rand(), rand()]
    );
    for (let i = 0; i < 12; i++) {
      const tone = pick(tones, rand);
      const level = C.base + (height * (i + 0.5)) / 12;
      b.box(
        'stone',
        [dx, level, z0 - 0.01],
        [0.685, height / 12 - 0.018, 0.557],
        0.081,
        tone,
        [0, (rand() - 0.5) * 0.061, 0.01],
        [0.71, 0.76, rand(), rand()]
      );
      if (i % 3 === 2) {
        b.box('iron', [dx, level - 0.19, z0 - 0.03], [0.71, 0.13, 0.572], 0.014, 0x989086);
        b.rod('brass', [dx, level - 0.19, z0 - 0.29], [dx, level - 0.19, z0 - 0.348], 0.052, 8);
      }
      // The worn iron seams and hand-cut scores are a visual measure of remaining height.
      const dir = side > 0 ? -1 : 1;
      for (let j = 0; j < 3; j++) {
        const z = mix(z0 + 0.31, z1 - 0.09, rand()),
          w = 0.034 + rand() * 0.19;
        const yy = level + rand() * 0.45 - 0.26;
        b.beam(
          'grit',
          [inner + dir * 0.002, yy, z - w],
          [inner + dir * 0.002, yy + w * 0.4, z + w],
          0.014,
          0.033,
          0,
          0xf5ecdf
        );
      }
    }
    for (let i = 0; i < 19; i++) {
      const w = 0.67 + rand() * 0.68;
      const p: XYZ = [outer - side * 0.16, C.base + rand() * height, z0 + rand() * (z1 - z0)];
      if (side > 0 && p[2] > z1 - 1.65) continue;
      b.put(
        kit.scans.fault,
        'fault',
        p,
        [0.74, w * 1.57, w * 1.55],
        [rand() * 0.7, rand() * 0.2, 0.052],
        pick(tones, rand)
      );
      if (i % 3 === 0) vegetation(kit, b, [outer, p[1] + w * 0.52, p[2]], 0.54 + rand() * 0.62, rand, 19);
    }
    b.box(
      'stone',
      [dx, C.base + height + 0.099, (z0 + z1) * 0.5],
      [0.805, 0.267, z1 - z0 + 0.27],
      0.047,
      pick(tones, rand),
      [0, 0, 0],
      [0.54, 1.4]
    );
    b.box('brass', [dx, C.base + height - 0.047, z0 - 0.017], [0.713, 0.055, 0.583], 0.012);
    for (let j = 0; j < 3; j++) {
      const y = C.base + 1.06 + j * 0.134;
      for (const u of signs)
        b.beam('paint', [dx + 0.138 * u, y, z0 - 0.303], [dx + 0.003 * u, y + 0.091, z0 - 0.303], 0.022, 0.017, 0);
    }
    // Thin vertical cleats frame the climb and catch evening light down the shaft.
    b.rod('iron', [x + side * 0.55, C.base, z1 - 0.024], [x + side * 0.55, C.top - 0.2, z1 - 0.024], 0.042, 9);
    for (let j = 0; j < 6; j++) {
      const y = C.base + j * 1.44 + 0.54;
      b.rod('brass', [x + side * 0.55, y, z1 - 0.024], [x + side * 0.55, y + 0.114, z1 - 0.024], 0.059, 9);
    }
  }
  b.beam(
    'timber',
    [x - 2.6, C.top - 0.215, z1 + 0.033],
    [x + 2.54, C.top - 0.215, z1 + 0.033],
    0.41,
    0.245,
    0.034,
    0xd8bd98
  );
  b.box('iron', [x, C.top - 0.126, z1 - 0.059], [5.13, 0.198, 0.097], 0.016);
  b.box('brass', [x, C.top - 0.045, z1 - 0.115], [5.155, 0.044, 0.044], 0.012);
  for (let j = -7; j <= 7; j++)
    b.rod('brass', [x + j * 0.342, C.top - 0.13, z1 - 0.093], [x + j * 0.342, C.top - 0.13, z1 - 0.129], 0.029, 7);
}

function supportCrossing(b: Batch, d: Surface) {
  const { x, y, row, w } = d,
    z0 = zAt(row, d.a),
    z1 = zAt(row, d.b);
  const n = row === 3 ? 4 : 5;
  for (const side of signs) {
    const xx = x + side * (w * 0.5 - 0.151);
    for (let j = 0; j < n; j++) {
      const z = mix(z0, z1, (j + 0.5) / n);
      b.beam('timber', [xx, y - 0.4, z], [xx, y - 1.46, z], 0.203, 0.181, 0.022, 0x907e65);
      for (const u of signs) {
        const end = z + (u * (d.b - d.a)) / (2 * n);
        b.beam('timber', [xx, y - 1.37, z], [xx, y - 0.425, end], 0.141, 0.173, 0.011, 0x8f7361);
        b.rod('brass', [xx, y - 1.12, z], [xx + side * 0.129, y - 1.12, z], 0.043, 8);
      }
    }
    b.beam('timber', [xx, y - 1.46, z0], [xx, y - 1.46, z1], 0.183, 0.19, 0.02, 0xab9172);
    if (row === 3)
      for (let j = 0; j <= n; j++) {
        const z = mix(z0, z1, j / n);
        b.rod('iron', [xx, y - 0.4, z], [xx, y + 0.63, z], 0.053, 10);
        b.rod('brass', [xx, y + 0.59, z], [xx, y + 0.76, z], 0.077, 9, 0xdab878, 0.56);
        if (j === n) continue;
        const seg = (t: number): XYZ => [xx, y + 0.477 - 0.184 * Math.sin(t * PI), mix(z0, z1, (j + t) / n)];
        for (let k = 0; k < 8; k++) b.rod('rope', seg(k / 8), seg((k + 1) / 8), 0.034, 7);
      }
  }
  for (let j = 0; j < n; j++) {
    const z = mix(z0, z1, (j + 0.5) / n);
    // The upper crossing passes a recess. Seat every joist in its own
    // socket so the beam ends meet the stone even in a view from below.
    const socket = cliffX(y - 1.65, z);
    b.beam(
      'timber',
      [Math.min(x - 6.69, socket - 0.62), y - 1.65, z],
      [x + w / 2 + 0.1, y - 1.65, z],
      0.363,
      0.396,
      0.023,
      0x977857
    );
    if (socket < x - w * 0.5 - 0.34) {
      b.box('iron', [socket + 0.057, y - 1.65, z], [0.39, 0.549, 0.572], 0.014, 0xb99d87);
      for (const dir of signs)
        b.rod('iron', [socket - 0.15, y - 1.65 + 0.213 * dir, z], [socket + 0.29, y - 1.65 + 0.213 * dir, z], 0.044, 7);
    }
    b.beam('timber', [x - 6.79, y - 6.69, z], [x + w / 2 - 0.644, y - 1.72, z], 0.29, 0.31, 0.021, 0x937d66);
    if (row === 4)
      for (const side of signs) {
        const xx = x + side * (w * 0.5 - 0.69);
        if (j === 0) b.beam('iron', [xx, y + 0.008, z0], [xx, y + 0.008, z1], 0.065, 0.018, 0, 0x958679);
        b.rod('brass', [xx, y + 0.005, z], [xx, y + 0.036, z], 0.042, 8);
      }
  }
}

function bentWall(b: Batch) {
  const x = lane(4),
    rand = random(973),
    n = 31,
    l = (R.radius * A) / n;
  const at = (dx: number, a: number, dr = 0): XYZ => [
    x + dx,
    R.y + R.radius - Math.cos(a) * (R.radius + dr),
    -R.begin - Math.sin(a) * (R.radius + dr)
  ];
  for (let j = 0; j < n; j++) {
    const a = ((j + 0.5) * A) / n;
    const tint = pick(wood, rand);
    b.box('timber', at(0, a, 0.116), [R.width, 0.232, l - 0.01], 0.017, tint, [a, 0, 0], [3.31, 0.178, rand(), rand()]);
    for (const side of signs) {
      const dx = side * (R.width / 2 - 0.227);
      b.box('iron', at(dx, a, -0.006), [0.166, 0.026, l + 0.006], 0, 0xc5b5a7, [a, 0, 0]);
      b.rod('brass', at(dx, a, 0), at(dx, a, -0.043), 0.046, 8);
      if (j % 3 === 1) b.rod('iron', at(side * 0.67, a, 0.006), at(side * 0.67, a, -0.011), 0.035, 9);
      if (j % 5 === 4 && j < 20) {
        b.beam(
          'paint',
          at(0.317 * side, a - 0.001, -0.011),
          at(0.018 * side, a + 0.022, -0.011),
          0.039,
          0.013,
          0,
          0xe3c187
        );
      }
    }
  }
  // The short vertical headwall above the tangent is what makes the leap necessary.
  const top = R.y + R.h;
  const steps = 6,
    pitch = (R.h - R.radius) / steps;
  for (let j = 0; j < steps; j++) {
    const y = R.y + R.radius + (j + 0.5) * pitch;
    b.box(
      'timber',
      [x, y, -LIP - 0.118],
      [R.width, pitch - 0.009, 0.236],
      0.014,
      pick(wood, rand),
      [0, 0, 0],
      [3.33, 0.19, rand(), rand()]
    );
    for (const side of signs)
      b.rod('brass', [x + side * 2.21, y, -LIP - 0.093], [x + side * 2.21, y, -LIP + 0.023], 0.039, 7);
  }
  for (const side of signs) {
    const dx = side * (R.width / 2 + 0.058);
    for (let j = 0; j <= n; j++) {
      const a = (j * A) / n;
      if (j < n) b.beam('timber', at(dx, a, 0.185), at(dx, a + A / n, 0.185), 0.238, 0.41, 0.012, 0x94826e);
      if (j % 2 === 0) b.rod('iron', at(dx, a, 0.335), at(dx, a, -0.197), 0.071, 10);
      if (j % 3 === 0) b.rod('brass', at(dx, a, -0.15), at(dx, a, -0.229), 0.092, 9);
    }
    const ox = x + dx;
    b.beam('timber', [ox, R.y - 0.27, -LIP - 0.31], [ox, top + 0.1, -LIP - 0.31], 0.35, 0.468, 0.038, 0x98836d);
    b.beam('timber', [ox, R.y - 0.69, -R.begin], [ox, R.y - 0.69, -LIP - 0.51], 0.36, 0.39, 0.031, 0x9d8267);
    b.beam('iron', [ox, R.y - 0.69, -LIP + 0.42], [ox, R.y + 2.14, -LIP + 0.46], 0.213, 0.238, 0.025);
    for (let j = 1; j < 5; j++) {
      const a = 0.22 * j;
      const end = at(dx, a, 0.329);
      b.beam('timber', [ox, R.y - 0.76, end[2]], end, 0.195, 0.21, 0.021, 0x8f765d);
    }
    b.chain([ox, R.y - 0.4, -R.begin], [ox + 0.73 * side, top + 0.91, -LIP - 1.12], 0.074, true);
    b.box('iron', [ox + 0.73 * side, top + 0.485, -LIP - 1.12], [0.26, 1.14, 0.21], 0.03);
  }
  const a = (22.5 * A) / n;
  for (const part of [-0.016, 0.016]) {
    b.box('brass', at(0, a + part, -0.01), [R.width, 0.026, 0.049], 0.004, 0xffedc1, [a + part, 0, 0]);
  }
  for (let j = -6; j <= 6; j++) {
    const u = j * 0.324;
    b.box('paint', at(u, a, -0.012), [0.064, 0.014, 0.064], 0.003, 0xeac585, [a, PI * 0.25, 0]);
  }
  b.box('iron', [x, top - 0.118, -LIP - 0.039], [5.11, 0.244, 0.158], 0.023);
  b.box('brass', [x, top - 0.032, -LIP + 0.032], [5.16, 0.068, 0.068], 0.017);
  for (let j = -7; j <= 7; j++)
    b.rod('brass', [x + j * 0.33, top - 0.155, -LIP + 0.013], [x + j * 0.33, top - 0.155, -LIP + 0.054], 0.037, 7);
}

export class Heights {
  readonly shaftPlane = new T.Plane(V(0, 0, 1), 200);
  readonly rampPlane = new T.Plane(V(0, 0, 1), 200);
  posts: { root: T.Group; rate: number }[] = [];

  constructor(kit: Kit, scene: T.Object3D) {
    const fixed = new Batch();
    for (const d of surfaces) {
      if (d.form === 'post') {
        const root = roller(kit, fixed, d);
        scene.add(root);
        this.posts.push({ root, rate: woodRoll(d.n!) });
      }
      if (d.form === 'bridge' && d.row >= 3) supportCrossing(fixed, d);
    }
    fixed.bake(kit, scene);
    // Isolate near walls from the supporting structure so looking back into a
    // narrow shaft never puts a solid slab between the lens and the rider.
    const finish = (clip: T.Plane) => {
      const variants = new Map<T.Material, T.Material>();
      for (const mesh of fixed.bake(kit, scene)) {
        const base = mesh.material as T.Material;
        let variant = variants.get(base);
        if (!variant) {
          variant = base.clone();
          variant.onBeforeCompile = base.onBeforeCompile;
          variant.customProgramCacheKey = base.customProgramCacheKey;
          variant.clippingPlanes = [clip];
          variants.set(base, variant);
        }
        mesh.material = variant;
      }
    };
    chimney(fixed, kit);
    finish(this.shaftPlane);
    bentWall(fixed);
    finish(this.rampPlane);
  }

  update(time: number) {
    for (const { root, rate } of this.posts) root.rotation.x = rate * time;
  }
}
