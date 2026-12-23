import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Run } from '../src/sim/game';
import { anchor, ropes, saves, WHEEL } from '../src/sim/course';
import { cliffX } from '../src/sim/rock';
import { keyboard, type Key } from '../tools/route';

const step = (r: Run, keys: Key[]) => r.tick(keyboard(keys, r.facing));
test('holding forward and grab cannot walk a pillar chain or latch on through a closed wheel', () => {
  for (const cp of [0, 1, 2, 5])
    for (let wait = 0; wait < 583; wait += 23) {
      const r = new Run('practice', cp);
      for (let i = 0; i < wait; i++) step(r, []);
      for (let i = 0; i < 2400 && r.state !== 'dead'; i++) step(r, ['w', 'shift', 'e']);
      assert.equal(r.state, 'dead', cp + ' after ' + wait);
      assert.equal(r.checkpoint, cp === 0 ? 1 : cp);
    }
});
test('spokes keep a rider inside the wheel and a fall cannot be rescued from a higher ascent', () => {
  const r = new Run('practice', 2);
  for (let i = 0; i < 540 && r.state !== 'dead'; i++) {
    step(r, i < 219 ? ['w'] : ['a', 'e']);
    if (r.p.y > WHEEL.y - 3.56 && r.p.y < WHEEL.y + 2.51) assert.ok(Math.abs(r.p.x) < 1.47);
    assert.equal(r.row, 0);
  }
  assert.equal(r.recoveries, 0);
  assert.equal(r.state, 'dead');
});
test('sprinting sideways from each checkpoint keeps the torso clear of rock', () => {
  for (const cp of saves) {
    const r = new Run('practice', cp.id);
    for (let i = 0; i < 360 && r.state !== 'dead'; i++) {
      step(r, [r.row % 2 ? 'd' : 'a', 'shift']);
      assert.ok(r.p.x > cliffX(r.p.y + 0.92, r.p.z) - 0.04, cp.name + ' tick ' + i);
    }
  }
});
test('recovery line ends clear the rock at full extension', () => {
  for (const line of ropes)
    for (let t = 0; t <= (line.deck.form === 'iron' ? 19 : 0); t += 0.25) {
      const pt = anchor(line, t);
      for (let d = 0; d < line.len + 1.85; d += 0.082) {
        for (const q of [0.36, 0.92, 1.5]) {
          const px = pt.x + 0.27 * line.side;
          assert.ok(cliffX(pt.y - d + q, pt.z) - px < 0.03, line.deck.id + ' depth ' + d);
        }
      }
    }
});
test('a late catch on the launch rope cannot pull the rider through the cliff', () => {
  const r = new Run('practice', 3);
  for (let i = 0; i < 500 && r.state !== 'dead'; i++) {
    step(r, i < 66 ? ['shift', 'w'] : i < 96 ? ['shift', 'a'] : i < 222 ? [] : r.state === 'rope' ? ['w', 'e'] : ['e']);
    assert.ok(r.p.x > cliffX(r.p.y + 0.92, r.p.z) - 0.04, 'tick ' + i);
  }
});
test('an early jump short of a ledge settles into a hang, then pulls up in place', () => {
  const r = new Run('practice', 1);
  for (let t = 0; t < 420; t++) {
    const before = { ...r.p };
    const keys: Key[] = [];
    if (t === 0) keys.push('space');
    if (t < 98) keys.push('e');
    if (t < 94 || (t > 178 && t < 328)) keys.push('w');
    step(r, keys);
    assert.ok(Math.hypot(r.p.x - before.x, r.p.y - before.y, r.p.z - before.z) < 0.1, 'abrupt ledge motion at ' + t);
    if (t === 161) {
      assert.equal(r.state, 'hang');
      assert.ok(r.leftHand && r.rightHand);
      assert.ok(Math.abs(r.leftHand.y - r.p.y - 2) < 0.04);
    }
  }
  assert.equal(r.state, 'ground');
  assert.equal(r.floor?.deck.id, 'pillar0');
});
test('a low recovery follows the cliff through the full arc of a catch', () => {
  const r = new Run('practice', 3);
  for (let t = 0; t < 780; t++) {
    step(
      r,
      t < 72
        ? ['shift', 'w']
        : t < 84
          ? ['shift', 'a']
          : t < 192
            ? []
            : r.state === 'rope' || r.state === 'hang'
              ? ['w', 'e']
              : ['e']
    );
    if (r.state === 'rope') {
      assert.ok(r.leftHand && r.rightHand);
      for (const h of [0.36, 0.92, 1.5]) assert.ok(r.p.x > cliffX(r.p.y + h, r.p.z), 'tick ' + t);
    }
  }
  assert.equal(r.recoveries, 1);
  assert.equal(r.floor?.deck.id, 'launch');
});
test('a recovery line under a moving sphere or bar returns to its grip once', () => {
  for (const cp of [3, 4]) {
    const r = new Run('practice', cp);
    for (let t = 0; t < 800 && r.state !== 'swing'; t++) {
      const q = cp === 3 ? 173 : 144,
        before = { ...r.p },
        caught = r.state === 'rope';
      step(r, t < q ? ['shift', 'w'] : caught ? ['e', 'w'] : ['shift', 'w', 'e']);
      if (caught)
        assert.ok(Math.hypot(r.p.x - before.x, r.p.y - before.y, r.p.z - before.z) < 0.155, 'line movement ' + t);
    }
    assert.equal(r.recoveries, 1);
    assert.equal(r.penalties, 30);
    assert.equal(r.state, 'swing');
    assert.equal(r.swing?.hook.n, 1);
    assert.ok(r.leftHand && r.rightHand);
  }
});
test('leaving the ramp sideways resolves into a fall instead of switching repeatedly between sliding and flight', () => {
  for (const dir of ['a', 'd'] as const)
    for (const start of [299, 306, 359, 420, 469]) {
      const r = new Run('practice', 8);
      for (let t = 0; t < 1200 && r.state !== 'dead'; t++) {
        step(r, t < start ? ['w', 'shift'] : t < start + 72 ? ['w', 'shift', dir] : []);
      }
      assert.ok(r.events.filter(e => e.kind === 'slide').length < 3);
      assert.ok(r.state === 'dead' || (r.state === 'ground' && r.floor?.deck.form !== 'ramp'));
    }
});
test('clearing a checkpoint deck on a long jump credits the last passed obstacle', () => {
  for (const [cp, keys, target] of [
    [0, [165], 1],
    [4, [57, 159, 246, 333, 420], 5],
    [6, [249], 7]
  ] as [number, number[], number][]) {
    const r = new Run('practice', cp);
    for (let t = 0; t < 1200 && r.state !== 'dead' && r.checkpoint !== target; t++) {
      const input: Key[] = ['w', 'shift'];
      if (cp !== 4 || t <= 615) input.push('e');
      if (keys.includes(t)) input.push('space');
      step(r, input);
    }
    assert.equal(r.checkpoint, target);
    r.retry();
    assert.equal(r.floor?.deck.save, target);
  }
});

