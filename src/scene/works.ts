import * as T from 'three';

import { A, Batch, random, V, type Kit, type XYZ } from './kit';
import { presentationField } from './field';
import { Heights } from './heights';
import { bastion } from './bastion';
import { cliffX, vegetation } from './cliff';
import { makeFlag, updateFlags, type Flag } from './cloth';
import { flagTexture } from '../emblem';
import {
  anchor,
  direction,
  FLIGHTS,
  lane,
  LOG_FROM,
  LOG_OMEGA,
  LOG_R,
  LOG_TO,
  mix,
  PI,
  ropes,
  surfaces,
  TAU,
  turnPos,
  WHEEL,
  wheelTurn,
  zAt,
  type Lifeline,
  type Surface
} from '../sim/course';

const sides = [-1, 1];
const brickTints = [0xbab2a3, 0xd6cabb, 0xaaa599, 0xc7c2b8, 0xdcd4c9];

function pick(rand: () => number) {
  return brickTints[Math.floor(rand() * brickTints.length)];
}

function hardware(b: Batch, p: XYZ, w = 0.11) {
  const [x, y, z] = p;
  b.rod('iron', [x, y, z], [x, y + 0.014, z], w, 8);
  b.rod('brass', [x, y + 0.009, z], [x, y + 0.029, z], w * 0.46, 7);
}

function marking(b: Batch, d: Surface, z: number, w: number) {
  const y = d.end + 0.017,
    forward = direction(d.row);
  for (const side of sides) {
    b.beam('paint', [d.x + w * side, y, z], [d.x + side * 0.016, y, z - 0.155 * forward], 0.039, 0.009, 0, 0xd6bf92);
  }
}

