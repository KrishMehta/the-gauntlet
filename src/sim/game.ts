import { HighPath } from './high';
import { cliffX } from './rock';
import { Pendulum } from './swing';
import {
  anchor,
  CHIMNEY,
  clamp,
  contact,
  damp,
  direction,
  ease,
  face,
  FLIGHTS,
  getDeck,
  groundAt,
  hooks,
  lane,
  LIP,
  LOG_R,
  METERS,
  mix,
  PI,
  RADIUS,
  RAMP,
  ropes,
  sAt,
  saves,
  shake,
  surfaces,
  turnLocal,
  WHEEL,
  wheelClearance,
  wheelS,
  woodAt,
  wrap,
  zAt
} from './course';
import type { Contact, Lifeline, Point, Surface } from './course';

export const STEP = 1 / 120;
export const GRAVITY = 17.45,
  WALK = 4.56,
  SPRINT = 7.35,
  JUMP = 6.9;
export type Mode = 'practice' | 'presentation' | 'trial';
export type State =
  'ground' | 'air' | 'hang' | 'pull' | 'rope' | 'swing' | 'brace' | 'dagger' | 'slide' | 'dead' | 'won';

export interface Input {
  forward: number;
  right: number;
  yaw: number;
  sprint: boolean;
  grab: boolean;
  jump: boolean;
  drop: boolean;
  dagger: boolean;
}

export const neutral = (): Input => ({
  forward: 0,
  right: 0,
  yaw: 0,
  sprint: false,
  grab: false,
  jump: false,
  drop: false,
  dagger: false
});
export type EventKind =
  | 'start'
  | 'jump'
  | 'land'
  | 'drop'
  | 'rope'
  | 'grab'
  | 'pull'
  | 'step'
  | 'gravel'
  | 'checkpoint'
  | 'split'
  | 'slide'
  | 'impact'
  | 'finish'
  | 'dead'
  | 'chain'
  | 'release'
  | 'dagger'
  | 'creak'
  | 'scrape'
  | 'wind'
  | 'restart';
export type SimEvent = { kind: EventKind; strength?: number; note?: string };
export type Failure =
  | 'Lost your footing'
  | 'Missed the landing'
  | 'Lost your grip'
  | 'Blown off balance'
  | 'Slipped from the ramp'
  | 'Missed the catch'
  | 'Fell from the ledge';

interface Offset extends Point {
  span: number;
}

interface Hold {
  deck: Surface;
  hand: Point;
  nx: number;
  nz: number;
  offset?: Offset;
}

const toward = (cur: number, to: number, step: number) => cur + clamp(to - cur, -step, step);
const point = (p: Point) => ({ x: p.x, y: p.y, z: p.z });
const length = (x: number, z: number) => Math.sqrt(x * x + z * z);
const spokeRadius = WHEEL.r + 0.416,
  wheelFace = WHEEL.width * 0.5 + 0.115;

export class Run {
  mode: Mode;
  p: Point;
  v: Point = { x: 0, y: 0, z: 0 };
  yaw = 0;
  row = 0;
  state: State = 'ground';
  pendulums = hooks.map(h => new Pendulum(h.id));
  swing?: Pendulum;
  lastHook = -1;
  trailing?: Pendulum;
  high = new HighPath();
  floor?: Contact;
  checkpoint = 0;
  elapsed = 0;
  time = 0;
  started = false;
  penalties = 0;
  falls = 0;
  recoveries = 0;
  splits: number[] = [];
  stateTime = 0;
  sinceLanding = 10;
  landing = 0;
  sinceGrab = 10;
  sinceRope = 10;
  exhausted = false;
  stamina = 1;
  grip = 1;
  lean = 0;
  stride = 0;
  wind = 0;
  sprinting = false;
  crouching = false;
  buffer = 0;
  coyote = 0;
  catchGrace = 0;
  height = 0;
  tilt = 0;
  gripLock = 0;
  balance = 0;
  slipping = 0;
  wall = 0;
  private directionGrace = 0;
  hold?: Hold;
  line?: Lifeline;
  lineOffset?: Offset;
  leftHand?: Point;
  rightHand?: Point;
  rightFoot?: Point;
  leftFoot?: Point;
  pullStart?: Point;
  progress = 0;
  fallReason: Failure = 'Missed the landing';
  floorTime = 0;
  recovery = 0;
  tookOff = false;
  lastFloor?: Surface;
  events: SimEvent[] = [];

  constructor(mode: Mode = 'practice', checkpoint = 0) {
    this.mode = mode;
    this.checkpoint = mode === 'practice' ? clamp(Math.trunc(checkpoint), 0, saves.length - 1) : 0;
    this.p = point(saves[this.checkpoint]);
    this.splits.length = saves[this.checkpoint].row;
    this.respawn();
  }

