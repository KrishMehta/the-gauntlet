/** Player inputs run through the built browser page. The offline route model
 * produces a schedule, never a position or a save to inject into the game. */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { host } from '../../tools/browser.mjs';
import { controlled } from '../../tools/run-course.mjs';
import { plan } from '../../tools/route.ts';
import { Session } from './harness.mjs';
import { Controller, Touch } from './devices.mjs';

const stride = Number(process.env.QA_STRIDE || 4);
assert.ok(Number.isInteger(stride) && stride >= 1 && stride <= 12);
const advance = (page, ticks) => page.evaluate(([n, by]) => window.stepFrames(n, by), [ticks, stride]);
const axes = keys => [+keys.includes('d') - +keys.includes('a'), +keys.includes('s') - +keys.includes('w')];

class PadRun extends Controller {
  // A menu selection on the controller takes two ticks for press and release.
  // The first live poll after picking a mode has no movement command yet.
  intro = 2;

  async press(button) {
    await this.sample([button]);
    await advance(this.page, 1);
    await this.sample();
    await advance(this.page, 1);
  }

  async change(keys) {
    const [x, y] = axes(keys);
    const radius = Math.max(1, Math.hypot(x, y));
    this.axes = [x / radius, y / radius, 0, 0];
    const map = { space: 0, ctrl: 1, e: 2, q: 3, shift: 7 };
    await this.sample(keys.filter(key => key in map).map(key => map[key]));
  }

  async release() {
    await this.change([]);
  }
}

class TouchRun extends Touch {
  intro = 0;
  origin = { x: 130, y: 270 };
  direction = [0, 0];
  toggles = new Set();
  pressed = new Set();
  taps = 0;

  async tap(locator) {
    const r = await locator.boundingBox({ timeout: 2000 });
    assert.ok(r, 'Expected a visible touch target');
    await this.finger('touchStart', 2, r.x + r.width / 2, r.y + r.height / 2);
    await this.finger('touchEnd', 2);
    this.taps++;
  }

  async pick(action) {
    const target = this.s.action(action);
    // Five extra split rows put the lower buttons below the visible fold on
    // landscape phones. Reveal them with a finger swipe inside the score.
    const clipped = await target.evaluate(el => {
      const box = el.closest('.score')?.getBoundingClientRect();
      return !!box && el.getBoundingClientRect().bottom > box.bottom;
    });
    if (clipped) {
      const box = await this.page.locator('.score').boundingBox();
      const x = box.x + box.width * 0.5,
        y = box.y + box.height * 0.72;
      await this.finger('touchStart', 2, x, y);
      for (let i = 1; i <= 6; i++) await this.finger('touchMove', 2, x, y - i * 22);
      await this.finger('touchEnd', 2);
      await this.page.waitForFunction(
        action => {
          const el = document.querySelector('[data-act="' + action + '"]');
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        },
        action,
        { polling: 16, timeout: 2000 }
      );
      await this.page.waitForTimeout(150);
    }
    return this.tap(target);
  }

  back() {
    return this.pick('back');
  }

  async steer(x, y) {
    if (x === this.direction[0] && y === this.direction[1]) return;
    this.direction = [x, y];
    if (!x && !y) {
      await this.finger('touchEnd', 1);
      return;
    }
    if (!this.points.has(1)) await this.finger('touchStart', 1, this.origin.x, this.origin.y);
    await this.finger('touchMove', 1, this.origin.x + x * 60, this.origin.y + y * 60);
    // Browser touchmove delivery can be asynchronous. The rendered joystick
    // gives confirmation without inspecting player coordinates or velocity.
    await this.page.waitForFunction(
      ([x, y]) => {
        const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#nub')).transform);
        return Math.sign(m.m41) === x && Math.sign(m.m42) === y;
      },
      [x, y],
      { polling: 8, timeout: 1800 }
    );
  }

  async change(keys) {
    await this.steer(...axes(keys));
    for (const [key, code] of [
      ['shift', 'ShiftLeft'],
      ['e', 'KeyE']
    ]) {
      const active = keys.includes(key);
      if (this.toggles.has(key) === active) continue;
      const button = this.s.touch(code);
      await this.tap(button);
      assert.equal(await button.evaluate(el => el.classList.contains('on')), active, code);
      if (active) this.toggles.add(key);
      else this.toggles.delete(key);
    }
    for (const [key, code] of [
      ['space', 'Space'],
      ['q', 'KeyQ']
    ]) {
      if (keys.includes(key) && !this.pressed.has(key)) await this.tap(this.s.touch(code));
    }
    this.pressed = new Set(keys);
  }

