/**
 * node --import tsx tests/playability/dragons.mjs [Violet Xaden ...]
 * SITE or URL selects the build. OUT selects the stills folder. AT is a
 * comma-separated list of seconds since the summit, for example 3,6.7,9.8.
 * SKIP=1 tests an early skip after the last specified frame. Set SNAP=0
 * to omit images or JPEG=1 to save smaller files. Use matching local source
 * for the skin data when checking an integrated site or production.
 * Set MOBILE=1 WIDTH=844 HEIGHT=390 for a touch-enabled landscape viewport.
 * REPLAY=1 verifies replay and persistence. DETAILED=1 exercises the orbit.
 * PAD=1 also exercises inspection using a standard controller mapping.
 * SKY=1 first samples the title for all twelve at a desktop aspect ratio.
 * Full keyboard runs in one fresh browser, with no saved progress injected.
 */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { setup } from '../../tools/browser.mjs';
import { controlled, replay } from '../../tools/run-course.mjs';
import { plan } from '../../tools/route.ts';
import { Controller } from './devices.mjs';
import { visibleButtons } from './harness.mjs';
import { clock } from '../../src/progress.ts';
import { LIAM, presets } from '../../src/rider/pose.ts';
import { flightOrder } from '../../src/drake/bonds.ts';
import { sculpt } from '../../src/drake/anatomy.ts';

// This expectation is deliberately independent of the renderer and UI.
const partners = {
  Violet: 'Tairn & Andarna',
  Rhiannon: 'Feirge',
  Ridoc: 'Aotrom',
  Sawyer: 'Sliseag',
  Jack: 'Baide',
  Dain: 'Cath',
  Imogen: 'Glane',
  Bodhi: 'Cuir',
  Xaden: 'Sgaeyl',
  Garrick: 'Chradh',
  Liam: 'Deigh'
};
const names = presets.map(p => p.name.split(' ')[0]);
assert.deepEqual(names, Object.keys(partners));
const expected = Object.values(partners)
  .flatMap(label => label.split(' & '))
  .sort();
assert.deepEqual(flightOrder.map(d => d.name).sort(), expected);
const order = process.argv.slice(2).map(arg => {
  const i = names.findIndex(name => name.toLowerCase() === arg.toLowerCase());
  assert.ok(i >= 0, 'Unknown rider ' + arg);
  return i;
});
if (!order.length) order.push(...names.keys());
if (order[0] === LIAM) order.unshift(0);

const env = process.env,
  channel = env.CHANNEL || 'chrome';
const out = resolve(env.OUT || '.work/dragon-qa/' + channel);
const viewport = { width: Number(env.WIDTH || 1920), height: Number(env.HEIGHT || 1080) };
const modes = ['presentation', 'trial', 'practice'];
if (env.MODE) assert.ok(modes.includes(env.MODE), 'Expected presentation, trial or practice');
const quality = env.QUALITY ?? '3';
const times = (env.AT || (env.SKIP === '1' ? '1.4' : '3,6.6,8,10.1'))
  .split(',')
  .map(value => Math.round(Number(value) * 120));
assert.ok(
  times.every((tick, i) => tick > 0 && tick < 1260 && (!i || tick > times[i - 1])),
  'AT must increase from 0 to 10.5 seconds'
);
const photos = env.SNAP !== '0',
  jpeg = env.JPEG === '1';

// Recognize each model by the length and a few RGB samples of its actual
// skin buffer. This works on a minified release without access to the game
// objects. Test both detail levels because a background dragon can be in a
// different part of its orbit, or out of view altogether.
const fingerprints = flightOrder.flatMap(spec =>
  [true, false].map(full => {
    const group = sculpt(full, {}, spec).group;
    const { array, count } = group.getObjectByName('hide').geometry.attributes.color;
    const samples = Array.from({ length: 16 }, (_, k) => {
      const at = 3 * Math.floor((count * (k + 0.5)) / 16);
      return [at, array[at], array[at + 1], array[at + 2]];
    });
    return { name: spec.name, full, size: array.length, samples };
  })
);

