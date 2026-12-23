/** Survey coordinates in metres. Every mesh and contact test uses these same dimensions.
 * x points out from the escarpment, y up, z south. s is distance along a flight.
 */
export const TAU = Math.PI * 2;
export const clamp = (a: number, min = 0, max = 1) => Math.max(min, Math.min(max, a));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const damp = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const sq = (n: number) => n * n;

export const ease = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};

export const PI = Math.PI;
export const METERS = 40.5,
  RADIUS = 3.45;
export const LOG_FROM = 3,
  LOG_TO = LOG_FROM + 4.572,
  LOG_R = 0.54,
  LOG_OMEGA = -0.966;
export const WHEEL = { s: 34.55, y: 4.61, r: 3.2, opening: 0.745, rate: 1.28, width: 3.6, mark: 35.27 };
export const wheelTurn = (t: number) => -2.2 + t * WHEEL.rate;
export type Point = { x: number; y: number; z: number };
export const direction = (i: number) => (i % 2 === 0 ? 1 : -1);
export const lane = (i: number) => -2 * RADIUS * i;
export const zAt = (i: number, s: number) => (i % 2 === 0 ? -s : s - METERS);
export const xAt = (i: number, side = 0) => lane(i) + side * direction(i);
export const sAt = (i: number, z: number) => (i % 2 === 0 ? -z : z + METERS);
export const pos = (i: number, s: number, y: number, side = 0): Point => ({ x: xAt(i, side), y, z: zAt(i, s) });
export const face = (i: number) => (i % 2 === 0 ? 0 : Math.PI);
export const path = (i: number) => (i % 2 === 0 ? -METERS : 0);
export const TURN_HEIGHT = 5.2;
export const FLIGHTS = [
  { start: 0, end: 4.6 },
  { start: 9.8, end: 13.4 },
  { start: 18.6, end: 23.9 },
  { start: 29.1, end: 39.1 },
  { start: 44.3, end: 51.1 }
];
export const titles = [
  'The Rotating Log',
  'The Hanging Spheres',
  'The Swinging Bars',
  'The Spinning Posts',
  'The Final Ramp'
];
export const numerals = ['I', 'II', 'III', 'IV', 'V'];

export const turnPos = (i: number, t: number, dr = 0): Point => {
  const r = RADIUS + dr,
    angle = t * PI;
  return {
    x: lane(i) - RADIUS + r * Math.cos(angle),
    y: FLIGHTS[i].end + TURN_HEIGHT * t,
    z: path(i) - direction(i) * r * Math.sin(angle)
  };
};

export type Material = 'wood' | 'iron' | 'stone' | 'gravel' | 'grass';
export type Form = 'deck' | 'log' | 'granite' | 'bridge' | 'stairs' | 'post' | 'iron' | 'ramp' | 'plateau';

export interface Surface {
  id: string;
  row: number;
  form: Form;
  material: Material;
  /** Width across path, first/last coordinate along the lane, lower/higher lip. */
  w: number;
  a: number;
  b: number;
  y: number;
  end: number;
  x: number;
  save?: number;
  n?: number;
}

export interface Checkpoint extends Point {
  name: string;
  row: number;
  id: number;
}

export interface Lifeline extends Point {
  row: number;
  deck: Surface;
  side: number;
  len: number;
}

export const surfaces: Surface[] = [];
export const saves: Checkpoint[] = [];
export const ropes: Lifeline[] = [];

function section(
  id: string,
  row: number,
  form: Form,
  material: Material,
  a: number,
  b: number,
  w: number,
  y: number,
  offset = 0,
  end = y,
  n = 0
) {
  const deck: Surface = { id, row, form, material, w, a, b, y, x: xAt(row, offset), end, n };
  surfaces.push(deck);
  return deck;
}

function save(deck: Surface, name: string, s: number, side = 0) {
  const row = deck.row,
    id = saves.length;
  deck.save = id;
  saves.push({ id, name, row, ...pos(row, s, deck.y, side) });
}

function rope(deck: Surface, s: number, len = 8, side = 1) {
  const row = deck.row;
  ropes.push({
    row,
    deck,
    side,
    len,
    x: deck.x + side * (deck.w / 2 + 0.13),
    z: zAt(row, s),
    y: mix(deck.y, deck.end, clamp((s - deck.a) / (deck.b - deck.a))) + 0.04
  });
}