function beamGallery(b: Batch, d: Surface) {
  const z0 = zAt(d.row, d.a),
    z1 = zAt(d.row, d.b),
    span = d.b - d.a,
    y = d.y,
    x = d.x,
    w = d.w,
    sz = direction(d.row);
  const rand = random(Math.round(d.a * 600) + d.row);
  const count = Math.round(span / 0.32),
    pitch = span / count;
  const grade = sz * Math.atan2(d.end - y, span);
  for (const side of sides) {
    const x0 = x + side * (w / 2 - 0.21);
    b.beam('timber', [x0, y - 0.37, z0], [x0, d.end - 0.37, z1], 0.27, 0.35, 0.019, 0x927555);
    b.beam('iron', [x0 + side * 0.14, y - 0.3, z0], [x0 + side * 0.14, d.end - 0.3, z1], 0.048, 0.095, 0.006, 0x93867d);
  }
  for (let i = 0; i < count; i++) {
    const f = (i + 0.5) / count,
      z = mix(z0, z1, f),
      top = mix(y, d.end, f);
    const len = w - rand() * 0.047;
    if (grade)
      b.box(
        'timber',
        [x, top - 0.085, z],
        [len, 0.164, pitch / Math.cos(grade) - 0.011],
        0.012,
        pick(rand),
        [grade, 0, 0],
        [1.58, 0.25, rand(), rand()]
      );
    else
      b.beam(
        'timber',
        [x - len * 0.5, top - 0.083, z],
        [x + len * 0.5, top - 0.083, z],
        0.164,
        pitch - 0.012,
        0.012,
        pick(rand)
      );
    if (i % 2 === 0) for (const side of sides) hardware(b, [x + (w * 0.5 - 0.24) * side, top, z], 0.043);
  }
  if (d.id === 'wheelDeck') {
    const at = (s: number) => mix(y, d.end, (s - d.a) / span);
    const z = -WHEEL.mark;
    b.box('iron', [x, at(-z) + 0.015, z], [w, 0.022, 0.29], 0.006, 0xd9bf8a, [grade, 0, 0]);
    for (const offset of [-0.096, 0.096]) {
      const s = WHEEL.mark + offset;
      b.box('brass', [x, at(s) + 0.031, -s], [w, 0.015, 0.061], 0.004, 0xffe58f, [grade, 0, 0]);
    }
    for (let j = -4; j <= 4; j++)
      b.box('brass', [x + j * 0.27, at(-z) + 0.032, z], [0.061, 0.015, 0.061], 0.002, 0xffe9a5, [grade, PI * 0.25, 0]);
    for (const sign of sides)
      b.beam(
        'paint',
        [sign * 0.42, at(35.65) + 0.022, -35.65],
        [sign * 0.023, at(35.87) + 0.022, -35.87],
        0.048,
        0.021,
        0,
        0xf1d0a1
      );
  } else if (d.form === 'bridge') {
    const z = z1 + sz * 0.19;
    b.box('iron', [x, d.end + 0.016, z], [w, 0.026, 0.21], 0.005);
    for (const shift of [-0.081, 0.081]) b.box('brass', [x, d.end + 0.029, z + shift], [w, 0.017, 0.024]);
    marking(b, d, z + 0.46, 0.38);
  } else {
    for (const t of [0.068, 0.91]) {
      const z = mix(z0, z1, t),
        left = Math.min(x - 6.5, cliffX(y - 0.69, z) - 0.52),
        right = x + w * 0.5;
      b.beam('timber', [left, y - 0.69, z], [right, y - 0.69, z], 0.43, 0.43, 0.024, 0x887961);
      b.beam('timber', [x - 6.5, y - 5.67, z], [right - 0.41, y - 0.88, z], 0.42, 0.38, 0.018, 0x74634d);
      for (const u of [0.21, 1.31, 3.26]) b.box('iron', [right - u, y - 0.69, z], [0.146, 0.454, 0.465], 0.008);
      const socket = cliffX(y - 0.69, z);
      if (socket < x - w * 0.5 - 0.58) {
        b.box('iron', [socket + 0.042, y - 0.69, z], [0.405, 0.67, 0.66], 0.017, 0xc1ad95);
        for (const side of sides) {
          b.rod(
            'iron',
            [socket + 0.241, y - 0.69 + side * 0.265, z],
            [socket + 0.289, y - 0.69 + side * 0.265, z],
            0.049,
            7
          );
        }
      }
      const anchor = x - w * 0.5 - 0.126;
      b.rod('iron', [anchor, y - 1.01, z], [anchor, y + 0.24, z], 0.084);
      b.chain([anchor, y + 0.18, z], [anchor - 4.22, y + 3.36, z], 0.076);
      // Anchor the tie into the rock at its actual elevation. The second
      // gallery sits under a recess carved to clear the next turn.
      const head = cliffX(y + 3.36, z);
      const end = Math.min(anchor - 4.22, head - 0.52);
      b.rod('iron', [anchor - 4.18, y + 3.33, z], [end - 0.27, y + 3.36, z], 0.116);
      if (head < anchor - 4.23) {
        b.box('iron', [head + 0.036, y + 3.36, z], [0.24, 0.616, 0.596], 0.01);
        b.rod('brass', [head + 0.08, y + 3.36, z], [head + 0.25, y + 3.36, z], 0.169, 8);
      }
    }
    const edge = z1 + sz * 0.16;
    b.box('iron', [x, y + 0.004, edge], [w, 0.026, 0.092], 0.006);
    b.box('brass', [x, y + 0.021, edge], [w, 0.006, 0.014]);
    for (let i = -2; i <= 2; i++) hardware(b, [x + i * w * 0.22, y + 0.019, edge], 0.033);
  }
}