async function observe(page) {
  await controlled(page);
  await page.addInitScript(models => {
    // Count only indexed draw calls, leaving out uploads of unused assets.
    // Forward all WebGL calls unchanged and retain no geometry.
    const buffers = new WeakMap(),
      arrays = new WeakMap();
    const gl = WebGL2RenderingContext.prototype,
      drawn = new Set(),
      menu = new Set(),
      play = new Set();
    let buffer, vao, centres, sky;
    const watch = (method, inspect) => {
      const original = gl[method];
      gl[method] = function (...args) {
        inspect.call(this, ...args);
        return original.apply(this, args);
      };
    };
    watch('bindBuffer', function (target, id) {
      if (target === this.ARRAY_BUFFER) buffer = id;
    });
    watch('bufferData', function (target, data) {
      if (target !== this.ARRAY_BUFFER || !(data instanceof Float32Array)) return;
      const model = models.find(
        m =>
          m.size === data.length &&
          m.samples.every(
            ([i, r, g, b]) => Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) < 0.0001
          )
      );
      if (model) buffers.set(buffer, model);
    });
    watch('bindVertexArray', id => (vao = id));
    watch('vertexAttribPointer', () => {
      if (vao && buffers.has(buffer)) arrays.set(vao, buffers.get(buffer));
    });
    // Project the chest and two rough axes of the model. These estimates
    // help select a still even when several dragons share the frame.
    function projected(context) {
      const program = context.getParameter(context.CURRENT_PROGRAM);
      const read = key => context.getUniform(program, context.getUniformLocation(program, key));
      const view = read('modelViewMatrix'),
        projection = read('projectionMatrix');
      const mul = (m, v) => [0, 1, 2, 3].map(j => m[j] * v[0] + m[j + 4] * v[1] + m[j + 8] * v[2] + m[j + 12] * v[3]);
      return (x, y, z) => {
        const [u, v, , depth] = mul(projection, mul(view, [x, y, z, 1]));
        return [0.5 + (0.5 * u) / depth, 0.5 - (0.5 * v) / depth, depth];
      };
    }
    watch('drawElements', function () {
      const model = arrays.get(vao);
      if (!model) return;
      if (model.full) {
        drawn.add(model.name);
        if (!centres || centres[model.name]) return;
        centres[model.name] = projected(this)(0, 3.38, 0).slice(0, 2);
      } else {
        drawn.add('patrol ' + model.name);
        const screen = document.body.dataset.screen;
        if (sky) {
          const project = projected(this);
          const [x, y, depth] = project(0, 3.5, 0);
          const len = (a, b) => Math.hypot(innerWidth * (a[0] - b[0]), innerHeight * (a[1] - b[1]));
          const span = len(project(-17, 4, 1), project(17, 4, 1));
          const length = len(project(0, 3.5, -13), project(0, 5.8, 8));
          sky.push({ name: model.name, x, y, depth, span, length });
        }
        if (screen === 'home') menu.add(model.name);
        if (screen === 'play') play.add(model.name);
      }
    });
    window.patrol = () => ({
      menu: [...menu].sort(),
      play: [...play].sort(),
      all: [...new Set([...menu, ...play])].sort()
    });
    window.skyProbe = ticks => {
      window.stepFrames(ticks - 1, 12);
      const seen = (sky = []);
      window.stepFrames(1);
      sky = undefined;
      return seen;
    };
    window.rendered = ticks => {
      window.stepFrames(ticks - 1, 6);
      drawn.clear();
      centres = {};
      window.stepFrames(1);
      window.centres = centres;
      centres = undefined;
      return [...drawn].sort();
    };
  }, fingerprints);
}

await mkdir(out, { recursive: true });
const { page, go, close, errors } = await setup({
  init: observe,
  url: env.URL,
  channel,
  viewport,
  mobile: env.MOBILE === '1'
});
const button = action => page.locator('[data-act="' + action + '"]');
const tap = action => (env.MOBILE === '1' ? button(action).tap() : button(action).click());
const screen = () => page.locator('body').getAttribute('data-screen');

const enter = async (action, next) => {
  await tap(action);
  await page.locator('body[data-screen="' + next + '"]').waitFor({ timeout: 30000 });
};

const advance = ticks => page.evaluate(n => window.stepFrames(n, 6), ticks);
const rendered = ticks => page.evaluate(n => window.rendered(n), ticks);
const ready = () => button('choose').locator('span', { hasText: 'Select rider' }).waitFor({ timeout: 60000 });
const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('gauntlet.v1')));
const bond = page.locator('#screen .bond');
const report = [];

