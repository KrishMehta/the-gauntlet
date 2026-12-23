/** Play a raw keyboard tape in the actual built game. There are no game state mutations.
 * Control the frame schedule so long CI frames and screenshots cannot delay a button. */
import { strict as assert } from 'node:assert';

import { setup } from './browser.mjs';
import { plan } from './route.ts';

export const codes = {
  w: 'KeyW',
  a: 'KeyA',
  s: 'KeyS',
  d: 'KeyD',
  shift: 'ShiftLeft',
  space: 'Space',
  ctrl: 'ControlLeft',
  e: 'KeyE',
  q: 'KeyQ'
};
export const controlled = page =>
  page.addInitScript(() => {
    const orig = window.requestAnimationFrame.bind(window);
    let hold = false,
      stamp = 0,
      queue = [];
    window.requestAnimationFrame = fn => {
      if (hold) return queue.push(fn);
      return orig(t => {
        if (hold) queue.push(fn);
        else {
          stamp = t;
          fn(t);
        }
      });
    };
    window.freeze = () =>
      new Promise(resolve => {
        hold = true;
        orig(() => orig(() => resolve()));
      });
    window.stepFrames = (steps, by = 4) => {
      while (steps > 0) {
        const n = Math.min(steps, by);
        stamp += (1000 * n) / 120;
        const list = queue;
        queue = [];
        for (const fn of list) fn(stamp);
        steps -= n;
      }
    };
  });

export async function click(page, action) {
  const { x, y } = await page.evaluate(a => {
    const rect = document.querySelector('[data-act="' + a + '"]').getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, action);
  await page.mouse.click(x, y);
}

export async function replay(page, inputs, end, watch, point, by = 6) {
  let keys = [],
    time = 0;
  const change = async next => {
    for (const k of keys) if (!next.includes(k)) await page.keyboard.up(codes[k]);
    for (const k of next) if (!keys.includes(k)) await page.keyboard.down(codes[k]);
    keys = next;
  };
  const times = [...new Set([0, end, ...watch, ...inputs.map(i => i.tick)])]
    .filter(t => t <= end)
    .sort((a, b) => a - b);
  for (const t of times) {
    if (time !== t) await page.evaluate(([n, by]) => window.stepFrames(n, by), [t - time, by]);
    const event = inputs.find(e => e.tick === t);
    if (event) await change(event.keys);
    if (watch.includes(t)) await point(t);
    time = t;
  }
  await change([]);
}

export async function play() {
  const mode = process.env.MODE || 'presentation',
    end = process.env.END || 'launch';
  const { r, inputs, visits, done } = plan({
    mode,
    end,
    log: !!process.env.LOG,
    rope: !!process.env.ROPE,
    blade: !!process.env.BLADE
  });
  assert.ok(
    done,
    'Control plan did not reach: ' + end + ' phase ' + r.state + ' last ' + JSON.stringify(visits.slice(-5))
  );
  const final = visits.at(-1).tick + 8 + Number(process.env.EXTRA || 0);
  const checks = process.argv.slice(2).length
    ? process.argv.slice(2).map(Number)
    : [105, 251, 372, 615, 775, 824, 864, 945, 1026, 1090, 1235, 1372];
  const watch = [...new Set([...checks, final])];
  const { go, page, shot, errors, close } = await setup({
    channel: process.env.CHANNEL || 'chrome',
    url: process.env.URL,
    viewport: { width: Number(process.env.WIDTH || 1366), height: Number(process.env.HEIGHT || 768) },
    init: controlled
  });
  try {
    await go();
    if (process.env.QUALITY) {
      await page.locator('[data-act=settings]').click();
      await page.locator('[data-key=quality]').selectOption(process.env.QUALITY);
      await page.locator('[data-act=back]').click();
      await page.waitForTimeout(1400);
    }
    if (process.env.SNAP_HOME) await shot((process.env.NAME || 'control') + '-home');
    await page.evaluate(() => window.freeze());
    await click(page, mode === 'practice' ? 'begin' : mode);
    await replay(
      page,
      inputs,
      final,
      watch,
      async t => {
        const info = await page.evaluate(() => [
          document.body.dataset.screen,
          ...['flight', 'obstacle', 'timer', 'hint', 'notice'].map(k => document.getElementById(k).textContent)
        ]);
        console.log(t, ...info);
        if (process.env.SNAP !== '0') await shot((process.env.NAME || 'control') + '-' + t);
      },
      Number(process.env.BY || 6)
    );
    const where = await page.locator('body').getAttribute('data-screen');
    if (end === 'won') assert.equal(where, Number(process.env.EXTRA || 0) > 1260 ? 'results' : 'cinema');
    else {
      assert.equal(where, 'play');
      assert.equal(
        await page.locator('#obstacle').textContent(),
        [
          'Rotating Log',
          'Granite Pillars',
          'Turning Wheel',
          'Hanging Spheres',
          'Swinging Bars',
          'Iron Pillars',
          'Spinning Posts',
          'Chimney',
          'Final Ramp'
        ][r.checkpoint]
      );
    }
    assert.deepEqual(errors, []);
    console.log('Keyboard playback passed', mode, end, final, 'steps');
  } finally {
    await close();
  }
}

if (process.argv[1].endsWith('run-course.mjs'))
  play().catch(e => {
    console.error(e);
    process.exitCode = 1;
  });