function stoneGallery(b: Batch, kit: Kit, d: Surface) {
  const start = d.id === 'start',
    rand = random(976 + d.row * 48 + Math.round(d.a * 237));
  const y = d.y,
    z0 = zAt(d.row, d.a),
    z1 = zAt(d.row, d.b),
    x = d.x,
    l = d.b - d.a,
    w = d.w,
    dir = direction(d.row);
  b.box(
    'granite',
    [x - 0.75, y - 1.42, (z0 + z1) / 2],
    [w + 1.25, 2.39, l - 0.1],
    0.08,
    0xa29687,
    [0, 0, 0],
    [l / 3.16, 0.94]
  );
  b.box(
    'cobble',
    [x, y - 0.142, (z0 + z1) / 2],
    [w - 0.07, 0.23, l - 0.09],
    0.044,
    0xd0c8b8,
    [0, 0, 0],
    [w / 3.3, l / 3.3, 0.041, d.a]
  );
  const count = Math.round(l / 0.95);
  for (let j = 0; j < count; j++) {
    const u = (j + 0.5) / count,
      z = mix(z0, z1, u);
    const extra = rand() * 0.012;
    for (const side of sides) {
      const xx = x + (w / 2 - 0.245) * side;
      b.box(
        'stone',
        [xx, y - 0.191 + extra, z],
        [0.5, 0.43, l / count - 0.017],
        0.04,
        pick(rand),
        [0, (rand() - 0.5) * 0.014, 0],
        [0.66, 0.78, rand(), rand()]
      );
      if (start || j % 2 === 0) {
        const t = rand() * 1.8 + 0.86;
        b.put(
          kit.scans.boulder,
          'boulder',
          [xx - 0.26, y - 2.61 - rand() * 0.69, z],
          [t * 1.18, t * 1.6, t * 1.64],
          [rand(), rand() * TAU, rand() * 0.56],
          0x8f867d
        );
      }
    }
  }
  for (let j = 0; j < 4; j++) {
    const t = j / 3;
    const z = z1 + dir * 0.206;
    b.box(
      'stone',
      [x + (t - 0.5) * (w - 0.99) * 0.75, y - 0.116, z],
      [(w - 0.99) * 0.25 - 0.012, 0.26, 0.461],
      0.028,
      pick(rand),
      [0, 0, 0],
      [0.56, 0.43, rand(), rand()]
    );
  }
  if (start) {
    for (let j = 0; j < 12; j++) {
      const z = z0 - 0.36 - j * 0.796;
      const top = 0.32 + rand() * 0.24;
      b.box('granite', [x - w / 2 + 0.092, top / 2 - 0.05, z], [0.86, top, 0.82], 0.06, 0xa69c91);
      const xx = x + w / 2 - 0.3;
      if (z > 1.1) {
        b.box('stone', [xx, 0.14, z], [0.58, 0.46, 0.79], 0.055, pick(rand));
        b.box('stone', [xx, 0.44, z], [0.67, 0.16, 0.814], 0.027, pick(rand));
      }
    }
    for (let j = 0; j < 130; j++) {
      const side = rand() < 0.56 ? -1 : 1,
        xx = x + side * (w / 2 - 0.43 - rand() ** 2 * 0.96);
      const z = mix(z0, z1, rand()),
        s = 0.023 + rand() ** 3 * 0.27;
      b.put(
        kit.scans.boulder,
        'boulder',
        [xx, 0.009, z],
        [s, s * 0.7, s * 1.2],
        [rand(), rand() * TAU, rand()],
        pick(rand)
      );
      if (j % 4 === 0) vegetation(kit, b, [xx, -0.02, z], rand() * 0.91 + 0.31, rand);
    }
    for (const side of sides) {
      b.beam('timber', [side * 0.751, -0.23, -2.24], [side * 0.751, -0.23, -3.25], 0.38, 0.39, 0.031);
      b.rod('iron', [side * 1.16, -0.466, -3.12], [side * 0.225, -0.466, -3.12], 0.14, 14);
      for (let j = 0; j < 2; j++) hardware(b, [side * 0.764, 0.018, -2.85 + j * 0.265], 0.06);
    }
    b.box('iron', [0, 0.013, -2.57], [2.51, 0.028, 0.155], 0.005);
    for (const s of [-1, 1]) b.box('brass', [0, 0.03, -2.57 + s * 0.058], [2.51, 0.006, 0.013]);
    for (let j = -3; j <= 3; j++) hardware(b, [j * 0.368, 0.03, -2.57], 0.034);
    marking(b, d, -2.15, 0.44);
  } else {
    const z = (z0 + z1) / 2;
    for (const i of [-1, 1]) {
      b.beam(
        'timber',
        [x + w * 0.36, y - 2.1, z + i * l * 0.21],
        [x - 6.25, y - 7.43, z + i * l * 0.21],
        0.49,
        0.49,
        0.041,
        0x907b61
      );
    }
  }
}

