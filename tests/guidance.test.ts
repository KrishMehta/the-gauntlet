import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Hud } from '../src/hud';
import { neutral, Run } from '../src/sim/game';
import { getDeck, TAU, WHEEL } from '../src/sim/course';

const hud = new Hud();
const hint = (r: Run) =>
  hud
    .prompt(r, 'keys')
    .replace(/<[^>]+>|&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
// A long final leap can land directly on the first stair.
const reached = (r: Run, goal: string) =>
  r.floor?.deck.id === goal || ((goal === 'anvil' || goal === 'ironLanding') && r.floor?.deck.form === 'stairs');
const next = (r: Run, forward = 1, jump = false, sprint = false, grab = false) =>
  r.tick({ ...neutral(), forward, yaw: r.facing, jump, sprint, grab });

// Model a person's response to the prompts, not an ideal input tape. The
// camera and HUD run more slowly than the contact solver on real devices.
test('read the wheel instructions at 30 fps and respond 217 ms later', () => {
  for (let phase = 0; phase < (120 * TAU) / WHEEL.rate; phase += 7) {
    const r = new Run('practice', 2);
    for (let n = 0; n < phase; n++) next(r, 0);
    let previous = '',
      forward = 0;
    const actions: { due: number; move: number; jump?: boolean }[] = [];
    for (let t = 0; t < 1660 && r.floor?.deck.id !== 'wheelExit' && r.state !== 'dead'; t++) {
      if (t % 4 === 0) {
        const cue = hint(r);
        if (cue !== previous) {
          previous = cue;
          if (/Walk up|Through|Step up/.test(cue)) actions.push({ due: t + 26, move: 1 });
          if (/^(Stop here|Wait)/.test(cue)) actions.push({ due: t + 26, move: 0 });
          if (cue.includes('Jump forward')) actions.push({ due: t + 26, move: 1, jump: true });
        }
      }
      const action = actions[0]?.due === t ? actions.shift() : null;
      if (action) forward = action.move;
      next(r, forward, action?.jump);
    }
    assert.equal(r.floor?.deck.id, 'wheelExit', 'phase ' + phase + ' ' + previous);
  }
});

test('normal and sprinting approaches both permit reacting to the release cues', () => {
  for (const cp of [3, 4])
    for (const sprint of [false, true])
      for (const delay of [18, 27, 32, 38, 44, 52, 64]) {
        const r = new Run('practice', cp),
          spheres = cp === 3;
        const launch = getDeck(spheres ? 'launch' : 'barStart'),
          goal = spheres ? 'anvil' : 'ironBase';
        let leapt = false,
          release = -1,
          grips = 0;
        for (let t = 0; t < 2300 && !reached(r, goal) && r.state !== 'dead'; t++) {
          let jump = false;
          if (!leapt && r.s >= launch.b - 0.58) jump = leapt = true;
          if (r.state === 'swing' && release < 0 && hint(r).includes('Release')) {
            release = t + delay;
            grips++;
          }
          if (t === release) {
            jump = true;
            release = -1;
          }
          next(r, 1, jump, sprint, true);
        }
        assert.ok(reached(r, goal), JSON.stringify({ cp, sprint, delay, grips }));
        assert.equal(grips, spheres ? 6 : 4);
        assert.equal(r.penalties, 0);
      }
});

test('both pillar chains allow a jump rhythm or stopping on each landing', () => {
  for (const cp of [1, 5])
    for (const spacing of [90, 93, 0])
      for (let phase = 0; phase < 720; phase += 30) {
        const r = new Run('practice', cp),
          base = cp === 1 ? 'quarry' : 'ironBase',
          goal = cp === 1 ? 'wheelEntry' : 'ironLanding';
        for (let t = 0; t < phase; t++) next(r, 0);
        let last = '',
          jumpAt = -1;
        for (let t = 0; t < 1400 && !reached(r, goal) && r.state !== 'dead'; t++) {
          const id = r.floor?.deck.id;
          if (id === base && r.s >= getDeck(base).b - 0.85 && jumpAt < 0) jumpAt = t;
          if (id && id !== last) {
            if (!spacing && id !== base) jumpAt = t + 26;
            last = id;
          }
          const jump = jumpAt === t;
          const rest = !spacing && id && id !== base && t < jumpAt;
          if (jump) jumpAt = spacing ? t + spacing : -1;
          next(r, rest ? 0 : 1, jump);
        }
        assert.ok(reached(r, goal), JSON.stringify({ phase, spacing, cp }));
      }
});

test('a sprint into the bars gives an airborne warning before the iron pillars', () => {
  for (const [device, delay] of [
    ['touch', 18],
    ['keys', 26],
    ['pad', 30]
  ] as const) {
    for (let phase = 0; phase < 720; phase += 30) {
      const r = new Run('practice', 4);
      for (let n = 0; n < phase; n++) next(r, 0);
      let leapt = false,
        release = -1,
        slow = -1,
        land = -1,
        jumpAt = -1,
        prev = '';
      for (let t = 0; t < 1600 && !reached(r, 'ironLanding') && r.state !== 'dead'; t++) {
        const sprint = slow < 0 || t < slow + 26;
        const prompt = hud.prompt(r, device, true, sprint);
        if (r.state === 'swing' && release < 0 && prompt.includes('Release')) release = t + delay;
        if (slow < 0 && prompt.includes('to slow')) {
          slow = t;
          assert.equal(r.state, 'air');
          assert.match(prompt, /Jump as you land/);
        }
        const id = r.floor?.deck.id;
        if (id === 'ironBase' && land < 0) {
          land = t;
          jumpAt = t + 4;
        }
        if (r.floor?.deck.form === 'iron' && id !== prev) {
          prev = id;
          jumpAt = t + 7;
        }
        let jump = false;
        if (!leapt && r.s >= 4.22 - 0.67) jump = leapt = true;
        if (t === release) {
          jump = true;
          release = -1;
        }
        next(r, 1, jump || t === jumpAt, sprint, land < 0);
      }
      assert.ok(slow > 0 && land - slow >= 60, 'give half a second to release sprint');
      assert.ok(reached(r, 'ironLanding'), JSON.stringify({ device, delay, phase }));
      assert.equal(r.penalties, 0);
    }
  }
});
test('a lit Hand control stays on at the chimney, and the off state gets a tap cue', () => {
  const r = new Run('practice', 7);
  assert.match(hud.prompt(r, 'touch', true), /Keep on to brace/);
  assert.match(hud.prompt(r, 'touch', false), /Tap to brace/);
});

test('misaligned chimney approaches give the correct side step before asking for a grip', () => {
  for (const [sidestep, dir] of [
    [36, 1],
    [52, -1]
  ] as const) {
    const r = new Run('practice', 7);
    const walk = (right = 0) => r.tick({ ...neutral(), yaw: r.facing, forward: 1, right, grab: true });
    for (let i = 0; i < 180; i++) walk(i < sidestep ? -1 : 0);
    assert.equal(r.floor?.deck.id, 'chimneyBase');
    for (const device of ['keys', 'touch', 'pad'] as const) {
      const cue = hud.prompt(r, device, true);
      assert.match(cue, dir > 0 ? /Move right to the gap/ : /Move left toward the rope/);
      assert.doesNotMatch(cue, /catch the rope|brace/i);
    }
    for (let t = 0; t < 210 && r.state === 'ground'; t++) walk(t < 16 ? dir : 0);
    assert.equal(r.state, dir > 0 ? 'brace' : 'rope');
    assert.equal(r.penalties, dir > 0 ? 0 : 30);
  }
});

test('a two-handed wheel jump tolerates the stick arriving a few frames after Jump', () => {
  for (const lag of [0, 1, 4, 8, 10])
    for (let phase = 0; phase < 590; phase += 29)
      for (const reaction of [16, 26, 36]) {
        const r = new Run('practice', 2);
        for (let n = 0; n < phase; n++) next(r, 0);
        let stop = -1,
          go = -1;
        for (let t = 0; t < 1400 && !reached(r, 'wheelExit') && r.state !== 'dead'; t++) {
          if (t % 4 === 0) {
            const cue = hint(r);
            if (stop < 0 && cue === 'Stop here') stop = t + 26;
            if (stop >= 0 && go < 0 && cue.includes('Jump forward')) {
              assert.match(cue, /W \+ Space .* E Hold to catch/);
              go = t + reaction;
            }
          }
          const forward = stop < 0 || t < stop || (go >= 0 && t >= go + lag);
          next(r, forward ? 1 : 0, go === t);
        }
        assert.equal(r.floor?.deck.id, 'wheelExit', JSON.stringify({ lag, phase, reaction }));
        assert.equal(r.events.filter(e => e.kind === 'jump').length, 1);
      }
});

test('direction grace allows one horizontal push from rest and cannot change jump height', () => {
  for (const lag of [0, 1, 4, 8, 10, 14, 90]) {
    const r = new Run('practice'),
      vertical = new Run('practice');
    for (let t = 0; t < 50; t++) {
      next(r, t === lag ? 1 : t === lag + 1 ? -1 : 0, t === 0);
      next(vertical, 0, t === 0);
      assert.equal(r.p.y, vertical.p.y);
      if (t === lag && lag <= 10) assert.ok(-r.v.z > 3.7);
      if (t === lag + 1 && lag <= 10) assert.ok(-r.v.z > 3.3);
    }
    if (lag > 10) assert.ok(Math.abs(r.p.z - vertical.p.z) < 0.01);
  }
});

test('a stop on moving iron uses deck-relative speed for the following takeoff', () => {
  for (const cp of [1, 5])
    for (let phase = 0; phase < 720; phase += 30)
      for (const lag of [1, 4, 8, 10]) {
        const r = new Run('practice', cp);
        for (let t = 0; t < phase; t++) next(r, 0);
        const first = cp === 1 ? 'pillar0' : 'iron0',
          second = cp === 1 ? 'pillar1' : 'iron1';
        const edge = getDeck(cp === 1 ? 'quarry' : 'ironBase').b;
        let launch = -1,
          leapt = false;
        for (let t = 0; t < 500 && r.floor?.deck.id !== second && r.state !== 'dead'; t++) {
          if (r.floor?.deck.id === first && launch < 0) launch = t + 26;
          let jump = t === launch;
          if (!leapt && r.s >= edge - 0.85) jump = leapt = true;
          next(r, launch < 0 || t >= launch + lag ? 1 : 0, jump);
        }
        assert.equal(r.floor?.deck.id, second, JSON.stringify({ lag, phase, cp }));
      }
});