test('the outside corner cannot be grabbed through the spokes but its loose rope is in reach', () => {
  for (let start = 0; start < 589; start += 9) {
    const r = new Run('practice', 2);
    for (let t = 0; t < start; t++) step(r, []);
    for (let t = 0; t < 370 && r.state !== 'dead'; t++) {
      const keys: Key[] = ['w', 'shift', 'e'];
      if (t < 56) keys.push('a');
      if (t === 81) keys.push('space');
      step(r, keys);
      assert.notEqual(r.hold?.deck.id, 'wheelExit');
    }
    assert.equal(r.state, 'dead');
  }
  const outside = new Run('practice', 2);
  for (let t = 0; t < 480 && outside.state !== 'rope'; t++) {
    const keys: Key[] = ['w', 'shift'];
    if (t < 50) keys.push('d');
    if (t === 52) keys.push('space');
    if (t >= 72) keys.push('e');
    step(outside, keys);
  }
  assert.equal(outside.line?.deck.id, 'wheelExit');
  assert.equal(outside.penalties, 30);
  for (let i = 0; i < 950 && outside.floor?.deck.id !== 'wheelExit'; i++) step(outside, ['w', 'e']);
  assert.equal(outside.floor?.deck.id, 'wheelExit');
  assert.equal(outside.penalties, 30);
});