function granitePillar(b: Batch, kit: Kit, d: Surface) {
  const x = d.x,
    y = d.y,
    z = zAt(d.row, (d.a + d.b) / 2),
    w = d.w,
    l = d.b - d.a;
  const rand = random(58 + (d.n ?? 0) * 195);
  const h = 8 + rand() * 4;
  b.box('granite', [x, y - 0.52 - h / 2, z], [w - 0.33, h, l - 0.31], 0.078, 0xa69c91, [0, 0, 0], [0.67, h / 3.38]);
  b.box(
    'stone',
    [x, y - 0.52, z],
    [w - 0.1, 0.31, l - 0.105],
    0.057,
    0x958c7e,
    [0, 0, 0],
    [0.88, 0.33, rand(), rand()]
  );
  b.box('stone', [x, y - 0.179, z], [w, 0.358, l], 0.041, 0xded5c3, [0, 0, 0], [1.01, 0.93, rand(), rand()]);
  for (const dy of [0.365, 0.68, 2.71, 5.63]) {
    b.box(
      'iron',
      [x, y - dy, z],
      [w - (dy > 0.67 ? 0.279 : 0.08), dy === 0.365 ? 0.066 : 0.13, l - (dy > 0.67 ? 0.271 : 0.08)],
      0.012,
      0xc5af8a
    );
  }
  for (const side of sides) {
    b.beam(
      'timber',
      [x + 0.4, y - 3.08, z + side * 0.45],
      [x - 6.23, y - 7.91, z + side * 0.45],
      0.326,
      0.326,
      0.018,
      0x90806a
    );
    for (const u of sides) {
      const p: XYZ = [x + side * (w / 2 - 0.148), y + 0.005, z + u * (l / 2 - 0.148)];
      hardware(b, p, 0.069);
      if (rand() < 0.3) vegetation(kit, b, [p[0] + side * 0.053, p[1] - 0.01, p[2] + u * 0.068], 0.4, rand, 8);
    }
  }
  b.rod('iron', [x, y - 1.32, z + 0.71], [x, y - 1.32, z + l / 2 - 0.024], 0.165, 10);
  b.hoop('brass', [x, y - 1.32, z + l / 2 - 0.007], 0.118, 0.018);
  const n = (d.n ?? 0) + 1;
  for (let i = 0; i < n; i++)
    b.box('paint', [x + (i - (n - 1) / 2) * 0.063, y - 0.174, z + l / 2 + 0.001], [0.019, 0.113, 0.006]);
  for (let n = 0; n < 13; n++) {
    const s = 0.014 + rand() * 0.056;
    b.put(
      kit.scans.boulder,
      'boulder',
      [x + (rand() - 0.5) * w * 0.95, y - 0.002, z + (rand() - 0.5) * l * 0.91],
      [s, s * 0.61, s * 0.97],
      [rand(), rand() * TAU, rand()],
      0xbbb2a6
    );
  }
}