  emit(kind: EventKind, strength = 1, note?: string) {
    this.events.push({ kind, strength, note });
  }

  setState(state: State) {
    if (state !== this.state) {
      this.state = state;
      this.stateTime = 0;
    }
  }

  get total() {
    return this.elapsed + this.penalties;
  }

  get reachingLine() {
    return (
      this.state === 'rope' &&
      !!this.lineOffset &&
      !!this.leftHand &&
      Math.hypot(this.p.x - this.leftHand.x, this.p.z - this.leftHand.z) > 0.585
    );
  }

  get speed() {
    return length(this.v.x, this.v.z);
  }

  get s() {
    return sAt(this.row, this.p.z);
  }

  get facing() {
    return this.floor?.deck.form === 'stairs'
      ? face(this.row) + direction(this.row) * turnLocal(this.row, this.p.x, this.p.z).t * PI
      : face(this.row);
  }

  get rise() {
    return this.p.y - this.height;
  }

  get danger() {
    return this.state === 'dead'
      ? 0
      : Math.max(Math.abs(this.lean), 1 - this.grip, clamp((-this.rise - 0.3) / 3), this.state === 'hang' ? 0.65 : 0);
  }

  respawn() {
    const cp = saves[this.checkpoint];
    this.p = point(cp);
    this.v = { x: 0, y: 0, z: 0 };
    this.row = cp.row;
    this.yaw = face(cp.row);
    this.floor = groundAt(this.p.x, this.p.z, this.p.y + 0.3, this.time);
    this.height = this.p.y = this.floor?.y ?? cp.y;
    this.setState('ground');
    this.stateTime = this.floorTime = this.wind = this.recovery = 0;
    this.tookOff = false;
    this.sinceLanding = this.sinceRope = this.sinceGrab = 10;
    this.landing =
      this.tilt =
      this.balance =
      this.lean =
      this.gripLock =
      this.buffer =
      this.catchGrace =
      this.wall =
      this.slipping =
      this.stride =
        0;
    this.stamina = this.grip = 1;
    this.directionGrace = 0;
    this.coyote = 0.115;
    this.exhausted = this.sprinting = this.crouching = false;
    this.lastFloor = this.floor?.deck;
    this.fallReason = 'Missed the landing';
    this.clearHold();
    this.high.reset();
    this.lastHook = -1;
    this.pendulums = hooks.map(h => new Pendulum(h.id));
  }

  retry() {
    if (this.mode === 'presentation') return;
    if (this.mode === 'trial') this.penalties += 10;
    this.respawn();
    this.emit('restart', 1, saves[this.checkpoint].name);
  }

  clearHold() {
    this.leftFoot = this.rightFoot = undefined;
    this.trailing = this.swing = undefined;
    this.lineOffset = this.line = this.hold = this.leftHand = this.rightHand = this.pullStart = undefined;
    this.progress = 0;
  }

  fail() {
    this.setState('dead');
    this.falls++;
    this.clearHold();
    this.emit('dead', 1, this.fallReason);
  }

  tick(input: Input, dt = STEP) {
    if (this.state === 'dead' || this.state === 'won') return;
    if (!this.started && (input.forward || input.right || input.jump || input.dagger)) {
      this.started = true;
      this.emit('start');
    }
    this.time += dt;
    this.recovery = Math.max(0, this.recovery - dt);
    if (this.started) this.elapsed += dt;
    this.sinceLanding += dt;
    this.sinceRope += dt;
    this.sinceGrab += dt;
    this.stateTime += dt;
    this.gripLock = Math.max(0, this.gripLock - dt);
    this.directionGrace = Math.max(0, this.directionGrace - dt);
    this.buffer = input.jump ? 0.155 : Math.max(0, this.buffer - dt);
    this.catchGrace = input.grab ? 0.14 : Math.max(0, this.catchGrace - dt);
    if (this.stamina <= 0.02) this.exhausted = true;
    else if (this.stamina >= 0.22) this.exhausted = false;
    this.wind =
      (0.055 + this.row * 0.14) *
      (0.53 + 0.46 * Math.sin(this.time * 1.3) + 0.22 * Math.sin(this.time * 3.5 + this.p.z * 0.35));
    this.wall = Math.max(0, this.wall - dt);
    const wasSwing = this.swing;
    for (const swing of this.pendulums) swing.tick(this, input, dt);
    if (wasSwing || this.high.intercept(this, input, dt)) return;
    if (this.state === 'hang' || this.state === 'pull' || this.state === 'rope') {
      this.climb(input, dt);
    } else {
      this.move(input, dt);
    }
    if (this.p.y < this.height - 10.5) this.fail();
  }

