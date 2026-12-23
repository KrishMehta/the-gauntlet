/** Photograph short catches from two angles using only keyboard and mouse input. */
import assert from 'node:assert/strict';

import { setup } from '../../tools/browser.mjs';
import { click, controlled, replay } from '../../tools/run-course.mjs';
import { neutral, Run } from '../../src/sim/game.ts';

const name = process.env.NAME || 'contact';
const { page, go, shot, close, errors } = await setup({
  init: controlled,
  viewport: { width: 1360, height: 820 },
  channel: process.env.CHANNEL || 'chrome'
});
const step = n => page.evaluate(n => window.stepFrames(n, 2), n);
const keys = page.keyboard;
const snap = async id => shot(name + '-' + id);
const input = (forward, grab, jump) => ({ ...neutral(), forward, grab, jump });
const trace = new Run('practice', 1);
let takeoff, hang;
for (let t = 0; t < 200; t++) {
  const jump = takeoff == null && trace.s >= 9.08;
  if (jump) takeoff = t;
  trace.tick(input(1, takeoff != null, jump));
  if (trace.state === 'hang') {
    hang = t + 1;
    break;
  }
}
assert.ok(takeoff && hang);

const reset = async () => {
  await keys.press('KeyR');
  await step(200);
  assert.equal(await page.locator('#obstacle').textContent(), 'Granite Pillars');
};

try {
  await go();
  await page.evaluate(() => window.freeze());
  await click(page, 'begin');
  await replay(
    page,
    [
      { tick: 0, keys: ['w', 'shift'] },
      { tick: 195, keys: [] }
    ],
    235,
    [],
    () => {},
    3
  );
  for (const view of ['rear', 'side']) {
    await reset();
    await keys.down('KeyW');
    await step(takeoff);
    await keys.down('KeyE');
    await keys.press('Space');
    await step(hang - takeoff - 5);
    await keys.up('KeyW');
    if (view === 'side') {
      await page.mouse.move(1064, 400);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(390, 385);
      await page.mouse.up({ button: 'right' });
    }
    let prev = -5;
    for (const k of [-2, 0, 3, 6, 10, 14, 22, 40, 75]) {
      await step(k - prev);
      await snap(view + k);
      prev = k;
    }
    await keys.up('KeyE');
    assert.match(await page.locator('#hint').textContent(), /Pull up/);
  }
  await reset();
  await keys.down('KeyD');
  await keys.down('KeyE');
  let t = 0;
  for (; t < 200; t += 2) {
    await step(2);
    if ((await page.locator('#penalty').textContent()) === '+30s') break;
  }
  await keys.up('KeyD');
  assert.ok(t < 200);
  for (const k of [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40]) {
    await snap('rope' + k);
    await step(4);
  }
  assert.match(await page.locator('#hint').textContent(), /Climb the rope/);
  await keys.up('KeyE');
  assert.deepEqual(errors, []);
  console.log('Both views and lifeline passed at', takeoff, hang, t);
} finally {
  await close();
}
