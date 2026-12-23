import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Run, STEP } from '../src/sim/game';
import {
  anchor,
  CHIMNEY,
  contact,
  getDeck,
  LIP,
  LOG_FROM,
  LOG_R,
  LOG_TO,
  RAMP,
  rampPoint,
  ropes,
  saves,
  shake,
  SUMMIT,
  surfaces,
  wheelClearance,
  woodAt,
  woodRoll,
  zAt
} from '../src/sim/course';
import { keyboard, plan, type Key } from '../tools/route';

function press(r: Run, keys: Key[], n = 1) {
  for (let i = 0; i < n; i++) r.tick(keyboard(keys, r.facing));
  return r;
}

function close(n: number, expected: number, e = 1e-6) {
  assert.ok(Math.abs(n - expected) < e, `${n} differs from ${expected}`);
}

test('one uninterrupted attempt visits every obstacle and every switchback under player input', () => {
  const order: number[] = [],
    hooks: number[] = [],
    steps = new Set<string>();
  let previous = { x: 0, y: 0, z: 0 };
  const { r, done, visits } = plan({
    watch: (r, t) => {
      for (const { kind } of r.events) {
        if (kind === 'checkpoint') order.push(r.checkpoint);
        if (kind === 'grab' && r.swing) hooks.push(r.swing.id);
      }
      if (r.floor) steps.add(r.floor.deck.id);
      if (t)
        assert.ok(Math.hypot(r.p.x - previous.x, r.p.y - previous.y, r.p.z - previous.z) < 1.2, 'no instant transport');
      previous = { ...r.p };
      for (const value of [r.p.x, r.p.y, r.p.z, r.yaw, r.grip, r.stamina, r.wind]) assert.ok(Number.isFinite(value));
      assert.ok(r.grip >= 0 && r.grip <= 1 && r.stamina >= 0 && r.stamina <= 1);
    }
  });
  assert.ok(done);
  assert.deepEqual(order, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(hooks, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  for (const d of surfaces) assert.ok(steps.has(d.id), 'missed ' + d.id);
  const path = visits.map(v => v.place);
  assert.ok(['brace', 'hang', 'pull', 'won'].every(x => path.includes(x)));
  assert.equal(path.filter(x => x === 'pull').length, 2);
  assert.equal(r.falls + r.penalties, 0);
  assert.equal(r.splits.length, 5);
  assert.ok(r.splits.every((s, i, a) => s > (a[i - 1] ?? 0)));
  close(r.splits.at(-1)!, r.elapsed);
  assert.equal(r.state, 'won');
  close(r.p.y, SUMMIT.y);
  assert.ok(r.s > LIP + 3.25);
  const time = r.total;
  press(r, ['w', 'space'], 120);
  close(r.total, time);
});

test('alternate solutions are independent, rope costs 30 s and dagger is physical', () => {
  for (const rope of [true, false])
    for (const blade of [true, false]) {
      const { r, visits, done } = plan({ mode: 'trial', rope, blade });
      const states = new Set(visits.map(v => v.place));
      assert.ok(done);
      assert.equal(r.state, 'won');
      assert.equal(r.penalties, rope ? 30 : 0);
      assert.equal(r.recoveries, +rope);
      assert.equal(states.has('rope'), rope);
      assert.equal(states.has('brace'), !rope);
      assert.equal(states.has('dagger'), blade);
      close(r.total, r.elapsed + (rope ? 30 : 0));
      assert.equal(r.falls, 0);
    }
});
test('all practice starts are winnable at different mechanism phases', () => {
  for (const checkpoint of saves) {
    for (const intro of [0, 78, 166, 278, 391, 550, 922]) {
      const { done, r } = plan({ checkpoint: checkpoint.id, mode: 'practice', intro });
      assert.ok(done, `${checkpoint.name} at ${intro} stopped on ${r.state} near ${r.s}`);
      assert.equal(r.state, 'won');
      assert.equal(r.falls + r.penalties, 0);
    }
  }
});
test('timed modes start at the base. A practice checkpoint never advances the clock until movement', () => {
  for (const mode of ['trial', 'presentation', 'practice'] as const) {
    const r = new Run(mode, 4);
    assert.equal(r.checkpoint, mode === 'practice' ? 4 : 0);
    press(r, [], 392);
    close(r.total, 0);
    assert.ok(r.time > 3);
    press(r, ['w'], 16);
    close(r.total, 16 * STEP);
    const p = { ...r.p };
    r.retry();
    if (mode === 'presentation') assert.deepEqual(r.p, p);
    else close(r.s, mode === 'practice' ? saves[4].z * -1 : -1.5);
    assert.equal(r.penalties, mode === 'trial' ? 10 : 0);
  }
});

test('slip off the rolling beam and retry the last safe floor', () => {
  const log = getDeck('log');
  close(LOG_TO - LOG_FROM, 15 * 0.3048);
  assert.ok(contact(log, 0, -4, 0)!.vx > 0);
  assert.equal(contact(log, LOG_R, -4, 0), undefined);
  const r = press(new Run(), ['shift', 'w'], 107);
  assert.equal(r.floor?.deck.id, 'log');
  press(r, [], 280);
  assert.equal(r.state, 'dead');
  assert.equal(r.falls, 1);
  assert.equal(r.fallReason, 'Lost your footing');
  r.retry();
  assert.equal(r.floor?.deck.id, 'start');
  assert.equal(r.state, 'ground');
  assert.equal(r.grip, 1);
  assert.equal(r.penalties, 0);
});

test('recovery requires a reachable line and user grip. Climbing costs time exactly once', () => {
  for (const grab of [false, true]) {
    const r = press(new Run('presentation'), ['d', 'w'], 108);
    press(r, grab ? ['e', 'w'] : ['w'], 143);
    if (!grab) {
      assert.notEqual(r.state, 'rope');
      press(r, ['w'], 220);
      assert.equal(r.state, 'dead');
      assert.equal(r.penalties, 0);
      r.retry();
      assert.equal(r.state, 'dead');
      continue;
    }
    assert.equal(r.state, 'rope');
    assert.equal(r.line?.deck.id, 'quarry');
    assert.equal(r.recoveries, 1);
    assert.equal(r.penalties, 30);
    assert.ok(r.leftHand && r.rightHand);
    const y = r.p.y;
    press(r, ['w'], 40);
    assert.ok(r.p.y > y);
    press(r, ['w'], 158);
    assert.equal(r.floor?.deck.id, 'quarry');
    assert.equal(r.checkpoint, 1);
    assert.equal(r.penalties, 30);
    assert.deepEqual(r.events.filter(x => x.kind === 'rope').length, 1);
  }
});

test('buffered takeoff immediately after a landing and coyote takeoff off a lip', () => {
  const r = press(new Run(), ['space']);
  press(r, [], 85);
  assert.equal(r.state, 'air');
  press(r, ['space']);
  press(r, [], 9);
  assert.equal(r.state, 'air');
  assert.equal(r.events.filter(x => x.kind === 'jump').length, 2);
  const p = press(new Run('practice', 1), ['w'], 90);
  assert.ok(p.state === 'air' && p.coyote > 0);
  press(p, ['w', 'space']);
  assert.ok(p.v.y > 6 && p.coyote === 0);
  press(p, ['w'], 83);
  assert.equal(p.floor?.deck.id, 'pillar0');
  const late = press(new Run('practice', 1), ['w'], 106);
  assert.equal(late.coyote, 0);
  press(late, ['w', 'space']);
  assert.ok(late.v.y < 0);
});
test('wheel blocks a full body outside the opening and never has two opposed gaps', () => {
  let intake = false,
    out = false;
  for (let k = 0; k < 680; k++) {
    const a = wheelClearance(1, 2.8, k * STEP);
    const b = wheelClearance(-1, 4.6, k * STEP);
    assert.ok(a < 0 || b < 0);
    if (a > 0) intake = true;
    if (b > 0) out = true;
  }
  assert.ok(intake && out);
  const r = new Run('practice', 2);
  press(r, ['w'], 96);
  assert.ok(r.wall > 0);
  assert.ok(r.s < 31.5);
  press(r, ['w'], 120);
  assert.ok(r.s > 32);
});
test('each spinning post reverses the surface velocity and an unsprinted run falls between posts', () => {
  for (let n = 0; n < 7; n++) {
    const d = getDeck('post' + n);
    const v = contact(d, d.x, zAt(d.row, (d.a + d.b) / 2), 0.23)!;
    assert.equal(Math.sign(v.vz), n % 2 ? 1 : -1);
    assert.equal(Math.sign(woodRoll(n)), Math.sign(v.vz));
  }
  const r = press(new Run('practice', 6), ['w'], 420);
  assert.equal(r.state, 'dead');
  assert.equal(r.fallReason, 'Lost your footing');
});
test('iron platform friction, rope and hand height track the same physical roll', () => {
  const lines = ropes.filter(l => l.deck.form === 'iron');
  assert.ok(lines.length);
  for (const line of lines)
    for (const t of [0.43, 1.53, 4.52]) {
      const d = line.deck,
        n = d.n!,
        q = shake(n, t),
        spot = anchor(line, t);
      close(spot.z, line.z + q.dz);
      close(spot.y, line.y + q.dy + (spot.x - d.x - q.dx) * Math.tan(q.roll));
      const center = contact(d, d.x + q.dx, zAt(d.row, (d.a + d.b) * 0.5) + q.dz, t)!;
      close(center.vx, (shake(n, t + 0.0001).dx - shake(n, t - 0.0001).dx) / 0.0002);
      close(center.vz, (shake(n, t + 0.0001).dz - shake(n, t - 0.0001).dz) / 0.0002);
    }
});
test('pumping adds useful momentum. Waiting exhausts grip, and drop immediately releases', () => {
  const get = () => plan({ end: 'swing' }).r;
  const pump = get(),
    idle = get(),
    drop = get();
  press(pump, ['w'], 61);
  press(idle, [], 61);
  assert.ok(pump.swing!.omega > idle.swing!.omega);
  assert.ok(pump.grip < idle.grip);
  press(pump, ['w', 'space']);
  assert.equal(pump.state, 'air');
  assert.ok(pump.speed > 4);
  press(drop, ['ctrl']);
  assert.equal(drop.state, 'air');
  assert.equal(drop.swing, undefined);
  assert.ok(drop.gripLock > 0);
  press(idle, [], 1460);
  assert.equal(idle.state, 'dead');
  assert.equal(idle.fallReason, 'Lost your grip');
});
test('manual alternating pressure climbs the chimney, grip alone cannot climb', () => {
  const r = plan({ mode: 'practice', checkpoint: 7, end: 'brace' }).r;
  const y = r.p.y;
  press(r, ['e'], 52);
  close(r.p.y, y, 0.05);
  assert.ok(r.leftHand && r.rightHand);
  close(r.leftHand.x - r.rightHand.x, 2 * CHIMNEY.half);
  for (let i = 0; i < 8 && r.state === 'brace'; i++) {
    press(r, ['w', 'e', 'space']);
    press(r, ['w', 'e'], 54);
  }
  assert.ok(r.p.y > CHIMNEY.top - 2.3);
  assert.ok(['hang', 'pull', 'ground'].includes(r.state));
});
test('the quarter pipe follows its arc and needs speed. A walking approach slides', () => {
  for (let i = 0; i < 15; i++) {
    const p = rampPoint(0.1 * i);
    close(woodAt(p.y), p.s);
  }
  const r = press(new Run('practice', 8), ['w'], 702);
  assert.equal(r.state, 'slide');
  assert.ok(r.p.y > RAMP.y);
  press(r, [], 120);
  assert.ok(r.p.y <= RAMP.y + 0.01);
  assert.ok(r.s < RAMP.begin);
});
test('there are several valid human release timings and takeoff positions', () => {
  for (const interval of [0.43, 0.52, 0.63, 0.76, 0.94]) {
    const { done, r } = plan({
      mode: 'practice',
      checkpoint: 3,
      orbTime: interval,
      barTime: interval,
      end: 'ironBase'
    });
    assert.ok(done && r.penalties === 0);
  }
  for (const angle of [1.08, 1.18, 1.31, 1.39]) {
    const { done, r } = plan({ mode: 'practice', checkpoint: 8, angle });
    assert.ok(done && r.state === 'won' && r.penalties === 0);
  }
});