  private move(i: Input, dt: number) {
    const p = this.p,
      v = this.v,
      prev = point(p);
    const yaw = i.yaw;
    const norm = Math.max(1, length(i.forward, i.right));
    const dx = (-i.forward * Math.sin(yaw) + i.right * Math.cos(yaw)) / norm;
    const dz = (-i.forward * Math.cos(yaw) - i.right * Math.sin(yaw)) / norm;
    let floor = this.floor;
    const d = floor?.deck;
    this.floorTime = floor ? this.floorTime + dt : 0;
    this.coyote = floor ? 0.112 : Math.max(0, this.coyote - dt);
    this.crouching = i.drop && !!floor;
    this.sprinting = i.sprint && !i.drop && !this.exhausted && norm > 0 && !!(dx || dz);
    // Plant a foot after a mantle onto a small stone before accelerating.
    // A deliberate jump still takes off immediately.
    const weight =
      this.recovery > 0 && (d?.form === 'granite' || d?.form === 'iron') ? ease((0.4 - this.recovery) / 0.39) : 1;
    const pace = (this.crouching ? 1.88 : this.sprinting ? SPRINT : WALK) * weight;
    const targetY = dx || dz ? Math.atan2(-dx, -dz) : this.yaw;
    this.yaw += wrap(targetY - this.yaw) * (1 - Math.exp(-(floor ? 17 : 8) * dt));
    this.tilt = damp(this.tilt, floor?.slope ?? 0, 11, dt);
    let accel = floor ? (this.crouching ? 22 : this.sprinting ? 22 : 29) : 9;
    if (this.high.needRunUp && this.recovery > 0.16 && v.z > 0) accel = 7.5;
    let vx = 0,
      vz = 0;
    if (floor) {
      this.height = floor.y;
      this.lastFloor = d;
      this.grip = clamp(this.grip + dt * 0.42);
      this.stamina = clamp(
        this.stamina + dt * (this.sprinting && this.speed > 4 ? -0.081 : this.speed < 0.5 ? 0.28 : 0.115)
      );
      vx = floor.vx;
      vz = floor.vz;
      if (d?.form === 'post') {
        const off = p.x - d.x;
        this.balance = off / (d.w * 0.5);
        this.lean = damp(this.lean, clamp(this.balance + 0.14 * Math.sin(this.stride * 4), -1, 1), 12, dt);
        this.slipping = 0;
        accel = 23;
      } else if (d?.form === 'iron') {
        const q = shake(d.n!, this.time);
        const off = p.x - d.x - q.dx;
        this.balance = off / (d.w * 0.52);
        this.slipping += dt * (off * 1.36 - 1.56 * this.slipping - q.roll * 5.32);
        vx += this.slipping;
        this.lean = damp(this.lean, clamp(this.balance + q.roll * 1.6, -1, 1), 10, dt);
        accel = 16;
      } else if (d?.form === 'log') {
        const off = p.x - d.x;
        this.slipping += dt * (off * 3.85 - this.slipping * 3.12);
        vx += this.slipping;
        accel = 18;
        this.lean = damp(this.lean, clamp((off / LOG_R) * 1.15 + v.x * 0.09, -1, 1), 15, dt);
        this.balance = off / (LOG_R * 0.88);
      } else {
        this.lean = damp(this.lean, 0, 9, dt);
        this.slipping = 0;
        this.balance = 0;
      }
      if (d?.form === 'stairs') {
        const t = turnLocal(d.row, p.x, p.z).t;
        const heading = face(d.row) + direction(d.row) * PI * t;
        const alignment = Math.cos(heading - yaw);
        if (alignment > 0.6 && i.forward > 0 && !i.right) {
          const inward = turnLocal(d.row, p.x, p.z).dr * 0.92;
          vx -= Math.cos(PI * t) * inward;
          vz += direction(d.row) * Math.sin(PI * t) * inward;
        }
      }
    }
    const hasInput = dx || dz;
    const takeoff = this.buffer > 0 && this.coyote > 0 && !i.drop;
    // From rest the arrow key or stick can land a few frames after Jump.
    // Spend the one directed launch impulse then, with no second lift.
    if (takeoff) this.directionGrace = !hasInput && length(v.x - vx, v.z - vz) < 0.55 ? 0.09 : 0;
    const lateDirection = this.directionGrace > 0 && this.state === 'air' && this.tookOff && v.y > 0;
    if (hasInput && (takeoff || lateDirection)) {
      this.directionGrace = 0;
      const push = Math.max(0, 3.76 - (v.x * dx + v.z * dz));
      v.x += dx * push;
      v.z += dz * push;
    }
    if (takeoff) {
      this.stamina = clamp(this.stamina - 0.045);
      this.tookOff = true;
      v.y = JUMP;
      this.coyote = this.buffer = 0;
      this.emit('jump');
      this.setState('air');
      this.floor = floor = undefined;
      this.fallReason = 'Missed the landing';
      this.gripLock = 0.115;
    }
    if (!floor) {
      this.lean = damp(this.lean, 0, 6, dt);
      this.grip = clamp(this.grip + dt * 0.235);
    }
    if (floor) {
      const traction = d?.form === 'log' || d?.form === 'post' ? 1 : d?.form === 'iron' ? 0.62 : hasInput ? 0.048 : 0;
      const wx = dx * pace + vx + this.wind * traction,
        wz = dz * pace + vz;
      const mult = clamp(((hasInput ? accel : 31) * dt) / Math.max(0.001, length(wx - v.x, wz - v.z)));
      v.x = mix(v.x, wx, mult);
      v.z = mix(v.z, wz, mult);
      v.y = 0;
    } else {
      // Preserve the launch velocity. Opposing input steers quickly, releasing movement brakes gently.
      if (hasInput) {
        // Sprint requires footing. Keep the speed of a fast takeoff or
        // release without letting Shift add a second impulse in midair.
        const u = Math.max(WALK, Math.min(SPRINT, this.speed - (i.sprint ? 0 : 0.6) * dt));
        v.x = toward(v.x, dx * u, dt * 9.5);
        v.z = toward(v.z, dz * u, dt * 9.5);
      } else {
        v.x = toward(v.x, 0, dt * 4.8);
        v.z = toward(v.z, 0, dt * 4.8);
      }
      v.x += this.wind * 1.6 * dt;
      v.y -= GRAVITY * dt;
    }
    p.x += v.x * dt;
    p.z += v.z * dt;
    p.y += v.y * dt;
    this.collide(prev);
    if (!floor && this.row === 1) for (const arm of this.pendulums) arm.deflect(this);
    // A falling sole must cross a top plane before it can land there.
    const striding =
      this.row === 3 &&
      this.s > 4.5 &&
      this.s < 16.03 &&
      (!!floor || (this.stateTime < 0.088 && this.v.y <= 0)) &&
      Math.abs(v.z) > 5.17;
    const c = groundAt(
      p.x,
      p.z,
      prev.y + (striding ? 0.377 : floor ? 0.29 : 0.022),
      this.time,
      striding ? 0.239 : 0.095
    );
    if (c && v.y <= 0 && p.y - c.y <= (floor ? 0.34 : 0.009)) {
      if (!floor) {
        this.landing = clamp((-v.y - 1) / 7);
        this.sinceLanding = 0;
        if (v.y < -1.55) this.emit('land', this.landing);
      }
      if (floor && floor.deck !== c.deck && Math.abs(this.balance) > 0.69) this.recovery = 0.4;
      p.y = c.y;
      v.y = 0;
      this.floor = c;
      this.height = c.y;
      this.setState('ground');
      this.stride += this.speed * dt;
      if (c.deck.form === 'ramp') this.high.enter(this);
      this.secure(c);
    } else {
      if (floor)
        this.fallReason = d?.form === 'log' || d?.form === 'post' ? 'Lost your footing' : 'Fell from the ledge';
      this.floor = undefined;
      this.setState('air');
      if (!i.drop && this.catchGrace > 0 && this.gripLock <= 0 && this.grip > 0.07) this.tryCatch(i);
    }
  }