function turn(i: number) {
  section(
    'turn' + i,
    i,
    'stairs',
    'stone',
    METERS,
    METERS + RADIUS * PI,
    3.14,
    FLIGHTS[i].end,
    0,
    FLIGHTS[i].end + TURN_HEIGHT
  );
}

const start = section('start', 0, 'deck', 'stone', -10, LOG_FROM, 7.65, 0, -0.35);
save(start, 'Rotating Log', -1.5);
rope(start, 1.3);
section('log', 0, 'log', 'wood', LOG_FROM, LOG_TO, 2 * LOG_R, 0);
const quarry = section('quarry', 0, 'deck', 'wood', LOG_TO, 11.32, 3.64, 0.035);
save(quarry, 'Granite Pillars', 8.56);
rope(quarry, 7.93);
const stones = [
  [13.74, 0.22, 0.53, 2.06, 2.0],
  [17.28, -0.22, 1.1, 1.96, 1.88],
  [20.86, 0.27, 1.66, 1.88, 1.82],
  [24.42, -0.16, 2.23, 1.82, 1.78]
];
for (const [n, [s, offset, y, w, l]] of stones.entries()) {
  const deck = section('pillar' + n, 0, 'granite', 'stone', s - l / 2, s + l / 2, w, y, offset, y, n);
  if (n === 0 || n === 2) rope(deck, s);
}
const wait = section('wheelEntry', 0, 'deck', 'wood', 26.98, 31.43, 4, 2.8);
save(wait, 'Turning Wheel', 28.48);
rope(wait, 27.6);
section('wheelDeck', 0, 'bridge', 'wood', 31.43, 36.12, 2.55, 2.8, 0, 4.22);
const top = section('wheelExit', 0, 'deck', 'stone', 38.02, METERS, 3.42, 4.6);
rope(top, 38.42);
turn(0);

export const getDeck = (id: string) => surfaces.find(d => d.id === id)!;

export interface Contact {
  deck: Surface;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  slope: number;
}

export function turnLocal(i: number, x: number, z: number) {
  const dx = x - lane(i) + RADIUS,
    dz = (path(i) - z) * direction(i);
  const t = clamp(Math.atan2(dz, dx) / PI);
  return { dr: Math.hypot(dx, dz) - RADIUS, t, dz };
}

export function deckHeight(d: Surface, s: number) {
  return mix(d.y, d.end, clamp((s - d.a) / (d.b - d.a)));
}

/** Samples feet, with a small sole allowance. Collision is independent from rendering. */
export function contact(d: Surface, x: number, z: number, time: number, pad = 0.095): Contact | undefined {
  const { row, w, a, b } = d;
  let s = sAt(row, z),
    dx = x - d.x;
  let y = d.y,
    vx = 0,
    vz = 0,
    slope = 0;
  if (d.form === 'stairs') {
    const { dr, t, dz } = turnLocal(row, x, z);
    if (dz < -0.018 || Math.abs(dr) > w * 0.5 + pad) return;
    y = mix(d.y, d.end, t);
    slope = Math.atan(TURN_HEIGHT / (RADIUS * PI));
  } else {
    if (d.form === 'iron') {
      const q = shake(d.n!, time);
      dx -= q.dx;
      s += q.dz * direction(row);
      y += q.dy + dx * Math.tan(q.roll);
      vx = q.vx;
      vz = q.vz;
    }
    if (s < a - pad || s > b + pad || Math.abs(dx) > w * 0.5 + pad) return;
    if (d.form === 'ramp') {
      if (Math.abs(dx) > w * 0.5) return;
      if (s < LIP - 0.001) {
        const angle = rampAngleAt(s);
        y = rampPoint(angle).y;
        slope = angle;
      } else return;
      return { deck: d, x, z, y, vx, vz, slope };
    }
    if (d.form === 'post') {
      const u = s - (a + b) * 0.5;
      const yc = Math.sqrt(Math.max(0, sq(POST_R) - sq(clamp(u, -POST_R * 0.83, POST_R * 0.83))));
      y += yc - POST_R;
      vz = woodRoll(d.n!) * yc;
      slope = -Math.asin(clamp(u / POST_R, -0.83, 0.83));
    }
    if (d.form === 'log') {
      const r = LOG_R,
        off = Math.abs(dx);
      if (off > r * 0.88) return;
      y = Math.sqrt(r * r - dx * dx) - r;
      vx = -LOG_OMEGA * (y + r);
    } else if (d.end !== d.y) {
      y = deckHeight(d, s);
      slope = Math.atan2(d.end - d.y, b - a);
    }
  }
  return { deck: d, x, z, y, vx, vz, slope };
}

