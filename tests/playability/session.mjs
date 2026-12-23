/** Persistence, visible trails, camera orbit and obstacle practice against the release.
 * Uses actual UI clicks and trusted input. No application object or state mutation. */
import assert from 'node:assert/strict';

import { setup } from '../../tools/browser.mjs';
import { plan } from '../../tools/route.ts';
import { click, controlled, replay } from '../../tools/run-course.mjs';

const { go, page, shot, errors, close } = await setup({
  init: controlled,
  url: process.env.URL,
  channel: process.env.CHANNEL || 'chrome',
  viewport: { width: 1440, height: 810 }
});
const label = process.env.NAME || 'saved';
const getState = () => page.evaluate(() => JSON.parse(localStorage.getItem('gauntlet.v1')));
const screen = () => page.locator('body').getAttribute('data-screen');
const wait = ms => page.waitForTimeout(ms);
const advance = n => page.evaluate(n => window.stepFrames(n, 4), n);

const snapshot = async name => {
  if (process.env.SNAP !== '0') await shot(label + '-' + name, 220);
};

async function open(act, want) {
  await wait(315);
  await click(page, act);
  if (act === 'choose') await page.locator('body[data-screen=home]').waitFor({ timeout: 65000 });
  assert.equal(await screen(), want, act);
}

async function reload() {
  const url = page.url();
  const reply = await page.reload();
  assert.equal(reply.status(), 200);
  assert.equal(page.url(), url);
  await page.locator('body[data-screen=home] #loader[hidden]').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
}

try {
  await go();
  await open('practice', 'practice');
  assert.equal(await page.locator('.levels button:disabled').count(), 8);
  await open('back', 'home');
  await open('riders', 'riders');
  await open('rider-4', 'riders');
  await wait(450);
  await open('choose', 'home');
  await open('settings', 'settings');
  await page.locator('[data-key=invertY]').check();
  await page.locator('[data-key=muted]').check();
  await page.locator('[data-key=quality]').selectOption('2');
  await open('back', 'home');
  const before = await getState();
  assert.equal(before.settings.preset, 4);
  assert.equal(before.settings.muted, true);
  assert.equal(before.settings.invertY, true);
  const { r, inputs, visits, done } = plan({ mode: 'trial' });
  assert.ok(done);
  await page.evaluate(() => window.freeze());
  await open('trial', 'play');
  const times = [3251, 5451, 6097];
  await replay(
    page,
    inputs,
    visits.at(-1).tick + 52,
    times,
    async tick => {
      const splits = await page.locator('#splits > div').count();
      assert.equal(splits, tick === 3251 ? 2 : 4);
    },
    6
  );
  assert.equal(await screen(), 'cinema');
  await open('skip', 'results');
  await advance(20);
  const complete = await getState();
  assert.equal(complete.stats.trial.attempts, 1);
  assert.equal(complete.stats.trial.finishes, 1);
  assert.equal(complete.stats.trial.falls, 0);
  assert.deepEqual(complete.stats.trial.best.splits, r.splits);
  assert.equal(complete.stats.trial.best.time, r.total);
  assert.equal(complete.unlocked, 8);
  const echo = await page.evaluate(() => JSON.parse(localStorage.getItem('gauntlet.v1.echo')));
  assert.equal(echo.preset, 4);
  assert.equal(echo.time, r.total);
  assert.ok(echo.samples.length > 700);
  await snapshot('victory');
  console.log('Full trial and cinematic skip passed', r.total, echo.samples.length, 'ghost frames');
  await reload();
  assert.deepEqual(await getState(), complete);
  assert.equal(
    await page
      .locator('[data-act=riders]')
      .innerText()
      .then(t => t.toLowerCase().includes('jack barlowe')),
    true
  );
  await open('settings', 'settings');
  assert.equal(await page.locator('[data-key=muted]').isChecked(), true);
  assert.equal(await page.locator('[data-key=quality]').inputValue(), '2');
  await page.locator('[data-key=invertY]').uncheck();
  await open('back', 'home');
  await open('practice', 'practice');
  assert.equal(await page.locator('.levels button:enabled').count(), 9);
  await snapshot('chooser');
  await open('back', 'home');
  for (const show of [true, false]) {
    if (!show) {
      await open('settings', 'settings');
      await wait(320);
      const loc = page.locator('[data-key=ghost]');
      const box = await loc.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      assert.equal(await loc.isChecked(), false);
      await open('back', 'home');
    }
    if (show) await page.evaluate(() => window.freeze());
    await open('trial', 'play');
    await wait(570);
    await page.keyboard.down('w');
    await advance(91);
    await page.keyboard.up('w');
    await advance(40);
    await snapshot('ghost-' + show);
    await page.keyboard.press('Escape');
    assert.equal(await screen(), 'paused');
    await open('home', 'home');
    await advance(20);
  }
  console.log('Refresh, settings, menu unlocks and ghost toggle passed');
  const { inputs: alt, visits: trail } = plan({ mode: 'practice', checkpoint: 8, blade: true });
  await open('practice', 'practice');
  await open('cp-8', 'play');
  await replay(page, alt, trail.at(-1).tick + 1360, [], () => {}, 5);
  assert.equal(await screen(), 'results');
  const last = await getState();
  assert.equal(last.stats.practice.finishes, 1);
  assert.equal(last.stats.practice.best, undefined);
  assert.deepEqual(last.stats.trial.best, complete.stats.trial.best);
  await open('home', 'home');
  await advance(30);
  console.log('Practice unlock starts on final ramp, completes via blade and cannot overwrite best');
  for (const [cp, before, cmd] of [
    [0, 0, 'start'],
    [2, 0, 'drum'],
    [3, 0, 'orbs'],
    [4, 0, 'bars'],
    [7, 132, 'brace'],
    [8, 0, 'runway']
  ]) {
    await open('practice', 'practice');
    await open('cp-' + cp, 'play');
    if (before) {
      await page.keyboard.down('e');
      await page.keyboard.down('w');
      await advance(before);
      await page.keyboard.up('w');
      await page.keyboard.up('e');
    }
    for (const [id, dx, dy] of [
      ['cliff', -564, 62],
      ['valley', 578, 96],
      ['feet', 0, 428],
      ['behind', 1154, 10]
    ]) {
      await page.keyboard.press('c');
      await advance(43);
      const x = dx > 700 ? 134 : 720,
        y = dy > 250 ? 240 : 350;
      await page.mouse.move(x, y);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(x + dx, y + dy, { steps: 3 });
      await page.mouse.up({ button: 'right' });
      await advance(64);
      await snapshot(cmd + '-' + id);
    }
    await page.keyboard.press('Escape');
    await open('home', 'home');
    await advance(12);
  }
  assert.deepEqual(errors, []);
  console.log('Camera input sweep passed at six checkpoints with no exceptions');
} finally {
  await close();
}