  /** A long jump may clear the usual checkpoint deck. Credit the preceding
   * obstacle once a rider secures a later foothold, never while airborne. */
  reach(d: Surface) {
    for (let n = saves.length - 1; n > this.checkpoint; n--) {
      const marker = saves[n];
      if (marker.row !== d.row || (d.save !== n && sAt(d.row, marker.z) > d.b)) continue;
      this.checkpoint = n;
      this.emit('checkpoint', 1, marker.name);
      break;
    }
  }

  private secure(c: Contact) {
    const d = c.deck;
    this.tookOff = false;
    this.row = d.row;
    if (this.state === 'ground') this.reach(d);
    if (d.form === 'plateau' && this.s > LIP + 3.25) {
      this.splits[4] = this.total;
      this.setState('won');
      this.v = { x: 0, y: 0, z: 0 };
      this.sprinting = false;
      this.emit('finish');
    }
    if (d.row > this.splits.length) {
      this.splits[d.row - 1] = this.total;
      this.emit('split', 1, String(d.row));
    }
  }

  private collide(prev: Point) {
    const p = this.p,
      v = this.v;
    // Match the textured escarpment at the hips, shoulders and shins.
    // Let the rider glance off a ledge without turning a slip into a bounce.
    if (p.x < lane(this.row) - 1.52 || p.y < this.height - 1.25) {
      const wall = Math.max(cliffX(p.y + 0.4, p.z), cliffX(p.y + 0.96, p.z), cliffX(p.y + 1.5, p.z)) + 0.245;
      if (p.x < wall) {
        p.x = wall;
        v.x = Math.max(v.x, 0);
        if (this.wall <= 0) {
          this.emit('gravel', 0.6);
          this.wall = 0.32;
        }
      }
    }
    // The spokes sweep out a solid disk on each side, including the
    // opening. A lateral step cannot pass through the axle or its hoops.
    const inboard = WHEEL.width * 0.5 - 0.398,
      outboard = WHEEL.width * 0.5 + 0.29;
    if (Math.abs(p.x) > inboard && Math.abs(p.x) < outboard && p.z < -30 && p.z > -39 && p.y > -0.6 && p.y < 8.12) {
      const dz = p.z + WHEEL.s,
        dy = clamp(WHEEL.y, p.y + 0.1, p.y + (this.crouching ? 1.18 : 1.66)) - WHEEL.y;
      if (dz * dz + dy * dy < spokeRadius * spokeRadius) {
        if (Math.abs(prev.x) <= inboard || Math.abs(prev.x) >= outboard) {
          p.x = Math.sign(p.x) * (Math.abs(prev.x) <= inboard ? inboard : outboard);
          v.x = 0;
        } else {
          p.z = -WHEEL.s + Math.sign(dz) * Math.sqrt(spokeRadius * spokeRadius - dy * dy);
          v.z = 0;
        }
      }
    }
    if (Math.abs(p.x) < WHEEL.width / 2 + 0.13 && p.z < -29 && p.z > -40 && p.y > 0.8 && p.y < 8.1) {
      for (const side of [1, -1] as const) {
        const s = wheelS(side, p.y),
          old = -prev.z - wheelS(side, prev.y);
        if (Math.abs(-p.z - s) < 0.305 && wheelClearance(side, p.y, this.time, this.crouching ? 1.18 : 1.73) < 0) {
          const push = Math.sign(old) || -1;
          p.z = -s - push * 0.306;
          if (v.z * push > 0) v.z = 0;
          if (this.wall <= 0 && length(p.x - prev.x, p.z - prev.z) > 0.032) this.emit('scrape', 0.34);
          this.wall = 0.22;
        }
      }
    }
    if (this.row === 3 && p.y < CHIMNEY.top - 0.1 && p.y > CHIMNEY.base - 2) {
      const s = this.s,
        ax = Math.abs(p.x - CHIMNEY.x);
      if (s > CHIMNEY.begin - 0.16 && s < CHIMNEY.end && ax > CHIMNEY.half - 0.167 && ax < CHIMNEY.outerWall) {
        if (sAt(3, prev.z) <= CHIMNEY.begin - 0.159) {
          p.z = zAt(3, CHIMNEY.begin - 0.16);
          v.z = 0;
        } else {
          p.x = CHIMNEY.x + Math.sign(p.x - CHIMNEY.x) * (ax > 0.98 ? CHIMNEY.outerWall : CHIMNEY.half - 0.167);
          v.x = 0;
        }
      }
    }
    if (
      this.row === 4 &&
      p.y >= RAMP.y - 0.12 &&
      p.y < FLIGHTS[4].end &&
      this.state === 'air' &&
      Math.abs(p.x - lane(4)) < RAMP.width * 0.5 &&
      this.s > RAMP.begin
    ) {
      const wall = woodAt(p.y);
      if (this.s > wall) {
        p.z = -wall;
        v.z = 0;
      }
    }
    // Resolve the actual vertical faces so a short jump cannot pass through a pillar.
    for (const d of surfaces) {
      if (d.form === 'stairs' || d.form === 'bridge' || d.form === 'log' || d.form === 'ramp' || d.form === 'post')
        continue;
      const shift = d.form === 'iron' ? shake(d.n!, this.time) : undefined;
      const s = sAt(d.row, p.z - (shift?.dz ?? 0)) - d.a,
        dx = p.x - d.x - (shift?.dx ?? 0),
        w = d.w * 0.5 + 0.145,
        b = d.b - d.a;
      if (
        Math.abs(dx) > w ||
        s < -0.145 ||
        s > b + 0.145 ||
        p.y >= d.y - (this.floor?.deck.form === 'log' || this.floor?.deck.form === 'post' ? 0.355 : 0.125) ||
        p.y < d.y - (d.form === 'granite' ? 13 : d.id === 'chimneyLip' ? 11 : 2.35)
      )
        continue;
      const depthX = w - Math.abs(dx),
        depthZ = 0.145 + Math.min(s, b - s);
      if (depthX < depthZ) {
        p.x = d.x + (shift?.dx ?? 0) + w * (Math.sign(dx) || 1);
        v.x = shift?.vx ?? 0;
      } else {
        p.z = zAt(d.row, s < b / 2 ? d.a - 0.145 : d.b + 0.145) + (shift?.dz ?? 0);
        v.z = shift?.vz ?? 0;
      }
    }
    if (this.floor?.deck.form === 'stairs') {
      const d = this.floor.deck;
      const { dr, t, dz } = turnLocal(d.row, p.x, p.z);
      if (dz > 0 && Math.abs(dr) > d.w / 2 - 0.16) {
        const radius = RADIUS + Math.sign(dr) * (d.w / 2 - 0.16);
        p.x = lane(d.row) - RADIUS + radius * Math.cos(PI * t);
        p.z = zAt(d.row, METERS + radius * Math.sin(PI * t));
      }
    }
  }