  async release() {
    if (this.points.has(1)) await this.finger('touchEnd', 1);
    assert.equal(this.points.size, 0);
  }
}

const stations = {
  start: 'Rotating Log',
  quarry: 'Granite Pillars',
  wheelEntry: 'Turning Wheel',
  launch: 'Hanging Spheres',
  barStart: 'Swinging Bars',
  ironBase: 'Iron Pillars',
  spinBase: 'Spinning Posts',
  chimneyBase: 'Chimney',
  summitStart: 'Final Ramp'
};

function samples(visits) {
  const points = new Map();
  let swing = 0;
  for (const [i, v] of visits.entries()) {
    const place = v.place;
    const special = /^(log|pillar\d|wheelDeck|swing|iron\d|post\d|brace|rope|dagger|ramp|peak)$/.test(place);
    if (!special && !stations[place]) continue;
    const next = visits[i + 1].tick;
    const tick = v.tick + Math.max(1, Math.min(24, Math.floor((next - v.tick) / 2)));
    const marker = place === 'swing' ? 'swing' + ++swing : place;
    points.set(tick, { place, marker });
  }
  return points;
}

const hud = page =>
  page.evaluate(() => {
    const read = id => document.getElementById(id).textContent.trim();
    const on = selector => !!document.querySelector(selector);
    return {
      screen: document.body.dataset.screen,
      device: document.body.dataset.input,
      ascent: read('flight'),
      obstacle: read('obstacle'),
      time: read('timer'),
      cost: read('penalty'),
      hint: read('hint'),
      notice: on('#notice.visible') ? read('notice') : '',
      holding: on('#hands.shown'),
      balance: on('#balance.visible')
    };
  });

const picture = /^(log|pillar1|wheelDeck|swing3|swing8|iron1|post3|brace|rope|dagger|ramp|peak)$/;

async function replay(s, dev, route, log) {
  const points = samples(route.visits);
  const events = new Map(route.inputs.map(item => [item.tick, item.keys]));
  const end = route.visits.at(-1).tick + 8;
  const times = [...new Set([...events.keys(), ...points.keys(), end])].sort((a, b) => a - b);
  let now = dev.intro;
  for (const tick of times) {
    assert.ok(tick >= now);
    if (tick > now) await advance(s.page, tick - now);
    now = tick;
    if (events.has(tick)) {
      const event = events.get(tick);
      assert.ok(event.every(key => ['w', 'a', 's', 'd', 'e', 'shift', 'q', 'space'].includes(key)));
      await dev.change(event);
    }
    if (!points.has(tick)) continue;
    const { place, marker } = points.get(tick);
    const h = await hud(s.page);
    log.push({ tick, marker, ...h });
    const where = marker + ' at ' + tick + ' (' + h.time + ')';
    assert.equal(h.screen, 'play', where);
    assert.equal(h.device, dev.type, where);
    if (stations[place]) {
      console.log(s.name, where, h.ascent, h.obstacle);
      assert.equal(h.obstacle, stations[place], where);
    }
    if (/^(swing|brace|rope|dagger)$/.test(place)) assert.ok(h.holding, where + ' missing grip');
    if (/^(log|post\d|iron\d)$/.test(place)) assert.ok(h.balance, where + ' missing balance');
    if (place === 'brace') assert.match(h.hint, /Alternate|Hold forward and tap/);
    if (place === 'rope') assert.match(h.hint, /Climb the rope/);
    if (place === 'dagger') assert.match(h.hint, /Pull on the blade/);
    if (picture.test(marker) && process.env.QA_PHOTOS !== '0') await s.photo(marker);
  }
  await dev.release();
  assert.equal(log.filter(h => h.marker.startsWith('swing')).length, 10);
  assert.deepEqual(
    [...new Set(log.map(h => h.ascent))],
    ['Ascent I', 'Ascent II', 'Ascent III', 'Ascent IV', 'Ascent V']
  );
  assert.deepEqual(
    log.filter(h => stations[h.marker]).map(h => h.obstacle),
    Object.values(stations)
  );
  const alternatives = log.filter(h => ['brace', 'rope', 'dagger'].includes(h.marker)).map(h => h.marker);
  assert.deepEqual(alternatives, route.r.mode === 'trial' ? ['rope', 'dagger'] : ['brace']);
  const final = await hud(s.page);
  assert.equal(final.screen, 'cinema', 'Expected the summit sequence ' + JSON.stringify(final));
  await advance(s.page, 880);
  if (process.env.QA_PHOTOS !== '0') await s.photo('landing');
  await advance(s.page, 400);
  await s.screen('results');
}