async function checkSky() {
  const best = {};
  await page.mouse.move(1, 1);
  for (let tick = 24; tick <= 102 * 120; tick += 24) {
    const drawn = await page.evaluate(() => window.skyProbe(24));
    for (const model of drawn) {
      const { name, x, y, depth, span, length } = model;
      // Prefer dragons fully clear of the menu and frame edges.
      const region = Math.max(0, Math.min(1, (x - 0.32) / 0.18, (0.99 - x) / 0.11, y / 0.12, (0.89 - y) / 0.16));
      const score = depth > 0 ? region * (0.66 * span + 0.47 * length) : 0;
      if (score > 3 && score > 1.2 * (best[name]?.score || 0)) {
        best[name] = { now: tick / 120, ...model, score };
        if (photos) await page.screenshot({ path: join(out, name + '.jpg'), quality: 96 });
      }
    }
  }
  const patrol = await page.evaluate(() => window.patrol());
  await writeFile(join(out, 'sky.json'), JSON.stringify({ patrol, best }, null, 2) + '\n');
  assert.deepEqual(patrol.menu, expected);
  assert.deepEqual(Object.keys(best).sort(), expected, 'A dragon did not enter the title view');
  console.log('PASS title patrol', patrol.menu.join(', '));
}

async function run(i, n) {
  const name = names[i],
    dragon = partners[name],
    mode = env.MODE || modes[n % modes.length];
  const pair = dragon.split(' & ').sort();
  const files = [];
  const still = async tag => {
    if (!photos) return;
    const suffix = jpeg ? 'jpg' : 'png';
    const file = name.toLowerCase() + '-' + tag + '.' + suffix;
    await page.screenshot({ path: join(out, file), quality: jpeg ? 96 : undefined });
    files.push(file);
  };
  await enter('riders', 'riders');
  await tap('rider-' + i);
  await ready();
  assert.equal(await page.locator('#rider-name').textContent(), presets[i].name);
  await enter('choose', 'home');
  assert.equal(await page.locator('.cadet b').textContent(), presets[i].name);
  const before = await save();
  assert.equal(before.settings.preset, i);
  await advance(12);
  await enter(mode === 'practice' ? 'begin' : mode, 'play');
  const { r, inputs, visits, done } = plan({ mode });
  assert.ok(done && r.state === 'won');
  // Advance through the input that earns the finish. The next rendered
  // frame is the first one of the cinematic.
  await replay(page, inputs, visits.at(-1).tick + 1, [], () => {}, 12);
  assert.equal(await screen(), 'cinema', name + ' did not finish');
  if (photos) await page.waitForTimeout(850); // CSS letterbox transition
  let last = 0;
  const frames = {};
  for (const tick of times) {
    const models = await rendered(tick - last);
    frames[tick / 120] = models;
    last = tick;
    assert.equal(await screen(), 'cinema');
    await still(String(Math.round((tick * 1000) / 120)).padStart(5, '0'));
    if (tick >= 240) assert.ok(models.length, name + ' has an empty summit at ' + tick / 120 + ' s');
    assert.ok(
      models.every(id => pair.includes(id)),
      name + ' saw another dragon at ' + tick / 120 + ' s: ' + models
    );
  }
  if (env.SKIP === '1') {
    await enter('skip', 'results');
    frames.results = await rendered(24);
  } else frames.results = await rendered(1320 - last);
  assert.equal(await screen(), 'results');
  if (photos) await page.waitForTimeout(850);
  await still('results');
  if (env.LAYOUTS && n === 0) {
    for (const size of env.LAYOUTS.split(',')) {
      const [width, height] = size.split('x').map(Number);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(107);
      await advance(7);
      const info = await page.locator('.score').evaluate(el => {
        const rect = el.getBoundingClientRect();
        const buttons = [...el.querySelectorAll('button')].map(btn => {
          const r = btn.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          const text = btn.querySelector('span')?.getBoundingClientRect() ?? r;
          return btn.contains(hit) &&
            r.bottom <= rect.bottom + 0.5 &&
            r.top >= rect.top - 0.5 &&
            r.left >= rect.left - 0.5 &&
            r.right <= rect.right + 0.5 &&
            text.width <= r.width + 1
            ? null
            : btn.dataset.act;
        });
        return { overflow: el.scrollHeight - el.clientHeight, blocked: buttons.filter(Boolean) };
      });
      await still('score-' + size);
      console.log('Layout', size, JSON.stringify(info));
      if (env.STRICT === '1') assert.deepEqual(info, { overflow: 0, blocked: [] }, size);
    }
    await page.setViewportSize(viewport);
    await advance(5);
  }
  assert.deepEqual(frames.results, pair, name + ' results render');
  assert.ok(await bond.isVisible(), name + ' has no dragon label');
  assert.equal((await bond.textContent()).trim(), dragon, name);
  const visible = await bond.evaluate(el => {
    const b = el.getBoundingClientRect(),
      p = el.closest('.score').getBoundingClientRect();
    return (
      b.left >= Math.max(0, p.left) - 1 &&
      b.right <= Math.min(innerWidth, p.right) + 1 &&
      b.top >= Math.max(0, p.top) - 1 &&
      b.bottom <= Math.min(innerHeight, p.bottom) + 1
    );
  });
  assert.ok(visible, name + ' has a clipped dragon label');
  assert.equal(await page.locator('.final-clock').textContent(), clock(r.total));
  const current = (await save()).stats[mode];
  assert.equal(current.finishes, before.stats[mode].finishes + 1);
  assert.equal(current.falls, 0);
  assert.deepEqual(current.best.splits, r.splits);
  assert.equal(await button('reward').count(), n === 0 ? 1 : 0);
  if (n === 0) {
    // Previewing the reward and backing out must restore this rider's
    // tableau. In particular it must not replace both of Violet's dragons.
    const original = await page.evaluate(() => window.centres);
    await enter('reward', 'riders');
    await ready();
    assert.equal(await page.locator('#rider-name').textContent(), presets[LIAM].name);
    assert.equal(await page.locator('#honor').isVisible(), false);
    await advance(12);
    await enter('back', 'results');
    frames.return = await rendered(24);
    await still('return');
    assert.deepEqual(frames.return, pair, name + ' render after viewing the reward');
    const restored = await page.evaluate(() => window.centres);
    for (const id of pair) {
      const [x, y] = original[id],
        [u, v] = restored[id];
      assert.ok(Math.hypot(u - x, v - y) < 0.04, id + ' shifted after reward ' + [x, y] + ' to ' + [u, v]);
    }
    assert.equal((await bond.textContent()).trim(), dragon);
    assert.equal((await save()).settings.preset, i);
  }
  const stored = await save();
  await enter('inspect', 'bond');
  const title = page.locator('.dragon-name h2');
  const first = dragon.split(' & ')[0];
  const checkView = async (id, tag, delay = 60) => {
    const seen = await rendered(delay);
    assert.ok(seen.includes(id), id + ' missing from ' + tag);
    assert.ok(
      seen.every(v => pair.includes(v)),
      tag + ' contains another rider’s dragon'
    );
    assert.equal(await title.textContent(), id);
    await still(tag);
  };
  const look = async (id, tag) => {
    const { width: w, height: h } = viewport;
    const dx = Math.min(w * 0.4, h * 0.344);
    await page.mouse.move(w / 2, h / 2);
    await page.mouse.down();
    await page.mouse.move(w / 2 - dx, h * 0.61, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press('d');
    await page.mouse.wheel(0, -140);
    await page.mouse.wheel(0, -140);
    await checkView(id, tag + '-turn');
    await page.mouse.move(w / 2 - dx, h * 0.61);
    await page.mouse.down();
    await page.mouse.move(w / 2 + dx, h * 0.32, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press('a');
    await checkView(id, tag + '-near');
  };
  await checkView(first, 'close', 24);
  assert.equal(await button('partner').count(), pair.length - 1);
  if (env.MOBILE === '1' && channel === 'chrome') {
    // Drive two real PointerEvents through the browser's input layer.
    const session = await page.context().newCDPSession(page);
    const { width: w, height: h } = viewport;
    const pinch = async (type, d = 0) => {
      const touchPoints = d ? [-1, 1].map((sign, id) => ({ id: id + 1, x: w / 2 + sign * d * w, y: h / 2 })) : [];
      await session.send('Input.dispatchTouchEvent', { type, touchPoints });
      await advance(4);
    };
    await pinch('touchStart', 0.37);
    for (const distance of [0.32, 0.26, 0.2, 0.12, 0.06]) await pinch('touchMove', distance);
    await pinch('touchEnd');
    await checkView(first, 'pinch');
    assert.equal(await button('distance').locator('b').textContent(), 'Close-up');
    await pinch('touchStart', 0.07);
    for (const distance of [0.11, 0.18, 0.23, 0.29, 0.37]) await pinch('touchMove', distance);
    await pinch('touchEnd');
    await session.detach();
    await checkView(first, 'zoom');
    assert.equal(await button('distance').locator('b').textContent(), 'Full view');
  }
  if (env.DETAILED === '1') await look(first, 'close');
  await tap('distance');
  await checkView(first, 'wide', 84);
  assert.equal(await button('distance').locator('b').textContent(), 'Close-up');
  if (pair.length > 1) {
    await tap('partner');
    await checkView('Andarna', 'andarna');
    if (env.DETAILED === '1') await look('Andarna', 'andarna');
    await page.keyboard.press('z');
    await checkView('Andarna', 'andarna-wide', 84);
    await page.keyboard.press('v');
    await checkView('Tairn', 'tairn');
  }
  await enter('back', 'results');
  assert.deepEqual(await rendered(24), pair);
  if (env.PAD === '1') {
    const pad = new Controller({ page, buttons: () => page.evaluate(visibleButtons), frames: () => advance(3) });
    await pad.pick('inspect');
    assert.equal(await screen(), 'bond');
    await checkView(first, 'pad');
    const [x, y] = await page.evaluate(name => window.centres[name], first);
    pad.axes = [0, 0, 0.87, 0.24];
    await pad.send();
    await checkView(first, 'pad-turn', 64);
    pad.axes = [0, 0, 0, 0];
    await pad.send();
    const [u, v] = await page.evaluate(name => window.centres[name], first);
    assert.ok(Math.hypot(u - x, v - y) > 0.025, 'The right stick did not move the view');
    if (pair.length > 1) await pad.pick('partner');
    await pad.pick('distance');
    await checkView(pair.length > 1 ? 'Andarna' : first, 'pad-wide', 84);
    assert.equal(await button('distance').locator('b').textContent(), 'Close-up');
    await pad.back();
    assert.equal(await screen(), 'results');
    await pad.send([], false);
    assert.deepEqual(await rendered(12), pair);
  }
  if (env.REPLAY === '1') {
    await page.keyboard.press('v');
    assert.equal(await screen(), 'bond');
    await enter('arrival', 'cinema');
    frames.replay = await rendered(445);
    assert.deepEqual(frames.replay, pair);
    await still('replay');
    frames.later = await rendered(855);
    assert.equal(await screen(), 'results');
    assert.deepEqual(frames.later, pair);
    assert.equal(await page.locator('.final-clock').textContent(), clock(r.total));
    await still('later');
  }
  assert.deepEqual(await save(), stored, 'Viewing the dragon changed progress');
  assert.deepEqual(errors, []);
  report.push({ name, dragon, mode, time: r.total, frames, files });
  const patrol = await page.evaluate(() => window.patrol());
  await writeFile(
    join(out, 'runs.json'),
    JSON.stringify({ channel, viewport, quality, patrol, report }, null, 2) + '\n'
  );
  console.log('PASS', name, dragon, mode, clock(r.total), files.length, 'stills,', patrol.all.length, 'seen in flight');
  await enter('home', 'home');
}

try {
  await go();
  await enter('settings', 'settings');
  await page.locator('[data-key=quality]').selectOption(quality);
  if (env.REDUCED === '1') await page.locator('[data-key=reducedMotion]').check();
  await enter('back', 'home');
  await enter('riders', 'riders');
  await button('rider-' + LIAM).click();
  assert.ok(await button('choose').isDisabled());
  assert.equal(await page.locator('#honor').textContent(), "It's been my honor");
  await enter('back', 'home');
  await page.evaluate(() => window.freeze());
  if (env.SKY === '1') await checkSky();
  for (const [n, i] of order.entries()) await run(i, n);
  const patrol = await page.evaluate(() => window.patrol());
  if (new Set(order).size === names.length) {
    assert.ok(patrol.menu.length && patrol.play.length, 'Expected patrols on the title and the course');
    assert.deepEqual(patrol.all, expected);
  }
  console.log('Seen in flight:', patrol.all.join(', '));
  assert.deepEqual(errors, []);
} finally {
  await close();
}