  private throughWall(deck: Surface) {
    if (deck.id !== 'wheelExit' || Math.abs(this.p.x) > wheelFace) return false;
    const side = wheelS(-1, this.p.y);
    return -this.p.z < side && this.p.y > 0.37 && wheelClearance(-1, this.p.y, this.time) < 0;
  }

  /** Shared by the catch action and its early HUD cue. Include chains and moving pendants. */
  nearbyLine(preview = false): { line: Lifeline; arm?: Pendulum } | undefined {
    if (this.sinceRope <= 0.8 || this.v.y >= (preview ? -0.5 : -1.8) || this.rise >= (preview ? -0.32 : -0.73)) return;
    // Give a falling player time to react before a fast downhill pass.
    // Predictions affect only the prompt. Catching requires actual contact.
    const within = (x: number, z: number, limit: number) => {
      const dx = x - this.p.x,
        dz = z - this.p.z;
      const ahead = preview ? clamp((dx * this.v.x + dz * this.v.z) / Math.max(0.01, this.speed ** 2), 0, 0.24) : 0;
      return length(dx - this.v.x * ahead, dz - this.v.z * ahead) < limit;
    };
    if (this.row === 1 || this.row === 2) {
      for (const arm of this.pendulums) {
        if (arm.hook.row !== this.row || arm.hook.n % 2 !== 1) continue;
        const at = arm.at(),
          x = at.x + 0.85;
        if (at.y - this.p.y > (preview ? 1.72 : 2.5) && at.y - this.p.y < 9 && within(x, at.z, 2.25)) {
          // The far end of a swaying line can graze the rock. Only accept
          // catches on the exposed side, where the hands can reach it.
          if (Math.max(cliffX(this.p.y + 0.4, at.z), cliffX(this.p.y + 1.3, at.z)) > x + 0.14) continue;
          const deck = getDeck(this.row === 1 ? 'launch' : 'barStart');
          return { line: { x, y: at.y, z: at.z, row: this.row, deck, len: 8, side: 1 }, arm };
        }
      }
    }
    if (!preview && (this.v.y >= -1.9 || this.rise >= -0.78)) return;
    let closest = 2.26,
      candidate: Lifeline | undefined;
    for (const rope of ropes) {
      if (rope.row > this.row || this.throughWall(rope.deck)) continue;
      const spot = anchor(rope, this.time),
        dist = length(this.p.x - spot.x, this.p.z - spot.z);
      const dip = spot.y - this.p.y;
      if (dip > (preview ? 0.29 : 0.82) && dip < rope.len + 1.8 && within(spot.x, spot.z, closest)) {
        closest = dist;
        candidate = rope;
      }
    }
    if (candidate) return { line: candidate };
  }