const toSeconds = clock => {
  const [min, sec] = clock.split(':').map(Number);
  return 60 * min + sec;
};

async function verify(s, dev, route, side) {
  const total = await s.text('.final-clock');
  // The summary has a clock, one timing table, then a split table in Time Trial.
  const values = await s.page.locator('.summary .record').first().locator('b').allTextContents();
  const [elapsed, penalty, rescues] = values;
  const splits = await s.page.locator('.summary .record').nth(1).locator('b').allTextContents();
  const cost = side ? 30 : 0;
  assert.equal(penalty, '+' + cost + 's');
  assert.equal(rescues, side ? '1' : '0');
  assert.ok(Math.abs(toSeconds(total) - toSeconds(elapsed) - cost) < 0.011);
  assert.ok(Math.abs(toSeconds(total) - route.r.total) < 0.14, 'Unexpected time ' + total + ' vs ' + route.r.total);
  assert.equal(splits.length, side ? 5 : 0);
  for (const [i, split] of splits.entries()) assert.ok(Math.abs(toSeconds(split) - route.r.splits[i]) < 0.14);
  assert.equal(await s.text('.score h2'), 'The summit');
  await s.photo('results');
  await dev.pick('stats');
  await s.screen('stats');
  const records = await s.stats();
  const record = records[side ? 'Time Trial' : 'Presentation Day'];
  assert.deepEqual(record, { 'Best full course': total, Starts: '1', Finishes: '1', Falls: '0', Rescues: rescues });
  await dev.back();
  await s.screen('results');
  await dev.pick('home');
  await s.screen('home');
  await dev.pick('practice');
  await s.screen('practice');
  assert.equal(await s.page.locator('.levels button:enabled').count(), 9);
  return { elapsed, penalty, rescues, total, splits, record };
}

async function check(url, task) {
  const [profile, variant] = task.split('-');
  const side = variant === 'side';
  assert.ok(['pad', 'touch'].includes(profile));
  assert.ok(!variant || side);
  const mode = side ? 'trial' : 'presentation';
  const s = new Session(url, 'chrome', profile);
  s.name = task;
  s.dir = resolve('tests/playability/output/summit', task);
  const log = [];
  let failure;
  try {
    await s.start(controlled);
    const dev = profile === 'pad' ? new PadRun(s) : new TouchRun(s);
    await dev.init?.();
    const route = plan({ mode, rope: side, blade: side, end: 'won', intro: dev.intro });
    assert.ok(route.done && route.r.state === 'won', 'The route plan did not reach the summit');
    assert.equal(route.r.falls, 0);
    await s.page.evaluate(() => window.freeze());
    await dev.pick(mode);
    await s.screen('play');
    await s.record('Five ascents and summit sequence', async () => {
      await replay(s, dev, route, log);
      return { ticksPerFrame: stride, changes: route.inputs.length, markers: log.length, taps: dev.taps };
    });
    await s.record('Time, penalties, records and all nine practice starts', () => verify(s, dev, route, side));
    await s.record('No errors or off-route fetches', async () => s.checkResources());
  } catch (error) {
    failure = error;
    console.error('Last HUD samples', JSON.stringify(log.slice(-3)));
    process.exitCode = 1;
  } finally {
    await writeFile(resolve(s.dir, 'markers.json'), JSON.stringify(log, null, 2) + '\n');
    await s.finish(failure);
  }
}

const local = process.env.URL ? { url: process.env.URL } : await host(resolve(process.env.SITE || 'dist'));
const requested = process.argv.slice(2);
try {
  for (const task of requested.length ? requested : ['pad', 'touch', 'pad-side', 'touch-side'])
    await check(local.url, task);
} finally {
  local.server?.close();
}
