import { BALL_RADIUS, clamp, damp, direction, face, HAND_REACH, hooks, mix, zAt, type Point } from './course';
import type { Input, Run } from './game';

/** Damped, driven physical pendulum. A catch transfers tangential momentum, and
 * changes the effective centre of mass. Lateral offset drives the second axis. */
export class Pendulum {
  angle = 0;
  omega = 0;
  roll = 0;
  spin = 0;
  body = 0;
  bodyRate = 0;
  armLength = HAND_REACH;
  handBias = 0;
  private fromLine = false;

  get hook() {
    return hooks[this.id];
  }

  constructor(readonly id: number) {}

  at(): Point {
    const h = this.hook,
      d = h.length;
    return {
      x: h.x + Math.sin(this.roll) * d,
      y: h.y + d * (1 - Math.cos(this.angle) * Math.cos(this.roll)),
      z: zAt(h.row, h.s + d * Math.sin(this.angle))
    };
  }

  velocity() {
    const h = this.hook;
    return {
      x: h.length * Math.cos(this.roll) * this.spin,
      y: h.length * (Math.sin(this.angle) * this.omega + Math.sin(this.roll) * this.spin),
      z: -direction(h.row) * h.length * Math.cos(this.angle) * this.omega
    };
  }

  tick(r: Run, i: Input, dt: number) {
    const h = this.hook,
      loaded = r.swing === this;
    const dir = direction(h.row),
      sphere = h.type === 'sphere';
    const L = h.length + (loaded ? (sphere ? 0.48 : 0.89) : 0);
    const f = loaded ? i.forward * Math.cos(i.yaw - face(h.row)) + i.right * Math.sin(i.yaw - face(h.row)) : 0;
    const a = loaded ? i.right * Math.cos(i.yaw) - i.forward * Math.sin(i.yaw) : 0;
    const pump = f * (sphere ? 4.53 : 5.39);
    const damping = loaded ? 0.39 : 0.78;
    const lateral = r.wind * 0.3 + (loaded ? a * 1.64 : 0);
    this.omega +=
      ((-17.45 * Math.sin(this.angle)) / L + ((0.92 - Math.abs(this.angle) * 0.3) * pump) / L - this.omega * damping) *
      dt;
    this.spin += ((-17.45 * Math.sin(this.roll)) / L + lateral / L - this.spin * 1.9) * dt;
    this.angle += this.omega * dt;
    this.roll += this.spin * dt;
    if (Math.abs(this.angle) > 0.91) {
      this.angle = Math.sign(this.angle) * 0.91;
      this.omega *= -0.48;
    }
    if (!loaded) return;
    const from = this.at(),
      vel = this.velocity();
    this.bodyRate += (f * 2.55 + this.angle * 7.6 - 12.9 * Math.sin(this.body) - this.bodyRate * 2.35) * dt;
    this.body = clamp(this.body + this.bodyRate * dt, -0.79, 0.79);
    this.armLength = damp(this.armLength, HAND_REACH, 16, dt);
    this.handBias = damp(this.handBias, 0, 3, dt);
    const px = from.x + this.handBias;
    r.leftHand = { x: px - dir * 0.214, y: from.y, z: from.z };
    r.rightHand = { x: px + dir * 0.214, y: from.y, z: from.z };
    const settle = this.fromLine ? clamp(r.stateTime / 0.18) : 1;
    r.p.x = damp(r.p.x, px, mix(8.5, 26, settle), dt);
    r.p.y = from.y - this.armLength * Math.cos(this.body);
    r.p.z = from.z - dir * this.armLength * Math.sin(this.body);
    r.v.x = vel.x;
    r.v.z = vel.z - dir * this.bodyRate * this.armLength * Math.cos(this.body);
    r.v.y = vel.y + this.armLength * Math.sin(this.body) * this.bodyRate;
    r.height = h.y - HAND_REACH;
    r.grip = clamp(r.grip - dt * (0.101 + 0.047 * Math.abs(this.omega) + 0.024 * Math.abs(f)));
    r.stamina = clamp(r.stamina - dt * 0.012);
    r.lean = this.roll * 1.75;
    if (i.drop || r.grip <= 0) {
      r.letGo();
      r.fallReason = 'Lost your grip';
    } else if (r.buffer > 0 && r.stateTime > 0.095) {
      const reach = clamp(0.68 * this.angle + 0.32 * this.body, -0.5, 0.6);
      const impulse = r.stamina > 0.04 ? 1 : 0.94;
      // The rider can kick in either direction, but cannot cancel the swing's velocity.
      const speed = clamp((2.31 + reach * 0.77) * f * impulse - dir * vel.z * 0.79 + this.bodyRate * 0.16, -6.47, 6.58);
      r.v.z = -dir * speed;
      r.v.x = vel.x + a * 2.95;
      r.v.y = (4.52 + clamp(reach * 0.55, -0.56, 0.22)) * impulse + clamp(vel.y, -1.1, 0.91);
      r.clearHold();
      r.setState('air');
      r.fallReason = 'Missed the catch';
      r.stamina = clamp(r.stamina - 0.056);
      r.coyote = r.buffer = 0;
      r.gripLock = sphere ? 0.185 : 0.105;
      r.emit('release', clamp(Math.abs(speed) / 6));
    }
  }