/** Highest reachable contact. Pads are for toes, never for the gap as a whole. */
export function groundAt(x: number, z: number, maxY: number, time: number, pad = 0.095) {
  let best: Contact | undefined;
  for (const d of surfaces) {
    const c = contact(d, x, z, time, pad);
    if (c && c.y <= maxY && (!best || c.y > best.y)) best = c;
  }
  return best;
}

/** Distance from the spinning wooden shutter. Negative clearance means the body overlaps it. */
export function wheelClearance(side: 1 | -1, y: number, time: number, h = 1.76) {
  const center = wheelTurn(time);
  const angle = (v: number) =>
    side === 1
      ? Math.asin(clamp((v - WHEEL.y) / WHEEL.r, -1, 1))
      : PI - Math.asin(clamp((v - WHEEL.y) / WHEEL.r, -1, 1));
  return WHEEL.opening - Math.max(Math.abs(wrap(angle(y + 0.1) - center)), Math.abs(wrap(angle(y + h) - center)));
}

export function wheelS(side: 1 | -1, y: number) {
  return WHEEL.s - side * Math.sqrt(Math.max(0, sq(WHEEL.r) - sq(y + 0.85 - WHEEL.y)));
}

// Landing on the north stair.
const sphereStart = section('launch', 1, 'deck', 'stone', 0, 5.68, 3.58, FLIGHTS[1].start);
save(sphereStart, 'Hanging Spheres', 1.58);
// Ends stay clear of the next rock terrace, even with the rider at full extension.
rope(sphereStart, 5.37, 4.5);

export const hooks: Hook[] = [];

export interface Hook {
  id: number;
  row: number;
  n: number;
  type: 'sphere' | 'bar';
  s: number;
  x: number;
  y: number;
  length: number;
}

export const BALL_RADIUS = 0.97;
export const HAND_REACH = 1.994;
export const SPHERE_GAP = 5.18;
export const BAR_GAP = 4.54;

function gantry(row: number, type: Hook['type'], n: number, s: number, y: number, length: number, dx: number) {
  const hook = { id: hooks.length, row, type, n, s, x: lane(row) + dx, y, length };
  hooks.push(hook);
}

for (let j = 0; j < 6; j++)
  gantry(1, 'sphere', j, 8.57 + SPHERE_GAP * j, 12.38 + 0.54 * j, 4.12 + (j % 2) * 0.17, Math.sin(j * 2.27) * 0.14);
const anvil = section('anvil', 1, 'deck', 'wood', 37.15, METERS, 3.32, 13.4);
rope(anvil, 37.54);
turn(1);
const barStart = section('barStart', 2, 'deck', 'stone', 0, 4.22, 3.42, 18.6);
save(barStart, 'Swinging Bars', 1.34);
rope(barStart, 3.91, 6.28);
for (let j = 0; j < 4; j++) gantry(2, 'bar', j, 7.18 + BAR_GAP * j, 21.28 + 0.77 * j, 2.74 + j * 0.11, 0);
const ironBase = section('ironBase', 2, 'deck', 'wood', 23.56, 27.26, 3.46, 21.84);
save(ironBase, 'Iron Pillars', 24.41);
rope(ironBase, 24.02, 7.57);
for (let n = 0; n < 3; n++) {
  const s = 29.56 + 3.42 * n;
  const platform = section(
    'iron' + n,
    2,
    'iron',
    'iron',
    s - 0.84,
    s + 0.84,
    1.67,
    22.38 + n * 0.52,
    [0.09, -0.17, 0.06][n],
    22.38 + n * 0.52,
    n
  );
  if (n === 1) rope(platform, s, 4.29);
}
const upper = section('ironLanding', 2, 'deck', 'stone', 38.81, METERS, 3.26, 23.9);
rope(upper, 39.19, 6.47);
turn(2);
const spinBase = section('spinBase', 3, 'deck', 'wood', 0, 4.7, 3.22, 29.1);
save(spinBase, 'Spinning Posts', 1.35);
rope(spinBase, 4.31, 5.62);

