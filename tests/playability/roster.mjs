/** End-to-end rider selection and award checks. Start with a disposable,
 * empty profile. Only the game saves progress, from menu and keyboard input.
 */
import assert from 'node:assert/strict';

import { setup } from '../../tools/browser.mjs';
import { click, controlled, replay } from '../../tools/run-course.mjs';
import { plan } from '../../tools/route.ts';
import { LIAM, presets } from '../../src/rider/pose.ts';

const gallery = !!process.env.GALLERY;
const prefix = process.env.NAME || 'riders';
const channel = process.env.CHANNEL || 'chrome';
const { go, page, shot, errors, requests, close } = await setup({
  init: controlled,
  channel,
  url: process.env.URL,
  viewport: gallery ? { width: 1920, height: 1080 } : { width: 1366, height: 768 }
});
const control = id => page.locator('[data-act="' + id + '"]');
const screen = () => page.locator('body').getAttribute('data-screen');
const journal = () => page.evaluate(() => JSON.parse(localStorage.getItem('gauntlet.v1') || '{}'));
const wait = ms => page.waitForTimeout(ms);

const capture = async (name, ms = 180) => {
  if (process.env.SNAP !== '0') await shot(prefix + '-' + name, ms);
};

const advance = n => page.evaluate(n => window.stepFrames(n, 6), n);
const tag = i => presets[i].name.toLowerCase().replace(' ', '-');

const enter = async (act, to) => {
  if (!(await control(act).isVisible())) throw Error('Missing control ' + act + ' on ' + (await screen()));
  await click(page, act);
  await page.locator('body[data-screen="' + to + '"]').waitFor({ timeout: 45000 });
  // Menu animations can offset hit targets slightly on short views.
  if (to !== 'play') await wait(230);
};