function stoneStair(b: Batch, d: Surface) {
  bastion(b, d);
  const n = 27,
    rand = random(188 + d.row);
  const get = (t: number, dr: number, dy = 0): XYZ => {
    const p = turnPos(d.row, t, dr);
    return [p.x, p.y + dy, p.z];
  };
  for (let j = 0; j < n; j++) {
    const t = (j + 0.5) / n;
    const [x, y, z] = get(t, 0);
    const a = t * PI * direction(d.row);
    b.box('stone', [x, y - 0.223, z], [d.w, 0.435, 0.61], 0.036, pick(rand), [0, a, 0], [1.4, 0.45, rand(), rand()]);
    const drop = y - d.y + 4.429;
    b.box(
      'granite',
      [x, y - drop / 2 - 0.389, z],
      [d.w - 0.286, drop, 0.59],
      0,
      0xa6a9ac,
      [0, a, 0],
      [0.213, drop / 3.52, t * 5.29, 0.1]
    );
    b.box('stone', get(t, 1.37, -0.509), [0.312, 0.224, 0.611], 0, 0xb2a995, [0, a, 0], [0.29, 0.18, rand(), rand()]);
    for (const side of sides) {
      const dr = (d.w * 0.5 - 0.082) * side;
      if (j % 3 === 0) {
        const p = get(t, dr),
          q = get(t, dr, 1.07);
        b.rod('iron', p, q, 0.052, 9);
        b.rod('brass', get(t, dr, 0.81), get(t, dr, 0.87), 0.071, 10);
        b.rod('iron', q, get(t, dr, 1.26), 0.078, 6, 0xceb387, 0.1);
        b.rod('iron', get(t, dr, -0.06), get(t, dr, 0.18), 0.091, 10);
      }
      b.beam('timber', get(j / n, dr, 0.95), get((j + 1) / n, dr, 0.95), 0.088, 0.098, 0.01);
      b.rod('rope', get(j / n, dr, 0.52), get((j + 1) / n, dr, 0.52), 0.023, 7);
    }
  }
}

function lineWork(b: Batch, r: Lifeline) {
  const { x, y, z, len, side } = r;
  b.rod('iron', [x - 0.44 * side, y - 0.153, z + (side ? 0 : 0.44)], [x, y - 0.153, z], 0.074, 9);
  b.hoop('brass', [x, y - 0.042, z], 0.126, 0.03, [0, side ? A : 0, 0]);
  b.rod('rope', [x, y - 0.15, z], [x, y - len, z], 0.048, 10);
  for (let j = 0; j + 0.39 <= len; j += 0.82) {
    const t = y - j - 0.29;
    b.rod('rope', [x, t, z], [x, t - 0.094, z], 0.07, 10, 0xc1985b);
    b.hoop('paint', [x, t - 0.039, z], 0.066, 0.017, [A, 0, 0], 12, 5);
  }
  b.rod('brass', [x, y - len, z], [x, y - len - 0.124, z], 0.061, 10);
}