export function shake(n: number, time: number) {
  const f = 3.1 + n * 0.83,
    p = f * time + 2.31 * n,
    a = 0.236 + 0.052 * n;
  const b = time * 2.35 + n * 1.23,
    c = 1.63 * p;
  return {
    dx: a * Math.sin(p),
    dz: 0.132 * Math.cos(b),
    dy: 0.036 * Math.cos(c),
    vx: a * f * Math.cos(p),
    vz: -0.132 * 2.35 * Math.sin(b),
    roll: 0.076 * Math.sin(p + 0.55)
  };
}

/** Rope anchors are sampled from the same translation and roll as the platform. */
export function anchor(line: Lifeline, time: number): Point {
  const d = line.deck;
  if (d.form !== 'iron') return line;
  const shift = shake(d.n!, time),
    offset = line.x - d.x;
  return {
    x: d.x + shift.dx + offset * Math.cos(shift.roll),
    y: line.y + shift.dy + offset * Math.sin(shift.roll),
    z: line.z + shift.dz
  };
}

export const POST_R = 0.598,
  POST_GAP = 1.635;
export const woodRoll = (n: number) => (n % 2 === 0 ? -1 : 1) * (2.39 + 0.14 * n);
for (let n = 0; n < 7; n++) {
  const s = 5.344 + n * POST_GAP;
  const y = FLIGHTS[3].start + 0.173 * (n + 1);
  const post = section('post' + n, 3, 'post', 'wood', s - POST_R, s + POST_R, 3.14, y, 0, y, n);
  if (n === 2 || n === 5) rope(post, s, n === 2 ? 6.36 : 7.38);
}
export const CHIMNEY = {
  begin: 20.27,
  end: 23.56,
  x: lane(3),
  half: 0.655,
  base: 30.46,
  top: 39.1,
  ropeOffset: 1.89,
  braceReach: 0.83,
  outerWall: 1.52
};
const refuge = section('chimneyBase', 3, 'deck', 'stone', 15.82, CHIMNEY.end, 4.99, CHIMNEY.base);
save(refuge, 'Chimney', 17.62);
rope(refuge, 16.38);
const lip = section('chimneyLip', 3, 'deck', 'stone', CHIMNEY.end, 28.5, 5.16, CHIMNEY.top);
export const sideLine: Lifeline = {
  row: 3,
  deck: lip,
  x: CHIMNEY.x + CHIMNEY.ropeOffset,
  y: CHIMNEY.top,
  z: zAt(3, CHIMNEY.end - 0.181),
  len: 9.2,
  side: 0
};
ropes.push(sideLine);
section('walk', 3, 'bridge', 'wood', 28.5, 36.82, 2.82, 39.1);
const stairhead = section('stairhead', 3, 'deck', 'stone', 36.82, METERS, 3.24, 39.1);
rope(stairhead, 37.33);
turn(3);
export const RAMP = { begin: 20.88, radius: 5.21, y: 44.3, h: 6.8, width: 4.88 };
export const LIP = RAMP.begin + RAMP.radius;
export const rampPoint = (angle: number) => ({
  s: RAMP.begin + Math.sin(angle) * RAMP.radius,
  y: RAMP.y + RAMP.radius * (1 - Math.cos(angle))
});
export const rampAngleAt = (s: number) => Math.asin(clamp((s - RAMP.begin) / RAMP.radius));
export const woodAt = (y: number) =>
  RAMP.begin + Math.sqrt(Math.max(0, RAMP.radius ** 2 - clamp(RAMP.y + RAMP.radius - y, 0, RAMP.radius) ** 2));
const summitStart = section('summitStart', 4, 'deck', 'stone', 0, 8.4, 4.62, 44.3);
save(summitStart, 'Final Ramp', 1.59);
rope(summitStart, 7.9, 7.04);
const approach = section('runway', 4, 'bridge', 'wood', 8.4, RAMP.begin, RAMP.width, 44.3);
rope(approach, RAMP.begin - 1.04, 6.92);
section('ramp', 4, 'ramp', 'wood', RAMP.begin, LIP, RAMP.width, RAMP.y, 0, RAMP.y + RAMP.h);
export const SUMMIT = section('peak', 4, 'plateau', 'grass', LIP, 132, 11.43, 51.1);