async function load() {
  const before = page.url();
  const response = await page.reload({ timeout: 90000 });
  assert.equal(response.status(), 200);
  assert.equal(page.url(), before);
  await page.locator('body[data-screen=home] #loader[hidden]').waitFor({ state: 'attached', timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
}

async function check(i, locked = false) {
  const drawer = control('rider-' + i);
  assert.equal(await page.locator('#rider-name').textContent(), presets[i].name);
  assert.equal(await page.locator('#rider-count').textContent(), String(i + 1).padStart(2, '0') + ' / 11');
  assert.equal(await drawer.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.pips .current').count(), 1);
  await page.waitForFunction(
    key => {
      const img = document.querySelector('#portrait img:last-child');
      return img?.complete && img.naturalWidth > 1080 && img.src.includes('/' + key);
    },
    tag(i).split('-')[0],
    { polling: 55, timeout: 16000 }
  );
  assert.equal(await page.locator('#honor').isVisible(), locked);
  assert.equal(await page.locator('#honor').textContent(), locked ? "It's been my honor" : '');
  assert.equal(await page.locator('#condition').isVisible(), locked);
  assert.equal(await control('model').isHidden(), locked);
  assert.equal(await control('choose').isDisabled(), locked);
  if (locked) {
    assert.equal(await drawer.locator('.icon').count(), 1);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    assert.equal(await screen(), 'riders');
    assert.notEqual((await journal()).settings?.preset, LIAM);
  } else {
    await page.locator('[data-act=choose] span', { hasText: 'Select rider' }).waitFor({ timeout: 60000 });
    assert.equal(await drawer.locator('.icon').count(), 0);
  }
}

async function equip(i, photos) {
  await enter('riders', 'riders');
  await click(page, 'rider-' + i);
  await check(i);
  if (photos) await capture(tag(i), 510);
  await click(page, 'model');
  await page.locator('#roster.model.ready').waitFor();
  const box = await page.locator('#rider-view').boundingBox();
  const x = box.x + box.width * 0.68,
    y = box.y + box.height * 0.42;
  await page.mouse.move(x, y);
  await wait(445);
  if (photos) {
    await capture(tag(i) + '-hero');
    await page.mouse.click(x, y);
    await capture(tag(i) + '-close', 720);
    // A second still avoids losing an otherwise useful reference to a blink.
    if (process.env.BURST) await capture(tag(i) + '-alternate', 415);
    await page.mouse.click(x, y);
    await wait(595);
    await capture(tag(i) + '-model');
    await page.mouse.down();
    await page.mouse.move(x - box.width / 2, y, { steps: 8 });
    await page.mouse.up();
    await capture(tag(i) + '-back');
  }
  await enter('choose', 'home');
  assert.equal((await journal()).settings.preset, i);
  assert.equal(await page.locator('.cadet b').textContent(), presets[i].name);
  console.log('Selected', i + 1, presets[i].name);
}

async function cross(options, beats = [], watch = () => {}) {
  const { r, visits, inputs, done } = plan(options);
  assert.ok(done);
  await replay(page, inputs, visits.at(-1).tick + 32, beats, watch, 6);
  if (options.end === 'runway') {
    assert.equal(await screen(), 'play');
    assert.equal((await journal()).unlocked, 8);
  } else {
    assert.equal(await screen(), 'cinema');
    await enter('skip', 'results');
    await advance(24);
  }
  return r;
}

try {
  await go();
  assert.equal(await page.locator('.cadet b').textContent(), presets[0].name);
  assert.equal(
    requests.some(url => /\/build\/\w+-.+\.webp/.test(url)),
    false,
    'portraits must not load before opening the roster'
  );
  await enter('riders', 'riders');
  const backAtEntry = await control('back').boundingBox();
  assert.deepEqual(
    await page.locator('.pips button').evaluateAll(els => els.map(el => el.getAttribute('aria-label'))),
    presets.map(p => p.name)
  );
  await check(0);
  await page.waitForFunction(
    () => [...document.querySelectorAll('.pips img')].every(i => i.naturalWidth === 192),
    null,
    { polling: 50 }
  );
  await page.keyboard.press('ArrowLeft');
  await check(LIAM, true);
  await capture('locked', 490);
  await page.keyboard.press('ArrowRight');
  await check(0);
  await page.locator('.picker').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  const backAtRest = await control('back').boundingBox();
  assert.ok(
    Math.abs(backAtEntry.x - backAtRest.x) < 1 && Math.abs(backAtEntry.y - backAtRest.y) < 1,
    'Back stays in place throughout the picker transition'
  );
  await enter('back', 'home');
  for (let i = 0; i < LIAM; i++) await equip(i, gallery);
  assert.ok(
    !requests.some(url => /\/(?:rider-10-|head-10\.)/.test(url)),
    'the locked 3D character should not be fetched'
  );
  await load();
  assert.equal((await journal()).settings.preset, 9);
  // Reach the last Practice checkpoint through ordinary controls. Quit,
  // start at that checkpoint and finish with a dagger. No award yet.
  await page.evaluate(() => window.freeze());
  await enter('begin', 'play');
  await cross({ mode: 'practice', end: 'runway' });
  await page.keyboard.press('Escape');
  assert.equal(await screen(), 'paused');
  await enter('home', 'home');
  await enter('practice', 'practice');
  await enter('cp-8', 'play');
  await cross({ mode: 'practice', checkpoint: 8, blade: true });
  assert.equal(await page.locator('.reward').count(), 0);
  const partial = await journal();
  assert.equal(partial.stats.practice.finishes, 1);
  assert.equal(partial.stats.practice.best, undefined);
  await load();
  await enter('riders', 'riders');
  await click(page, 'rider-10');
  await check(LIAM, true);
  console.log('A final-checkpoint finish leaves the bonus locked, including after reload');
  await enter('back', 'home');

  // A new, complete trial earns the rider. Inspect the record after a
  // fresh page load before switching to that character.
  await page.evaluate(() => window.freeze());
  await enter('trial', 'play');
  const race = await cross({ mode: 'trial' });
  assert.equal((await page.locator('.reward').textContent()).trim(), 'Liam Mairi unlocked');
  assert.deepEqual((await journal()).stats.trial.best.splits, race.splits);
  await capture('earned');
  await enter('reward', 'riders');
  await check(LIAM);
  await enter('back', 'results');
  assert.equal((await journal()).settings.preset, 9, 'inspecting an unlock preserves the active rider');
  assert.equal(await page.locator('.reward').count(), 1);
  await advance(12);
  await load();
  assert.deepEqual((await journal()).stats.trial.best.splits, race.splits);
  await equip(LIAM, true);
  await load();
  assert.equal((await journal()).settings.preset, LIAM);
  assert.equal(await page.locator('.cadet b').textContent(), 'Liam Mairi');
  await capture('liam-title', 550);
  await page.evaluate(() => window.freeze());
  await enter('presentation', 'play');
  const bonus = await cross({ mode: 'presentation', rope: true, blade: true }, [90, 2160, 4990], async t =>
    capture('liam-' + t)
  );
  assert.equal(await page.locator('.reward').count(), 0, 'award should only appear once');
  const last = await journal();
  assert.equal(last.stats.presentation.best.time, bonus.total);
  assert.equal(last.stats.presentation.best.penalties, 30);
  assert.equal(last.stats.presentation.falls, 0);
  assert.equal(last.settings.preset, LIAM);
  await capture('liam-results');
  assert.deepEqual(errors, []);
  console.log(
    'PASS all 11 choices, locked quote, prior checkpoints, full trial',
    race.total,
    'and Liam presentation with rope and dagger',
    bonus.total
  );
} finally {
  await close();
}