  tryCatch(i: Input) {
    if (this.row === 1 || this.row === 2) {
      for (const swing of this.pendulums) if (swing.tryCatch(this)) return;
    }
    const rescue = this.nearbyLine();
    if (rescue) {
      this.rescue(rescue.line, rescue.arm);
      return;
    }
    if (this.v.y > 2.5) return;
    let best = 0.84,
      hold: Hold | undefined;
    for (const deck of surfaces) {
      if (['stairs', 'log', 'bridge', 'post', 'ramp'].includes(deck.form)) continue;
      const offset = deck.form === 'iron' ? shake(deck.n!, this.time) : undefined;
      const cx = deck.x + (offset?.dx ?? 0),
        shift = offset?.dz ?? 0;
      const s = sAt(deck.row, this.p.z - shift),
        x = clamp(this.p.x, cx - deck.w / 2, cx + deck.w / 2),
        z = zAt(deck.row, clamp(s, deck.a, deck.b)) + shift;
      const y = deck.y + (offset ? offset.dy + (x - cx) * Math.tan(offset.roll) : 0);
      const dx = this.p.x - x,
        dz = this.p.z - z,
        d = length(dx, dz);
      const dip = y - this.p.y;
      if (d < 0.035 || d > best || dip < 0.04 || dip > 2.31 || (deck === this.lastFloor && this.stateTime < 0.25))
        continue;
      if (dip < 0.35 && d > 0.48) continue;
      // The outer ring blocks an inward arm reach until the shoulders have
      // passed its rim. A line hanging on the outside remains accessible.
      if (deck.id === 'wheelExit' && Math.abs(this.p.x) > wheelFace && -this.p.z < WHEEL.s + spokeRadius) continue;
      if (this.throughWall(deck) || (deck.row > this.row && this.lastFloor?.form !== 'stairs')) continue;
      // A missed jump may be saved with the hands. Merely walking off one
      // pillar cannot turn each higher stone into a hands-free ladder.
      if (
        !this.tookOff &&
        deck !== this.lastFloor &&
        (deck.form === 'granite' ||
          deck.form === 'iron' ||
          this.lastFloor?.form === 'granite' ||
          this.lastFloor?.form === 'iron')
      )
        continue;
      if (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) < -0.28 && dip < 1.2) continue;
      best = d;
      hold = { deck, hand: { x, y, z }, nx: dx / d, nz: dz / d };
    }
    if (hold) this.hang(hold);
  }

  rescue(line: Lifeline, arm?: Pendulum) {
    this.trailing = arm;
    this.line = line;
    this.sinceRope = 0;
    this.recoveries++;
    this.penalties += 30;
    this.yaw = line.side === 0 ? PI : line.side * PI * 0.5;
    const at = anchor(line, this.time);
    const x = this.p.x - at.x - (arm ? 0.2 : line.side * 0.27),
      z = this.p.z - at.z + (line.side === 0 ? 0.25 : 0);
    const y = Math.max(0, this.p.y - at.y + 1.74);
    this.lineOffset = { x, y, z, span: clamp(Math.hypot(x, y, z) / 8.2, 0.09, 0.265) };
    this.v = { x: 0, y: 0, z: 0 };
    this.grip = Math.max(0.74, this.grip);
    this.setState('rope');
    this.floor = undefined;
    this.height = line.y;
    this.gripLine(at);
    this.emit('rope');
  }

  private gripLine({ x, y, z }: Point) {
    const a = this.p.y * 4.8;
    this.leftHand = { x, y: Math.min(y, this.p.y + 1.6 + 0.36 * Math.sin(a)), z };
    this.rightHand = { x, y: Math.min(y, this.p.y + 1.6 - 0.36 * Math.sin(a)), z };
  }

  hang(h: Hold) {
    this.hold = h;
    const { hand, nx, nz } = h;
    this.setState('hang');
    this.floor = undefined;
    this.yaw = Math.atan2(nx, nz);
    // Preserve the approach position and let the body swing underneath
    // the new grip as the arms extend. Work in the moving ledge's frame.
    const x = this.p.x - hand.x - nx * 0.34,
      y = this.p.y - hand.y + 1.98,
      z = this.p.z - hand.z - nz * 0.34;
    h.offset = { x, y, z, span: clamp(Math.hypot(x, y, z) / 7.2, 0.145, 0.295) };
    this.height = hand.y;
    this.v = { x: 0, y: 0, z: 0 };
    this.leftHand = { x: hand.x - 0.265 * nz, y: hand.y + 0.012, z: hand.z + 0.265 * nx };
    this.rightHand = { x: hand.x + 0.265 * nz, y: hand.y + 0.012, z: hand.z - 0.265 * nx };
    this.sinceGrab = this.buffer = 0;
    this.emit('grab');
  }

  letGo() {
    this.clearHold();
    this.setState('air');
    this.gripLock = 0.54;
    this.floor = undefined;
    this.coyote = 0;
    this.catchGrace = 0;
    this.fallReason = this.grip < 0.02 ? 'Lost your grip' : 'Fell from the ledge';
    this.emit('drop');
  }

  private climb(i: Input, dt: number) {
    this.grip = clamp(this.grip - dt * (this.state === 'rope' ? 0.088 : 0.123));
    if (i.drop || this.grip <= 0) {
      this.letGo();
      return;
    }
    if (this.line) {
      if (this.trailing) {
        const at = this.trailing.at();
        this.line.x = at.x + 0.85;
        this.line.y = at.y;
        this.line.z = at.z;
        this.height = this.line.y - 1.95;
      }
      const { deck, side } = this.line;
      const { x, y, z } = anchor(this.line, this.time);
      const off = this.lineOffset;
      const k = off ? 1 - ease(this.stateTime / off.span) : 0;
      this.p.x = x + (this.trailing ? 0.2 : side * 0.27) + (off?.x ?? 0) * k;
      this.p.z = z - (side === 0 ? 0.25 : 0) + (off?.z ?? 0) * k;
      if (off?.y && k > 0) this.p.y = y - 1.74 + off.y * k;
      if (off && k <= 0) {
        if (off.y > 0) this.p.y = y - 1.74;
        this.lineOffset = undefined;
      }
      if (k > 0)
        this.p.x = Math.max(
          this.p.x,
          0.218 +
            Math.max(
              cliffX(this.p.y + 0.36, this.p.z),
              cliffX(this.p.y + 0.92, this.p.z),
              cliffX(this.p.y + 1.5, this.p.z)
            )
        );
      const climb = (i.forward > 0 || i.jump) && !(k > 0 && off?.y);
      this.v.y = damp(this.v.y, climb ? 2.08 : i.forward < 0 ? -2.5 : 0, 14, dt);
      this.p.y += this.v.y * dt;
      if (this.trailing) {
        // During a catch the body can still be a couple of metres away
        // from the line. Resolve the rock at the body, not the anchor.
        const inside = Math.max(cliffX(this.p.y + 0.4, this.p.z), cliffX(this.p.y + 1.3, this.p.z)) + 0.224;
        this.p.x = Math.max(this.p.x, inside);
        if (inside > x + 0.59) {
          this.letGo();
          return;
        }
      }
      this.gripLine({ x, y, z });
      if (this.p.y < y - this.line.len - 1.85) {
        this.letGo();
        return;
      }
      if (this.p.y > y - 1.79 && climb && !this.lineOffset) {
        if (this.trailing) {
          this.trailing.attach(this, true);
          return;
        }
        this.line = undefined;
        this.hang({
          deck,
          nx: side,
          nz: side === 0 ? -1 : 0,
          hand: { x: x - side * 0.13, y: y - 0.04, z: z + (side === 0 ? 0.181 : 0) }
        });
      }
      return;
    }
    const h = this.hold!;
    if (h.deck.form === 'iron') {
      const now = shake(h.deck.n!, this.time),
        prev = shake(h.deck.n!, this.time - dt);
      const offset = h.hand.x - h.deck.x - prev.dx;
      const dx = now.dx - prev.dx,
        dz = now.dz - prev.dz,
        dy = now.dy - prev.dy + offset * (Math.tan(now.roll) - Math.tan(prev.roll));
      for (const p of [h.hand, this.p, this.leftHand, this.rightHand, this.pullStart])
        if (p) {
          p.x += dx;
          p.y += dy;
          p.z += dz;
        }
      this.height += dy;
    }
    if (this.state === 'hang') {
      const off = h.offset!;
      const t = clamp(this.stateTime / off.span),
        k = 1 - ease(t);
      this.p.x = h.hand.x + h.nx * 0.34 + off.x * k;
      this.p.z = h.hand.z + h.nz * 0.34 + off.z * k;
      this.p.y = h.hand.y - 1.98 + off.y * (1 - t) * (1 - t * t);
      if (t === 1 && this.stateTime > 0.16 && (i.forward > 0.1 || this.buffer > 0)) {
        this.pullStart = point(this.p);
        this.setState('pull');
        this.emit('pull');
        this.buffer = 0;
      }
      return;
    }
    const { hand, nx, nz } = h;
    this.progress = clamp(this.stateTime / 0.76);
    const t = this.progress,
      reach = ease((t - 0.31) / 0.69);
    this.p.y = mix(this.pullStart!.y, hand.y, ease(t * 1.17)) + 0.082 * Math.sin(t * PI);
    this.p.x = mix(this.pullStart!.x, hand.x - nx * 0.48, reach);
    this.p.z = mix(this.pullStart!.z, hand.z - nz * 0.48, reach);
    if (t > 0.63) this.leftHand = this.rightHand = undefined;
    if (t >= 1) {
      const c = contact(h.deck, this.p.x, this.p.z, this.time);
      this.clearHold();
      this.v = { x: 0, y: 0, z: 0 };
      if (c) {
        this.floor = c;
        this.height = this.p.y = c.y;
        this.setState('ground');
        this.secure(c);
        this.sinceLanding = 0;
        this.landing = 0.48;
        this.recovery = 0.4;
      } else this.setState('air');
    }
  }
}