  attach(r: Run, viaLine = false) {
    this.fromLine = viaLine;
    const h = this.hook,
      p = this.at(),
      dir = direction(h.row);
    const d = Math.max(1.25, Math.hypot(p.z - r.p.z, p.y - r.p.y));
    this.body = clamp(Math.atan2((p.z - r.p.z) * dir, p.y - r.p.y), -0.74, 0.58);
    this.armLength = clamp(d, 1.41, 2.12);
    this.handBias = clamp(r.p.x - p.x, h.type === 'sphere' ? -0.13 : -0.55, h.type === 'sphere' ? 0.13 : 0.55);
    const tangential = -r.v.z * dir * Math.cos(this.angle) + r.v.y * Math.sin(this.angle);
    const transfer = h.type === 'sphere' ? 0.584 : 0.732;
    // A hard two-handed catch dissipates the excess speed through the
    // elbows and shoulders. A sprinting cadet should swing under the bar
    // without launching waist-high over the next grip.
    const speed = Math.abs(tangential);
    const absorbed =
      h.type === 'bar' && speed > 5 ? Math.sign(tangential) * (5 + 0.9 * Math.tanh((speed - 5) / 0.9)) : tangential;
    this.omega = mix(this.omega, absorbed / (h.length + 0.45), transfer);
    this.spin = mix(this.spin, r.v.x / (h.length + 0.47), transfer * 0.68);
    this.bodyRate = clamp(tangential * 0.25, -1.23, 1.58);
    r.clearHold();
    r.swing = this;
    r.lastHook = this.id;
    r.setState('swing');
    r.floor = undefined;
    r.row = h.row;
    r.yaw = face(h.row);
    r.leftHand = { x: p.x - dir * 0.214 + this.handBias, y: p.y, z: p.z };
    r.rightHand = { x: p.x + dir * 0.214 + this.handBias, y: p.y, z: p.z };
    r.sinceGrab = r.coyote = r.buffer = 0;
    r.v = { x: 0, y: 0, z: 0 };
    r.emit('grab', viaLine ? 0.56 : 1);
    r.emit('chain', clamp(0.41 + Math.abs(this.omega) * 0.59));
  }

  /** Resolve a head or shoulder hitting the body of a sphere. The impulse
   * that stops the cadet also redirects the iron on its suspension. */
  deflect(r: Run) {
    const h = this.hook;
    if (h.row !== r.row || h.type !== 'sphere' || Math.abs(r.s - h.s) > h.length + 1.2) return;
    const at = this.at();
    const dx = r.p.x - at.x,
      dz = r.p.z - at.z;
    const cy = at.y + BALL_RADIUS + 0.187;
    const dy = clamp(cy, r.p.y + 0.34, r.p.y + 1.641) - cy;
    const sep = Math.hypot(dx, dy, dz),
      depth = BALL_RADIUS + 0.174 - sep;
    if (depth <= 0 || sep < 1e-5) return;
    const nx = dx / sep,
      ny = dy / sep,
      nz = dz / sep;
    r.p.x += nx * depth;
    r.p.y += ny * depth;
    r.p.z += nz * depth;
    const v = this.velocity(),
      speed = (r.v.x - v.x) * nx + (r.v.y - v.y) * ny + (r.v.z - v.z) * nz;
    if (speed >= 0) return;
    const impulse = -speed * 1.014;
    r.v.x += nx * impulse;
    r.v.y += ny * impulse;
    r.v.z += nz * impulse;
    const kick = (0.14 * impulse) / h.length;
    this.spin -= nx * kick;
    this.omega -= kick * (ny * Math.sin(this.angle) - nz * direction(h.row) * Math.cos(this.angle));
    r.fallReason = 'Missed the catch';
    if (speed < -2.4 && r.wall <= 0) {
      r.emit('chain', clamp(-speed / 6));
      r.wall = 0.28;
    }
  }

  tryCatch(r: Run) {
    const h = this.hook,
      p = this.at(),
      dir = direction(h.row);
    if (h.row !== r.row || (r.lastHook === this.id && r.sinceGrab < 1.07)) return false;
    const dx = r.p.x - p.x,
      forward = (r.p.z - p.z) * dir,
      up = p.y - r.p.y;
    const width = h.type === 'bar' ? 1.17 : 0.92;
    if (Math.abs(dx) > width || forward > 1.18 || forward < -0.82 || up < 0.84 || up > 2.31) return false;
    if (Math.hypot(up, forward, Math.max(0, Math.abs(dx) - width * 0.47)) > 2.46) return false;
    this.attach(r);
    return true;
  }
}
