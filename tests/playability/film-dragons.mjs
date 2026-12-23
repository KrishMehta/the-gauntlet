/**
 * Optional continuation of an uninterrupted Presentation Day run. The
 * first win earns Liam and the Practice starts for the other riders.
 * All ten subsequent visits use native input on the unlocked final ramp.
 */
import assert from 'node:assert/strict';

import { presets } from '../../src/rider/pose.ts';
import { bondLabel } from '../../src/drake/bonds.ts';

export function showcase(page) {
  const see = screen => page.locator('body[data-screen="' + screen + '"]').waitFor({ timeout: 24000 });
  const button = name => page.locator('[data-act="' + name + '"]');
  const choose = async (name, screen) => {
    await button(name).click();
    await see(screen);
  };
  const time = () => page.evaluate(() => performance.now());
  const wait = ms => page.waitForTimeout(ms);
  const marks = { dragons: [] };
  const { width: w, height: h } = page.viewportSize();
  const enter = async i => {
    await choose('riders', 'riders');
    await button('rider-' + i).click();
    await button('choose').locator('span', { hasText: 'Select rider' }).waitFor();
    await page.waitForFunction(
      i =>
        document.querySelector('#portrait img:last-child')?.naturalWidth > 1000 &&
        document.querySelector('#rider-name')?.textContent === i,
      presets[i].name
    );
    await wait(290);
    const selected = await time();
    await wait(1880);
    await choose('choose', 'home');
    assert.equal(await page.locator('.cadet b').textContent(), presets[i].name);
    await page.mouse.move(17, h / 2);
    await wait(1140);
    return selected;
  };

  async function practice() {
    await choose('practice', 'practice');
    await choose('cp-8', 'play');
    await wait(370);
    for (const key of ['Shift', 'e', 'w']) await page.keyboard.down(key);
    try {
      await page.waitForFunction(() => /plant blade/i.test(document.getElementById('hint').textContent), null, {
        timeout: 5800
      });
      await wait(110);
      await page.keyboard.press('Space');
      await see('cinema');
    } finally {
      for (const key of ['w', 'e', 'Shift']) await page.keyboard.up(key);
    }
    const arrival = await time();
    await see('results');
    return arrival;
  }

  const portrait = async (id, side) => {
    assert.equal(await page.locator('.dragon-name h2').textContent(), id);
    await page.mouse.move(w * 0.62, h * 0.478);
    const start = await time();
    await wait(385);
    await page.mouse.down();
    const x = w * 0.62,
      y = h * 0.478;
    // Ease across one side of the face into a three-quarter view.
    const origin = await time();
    let u;
    do {
      u = Math.min(1, ((await time()) - origin) / 2450);
      const a = 0.5 - 0.5 * Math.cos(u * Math.PI);
      await page.mouse.move(x - side * h * 0.379 * a, y + Math.sin(Math.PI * u) * h * 0.047);
      await wait(11);
    } while (u < 1);
    await page.mouse.up();
    await wait(530);
    const end = await time();
    await page.keyboard.press('z');
    await wait(740);
    const wide = await time();
    await wait(1710);
    return { id, start, end, wide };
  };

  return {
    marks,
    async prepare() {
      // Keep the actual calls, wing strokes and environmental sound in
      // sync. Mix the game's score continuously over the edits afterwards.
      await choose('settings', 'settings');
      const music = page.locator('[data-key=music]');
      await music.press('Home');
      assert.equal(await music.inputValue(), '0');
      await choose('back', 'home');
    },
    async before() {
      marks.title = await time();
    },
    async after() {
      marks.scoreEnd = await time();
      // Retain the earned Presentation Day result and confirm that every
      // subsequent visit is a checkpoint completion.
      const initial = await page.evaluate(() => JSON.parse(localStorage.getItem('gauntlet.v1')).stats);
      for (let i = 0; i < presets.length; i++) {
        const rider = presets[i].name;
        const names = bondLabel(i).split(' & ');
        const selected = i ? await enter(i) : null;
        const arrival = i ? await practice() : null;
        const results = await time();
        assert.equal((await button('inspect').textContent()).trim(), bondLabel(i));
        await wait(1940);
        await choose('inspect', 'bond');
        const views = [await portrait(names[0], 1)];
        if (names.length === 2) {
          await page.keyboard.press('v');
          views.push(await portrait(names[1], -1));
        }
        await page.keyboard.press('Escape');
        await see('results');
        marks.dragons.push({ rider, selected, arrival, results, views });
        console.log('Captured', rider, names.join(' & '));
        if (i < presets.length - 1) await choose('home', 'home');
      }
      const now = await page.evaluate(() => JSON.parse(localStorage.getItem('gauntlet.v1')).stats);
      assert.deepEqual(now.presentation, initial.presentation);
      assert.equal(now.practice.finishes, initial.practice.finishes + presets.length - 1);
      assert.equal(now.practice.falls, 0);
      assert.equal(now.practice.best, undefined);
      await wait(410);
    }
  };
}