// Axle and narrow iron tyres. Radial flanges move with the timber.
function spinningLog(kit: Kit, parent: T.Object3D) {
  const root = new T.Group(),
    b = new Batch();
  root.name = 'The axle';
  root.position.set(0, -LOG_R, -(LOG_FROM + LOG_TO) * 0.5);
  const r = LOG_R,
    l = LOG_TO - LOG_FROM;
  b.rod('bark', [0, 0, -l / 2], [0, 0, l / 2], r, 48, 0xe8c89a);
  b.rod('iron', [0, 0, -l * 0.6], [0, 0, l * 0.6], r * 0.3, 24);
  for (const side of sides) {
    for (const h of [0.225, 0.525]) {
      const z = side * (l / 2 - h);
      b.rod('iron', [0, 0, z - 0.062], [0, 0, z + 0.062], r + 0.016, 44);
      for (const t of sides) b.hoop('brass', [0, 0, z + t * 0.058], r + 0.014, 0.012, [0, 0, 0], 44);
      for (let i = 0; i < 12; i++) {
        const u = Math.sin((TAU * i) / 12),
          v = Math.cos((TAU * i) / 12);
        b.rod('brass', [u * r, v * r, z], [u * (r + 0.033), v * (r + 0.033), z], 0.027, 7);
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6,
      x = Math.sin(a),
      y = Math.cos(a);
    for (let j = 0; j < 3; j++) {
      b.box('paint', [x * (r + 0.002), y * (r + 0.002), 0.21 * (j - 1)], [0.055, 0.006, 0.133], 0.001, 0xecc896, [
        0,
        0,
        -a
      ]);
    }
  }
  b.bake(kit, root);
  parent.add(root);
  return root;
}

function drum(kit: Kit, parent: T.Group) {
  const { s, y, r, opening, width } = WHEEL;
  const root = new T.Group();
  root.name = 'The mill';
  root.position.set(0, y, -s);
  const b = new Batch(),
    rand = random(776),
    posts = new Batch(),
    rim = new Batch();
  const arc = TAU - 2 * opening,
    steps = 52;
  const at = (x: number, angle: number, off = 0): XYZ => [x, (r + off) * Math.sin(angle), (r + off) * Math.cos(angle)];
  for (let j = 0; j < steps; j++) {
    const a = opening + ((j + 0.5) * arc) / steps;
    b.box(
      'timber',
      at(0, a),
      [width, 0.192, (r * arc) / steps - 0.011],
      0.018,
      pick(rand),
      [A - a, 0, 0],
      [2.36, 0.34, rand(), rand()]
    );
    for (const side of sides) {
      const x = side * (width * 0.5 - 0.27);
      b.box('iron', at(x, a, 0.099), [0.215, 0.033, (r * arc) / steps + 0.01], 0.009, 0xcdc5ac, [A - a, 0, 0]);
      b.rod('brass', at(x, a, 0.115), at(x, a, 0.154), 0.042, 7);
    }
  }
  for (const side of sides) {
    const x = side * (width / 2 - 0.08);
    // Continuous iron bearing hoops outside the cutout.
    for (const offset of [-0.088, 0.149]) {
      rim.hoop('iron', [x, 0, 0], r + offset, 0.115, [0, A, 0], 86, 9);
      rim.hoop('brass', [x + 0.111 * side, 0, 0], r + offset, 0.013, [0, A, 0], 86, 6);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i * TAU) / 10;
      rim.beam('timber', at(x + side * 0.08, a, -3.09), at(x + side * 0.08, a, 0.13), 0.18, 0.23, 0.024, 0x997351);
      rim.rod('brass', at(x + side * 0.12, a, -0.036), at(x + side * 0.205, a, -0.036), 0.071, 10);
      rim.rod('iron', at(x, a, -2.36), at(x, a + TAU / 10, -2.36), 0.048, 8);
    }
    rim.rod('iron', [x - 0.26, 0, 0], [x + 0.26, 0, 0], 0.47, 24);
    rim.rod('brass', [x - 0.27, 0, 0], [x + 0.27, 0, 0], 0.32, 24);
    const a = opening * side;
    b.box('iron', at(0, a), [width, 0.253, 0.128], 0.023, 0xffffff, [A - a, 0, 0]);
    for (const off of [-0.13, 0.13])
      b.box('brass', at(0, a, off), [width, 0.046, 0.068], 0.009, 0xffffff, [A - a, 0, 0]);
    for (const off of [-0.13, 0.13]) {
      for (let k = -3; k <= 3; k++) b.rod('brass', at(k * 0.42, a, off), at(k * 0.42, a, off * 1.18), 0.032, 6);
    }
    const xx = side * (width / 2 + 0.65);
    for (const u of sides) {
      posts.beam('timber', [xx, y - 6.2, -s + u * 3.67], [xx, y + 0.67, -s], 0.426, 0.41, 0.045, 0x937451);
      posts.beam('iron', [xx, y - 2.78, -s - u * 1.972], [xx, y + 0.24, -s], 0.19, 0.22, 0.02);
      posts.chain([xx, y + 0.2, -s], [xx, y - 3.11, -s + u * 3.35], 0.091, true);
    }
    posts.box('iron', [xx, y, -s], [0.65, 0.84, 0.88], 0.085);
    posts.rod('iron', [x, y, -s], [xx + side * 0.6, y, -s], 0.244, 24);
    posts.rod('brass', [xx + side * 0.44, y, -s], [xx + side * 0.56, y, -s], 0.312, 20);
  }
  b.bake(kit, root);
  posts.bake(kit, parent);
  parent.add(root);
  rim.bake(kit, root).forEach(mesh => (mesh.userData.rim = true));
  return root;
}

export class CourseArt {
  root = new T.Group();
  heights: Heights;
  log: T.Group;
  wheel: T.Group;
  wheelPlane = new T.Plane(V(0, 0, -1), 100);
  movingRopes: { root: T.Group; line: Lifeline }[] = [];
  braziers: T.Vector3[] = [];
  flags: Flag[] = [];
  cloth: T.MeshStandardMaterial[] = [];
  batches: T.Group[] = [];

  constructor(
    readonly kit: Kit,
    scene: T.Scene
  ) {
    scene.add(this.root);
    this.log = spinningLog(kit, this.root);
    this.wheel = drum(kit, this.root);
    this.heights = new Heights(kit, this.root);
    this.surfaces();
    presentationField(this);
    this.wheel.traverse(m => {
      if (m instanceof T.Mesh && !m.userData.rim) {
        m.material = m.material.clone();
        m.material.clippingPlanes = [this.wheelPlane];
      }
    });
  }

  private surfaces() {
    const kit = this.kit;
    for (let i = 0; i < FLIGHTS.length; i++) {
      const b = new Batch(),
        g = new T.Group();
      this.batches.push(g);
      g.name = 'Flight ' + (i + 1);
      this.root.add(g);
      for (const d of surfaces.filter(d => d.row === i)) {
        if (d.form === 'deck') {
          if (d.material === 'wood') beamGallery(b, d);
          else stoneGallery(b, kit, d);
        }
        if (d.form === 'bridge') beamGallery(b, d);
        if (d.form === 'granite') granitePillar(b, kit, d);
        if (d.form === 'stairs') stoneStair(b, d);
      }
      for (const r of ropes.filter(r => r.row === i)) {
        if (r.deck.form !== 'iron') lineWork(b, r);
        else {
          const root = new T.Group(),
            local = new Batch();
          lineWork(local, { ...r, x: 0, y: 0, z: 0 });
          local.bake(kit, root);
          this.movingRopes.push({ root, line: r });
          g.add(root);
        }
      }
      if (i === 0) {
        this.firebasket(b, -3.12, 0.026, 1.36, 1.39);
        this.firebasket(b, 3.08, 0.026, 6.97, 1.42);
        this.firebasket(b, -1.63, 2.8, -30.21, 1.18);
        this.standard(b, -2.55, 0.005, -2.19, 5.93, 1.25, 0, -1);
        this.standard(b, 3.12, 0.022, 1.03, 5.17, 1.03, 0, 1);
        this.standard(b, -1.52, 0.06, -10.67, 3.7, 0.68, 0, -1);
        this.standard(b, 1.68, 2.8, -29.76, 3.55, 0.66, 0, 1);
        this.standard(b, -1.72, 4.6, -39.58, 4.15, 0.89, 0, -1);
      }
      if (i === 3) {
        this.standard(b, lane(3) - 2.14, 30.46, zAt(3, 19.24), 4.53, 1.09, 3, -1);
        this.standard(b, lane(3) + 1.92, 39.1, zAt(3, 26.31), 4.99, 1.04, 3, 1);
      }
      if (i === 4) {
        for (const side of sides) {
          this.standard(b, lane(4) + side * 2.07, 44.3, zAt(4, 6.51), 5.17, 1.17, 4, side);
          this.standard(b, lane(4) + side * 4.77, 51.1, zAt(4, 28.53), 7.11, 1.79, 4, side);
        }
      }
      if (i > 0 && i < 4) {
        const start = FLIGHTS[i].start;
        this.standard(b, lane(i) + 1.49, start, zAt(i, 2.64), 4.26, 0.98, i, 1);
        this.standard(b, lane(i) - 1.49, start, zAt(i, 0.42), 3.91, 0.81, i, -1);
      }
      if (i < 4) {
        const fire = turnPos(i, 0.49, 1.63);
        this.firebasket(b, fire.x, fire.y - 0.17, fire.z, 1.4);
      }
      if (i === 3) {
        this.firebasket(b, lane(3) - 2.11, 39.1, zAt(3, 25.72), 1.27);
      }
      if (i === 4) {
        this.firebasket(b, lane(4) - 1.84, 44.3, zAt(4, 1.79), 1.27);
        for (const side of sides) this.firebasket(b, lane(4) + side * 3.42, 51.1, zAt(4, 26.84), 1.22);
      }
      b.bake(kit, g);
    }
  }

  firebasket(b: Batch, x: number, y: number, z: number, h: number) {
    const c = y + h;
    b.box('stone', [x, y + 0.16, z], [0.502, 0.417, 0.526], 0.038, 0xaa9a80);
    b.rod('iron', [x, y + 0.343, z], [x, c - 0.236, z], 0.113, 10, 0xab9987, 0.796);
    for (const n of [0.365, h - 0.35]) b.rod('brass', [x, y + n, z], [x, y + n + 0.061, z], 0.134, 12);
    b.rod('iron', [x, c - 0.279, z], [x, c - 0.147, z], 0.127, 10, 0xc1ad95, 1.87);
    for (const j of [0, 1])
      b.hoop(j ? 'brass' : 'iron', [x, c - 0.169 + 0.247 * j, z], 0.218 + 0.095 * j, 0.028, [A, 0, 0], 21, 5);
    for (let j = 0; j < 10; j++) {
      const a = (j * TAU) / 10,
        u = Math.sin(a),
        v = Math.cos(a);
      b.rod('iron', [x + u * 0.201, c - 0.196, z + v * 0.201], [x + u * 0.337, c + 0.147, z + v * 0.337], 0.024, 7);
    }
    b.rod('ember', [x, c - 0.144, z], [x, c - 0.068, z], 0.204, 10);
    b.rod('dark', [x, c - 0.049, z], [x, c - 0.023, z], 0.198, 10);
    this.braziers.push(V(x, c - 0.084, z));
  }

  standard(b: Batch, x: number, y: number, z: number, h: number, width: number, row: number, side: number) {
    const size = h * 0.698,
      top = y + h;
    b.box('stone', [x, y + 0.2, z], [0.48, 0.45, 0.51], 0.048, 0xc7c5b8);
    b.rod('iron', [x, y + 0.34, z], [x, top + 0.26, z], 0.069, 14, 0xffffff, 0.69);
    b.rod('iron', [x, y + 0.3, z], [x, y + 1, z], 0.108, 10);
    b.rod('brass', [x, top + 0.21, z], [x, top + 0.64, z], 0.11, 6, 0xdfbf85, 0);
    for (const dy of [0, -0.23, -size, -size + 0.22, 0.112]) {
      b.rod('brass', [x, top + dy, z], [x, top + dy + 0.05, z], 0.084, 12);
    }
    const span = side * (width + 0.26);
    b.rod('iron', [x - side * 0.141, top, z], [x + span, top, z], 0.049, 12);
    b.rod('brass', [x + span - side * 0.08, top, z], [x + span + side * 0.085, top, z], 0.071, 10);
    for (let j = 0; j < 5; j++)
      b.hoop(
        'brass',
        [x + side * (0.124 + ((j + 0.16) / 4.32) * width), top - 0.02, z],
        0.073,
        0.014,
        [0, A, 0],
        10,
        5
      );
    const mat = (this.cloth[row] ??= new T.MeshStandardMaterial({
      map: (() => {
        const t = new T.CanvasTexture(flagTexture(row));
        t.colorSpace = T.SRGBColorSpace;
        t.anisotropy = 4;
        return t;
      })(),
      roughness: 0.84,
      side: T.DoubleSide
    }));
    const flag = makeFlag(mat, width, size, x + z);
    flag.mesh.position.set(x + span * 0.5, top - 0.05, z);
    this.flags.push(flag);
    this.root.add(flag.mesh);
  }

  update(time: number, wind: number, camera: T.Camera, sun: T.DirectionalLight) {
    this.heights.update(time);
    for (const { line, root } of this.movingRopes) root.position.copy(anchor(line, time));
    this.log.rotation.z = LOG_OMEGA * time;
    this.wheel.rotation.x = -wheelTurn(time);
    updateFlags(this.flags, time, wind, camera, sun);
  }
}
