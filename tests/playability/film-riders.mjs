/** Optional footage around a real-time run. The entire sequence uses the
 * visible menus on one fresh browser profile, with the game's normal saves. */
import { strict as assert } from 'node:assert';

import { LIAM, presets } from '../../src/rider/pose.ts';

export function showcase(page) {
  const act = a => page.locator('[data-act="' + a + '"]').click();
  const wait = ms => page.waitForTimeout(ms);
  const tick = () => page.evaluate(() => performance.now());
  const ready = () => page.locator('[data-act=choose] span', { hasText: 'Select rider' }).waitFor({ timeout: 30000 });
  const photo = async i => {
    const id = presets[i].name.split(' ')[0].toLowerCase();
    await page.waitForFunction(
      id => {
        const image = document.querySelector('#portrait img:last-child');
        return image?.naturalWidth === 1122 && image.src.includes('/' + id + '-');
      },
      id,
      { timeout: 20000 }
    );
  };
  const model = async (close = false, rotate = false, linger = 630) => {
    await act('model');
    await page.locator('#roster.model.ready').waitFor();
    const b = await page.locator('#rider-view').boundingBox();
    const x = b.x + 0.59 * b.width,
      y = b.y + 0.39 * b.height;
    await page.mouse.move(x, y);
    if (close) {
      await wait(linger);
      await page.mouse.click(x, y);
    }
    if (rotate) {
      await page.mouse.click(x, y);
      await wait(904);
      await page.mouse.down();
      for (let j = 1; j <= 54; j++) {
        await page.mouse.move(x - b.width * 0.232 * (1 - Math.cos((Math.PI * j) / 54)), y);
        await wait(13);
      }
      await page.mouse.up();
    }
  };
  const marks = {};
  return {
    marks,
    async prepare() {
      await act('riders');
      for (let i = 0; i <= LIAM; i++) {
        await act('rider-' + i);
        await photo(i);
        if (i !== LIAM) await ready();
      }
      await act('back');
      await page.locator('.cadet').waitFor();
    },
    async before() {
      await wait(1450);
      await act('riders');
      for (let i = 0; i < LIAM; i++) {
        if (i) await act('rider-' + i);
        await photo(i);
        await ready();
        await wait(i === 0 ? 1530 : 1000);
        // Show the three-quarter view first. Turn Garrick to show the twin scabbards
        // and the fitted jacket at full length before the reward sequence.
        await model(true);
        await wait(i === 0 ? 1950 : 1520);
        if (i === 9) {
          await act('model');
          await wait(270);
          await model(false, true);
          await wait(620);
        }
        await act('model');
      }
      await act('rider-' + LIAM);
      await photo(LIAM);
      assert.equal(await page.locator('#honor').textContent(), "It's been my honor");
      await wait(2550);
      marks.lockEnd = await tick();
      if (process.env.FILM_XADEN) {
        marks.focus = await tick();
        marks.rider = presets[8].name;
        await act('rider-8');
        await photo(8);
        await ready();
        await wait(1660);
        await model(true, false, 2030);
        await wait(2020);
        const box = await page.locator('#rider-view').boundingBox();
        const x = box.x + 0.51 * box.width,
          y = box.y + 0.38 * box.height;
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let j = 0; j <= 131; j++) {
          const offset = 0.092 * Math.sin((j * Math.PI) / 65.5);
          await page.mouse.move(x + box.width * offset, y);
          await wait(12);
        }
        await page.mouse.up();
        await wait(380);
        await page.mouse.click(x, y);
        await wait(1570);
        await act('choose');
        assert.equal(await page.locator('.cadet b').textContent(), marks.rider);
      } else await act('back');
      await wait(985);
      marks.title = await tick();
    },
    async after() {
      await wait(1300);
      marks.scoreEnd = await tick();
      await act('reward');
      await photo(LIAM);
      await ready();
      marks.bonus = await tick();
      await wait(1520);
      await model(true);
      await wait(2260);
      await act('choose');
      assert.equal(await page.locator('.cadet b').textContent(), presets[LIAM].name);
      await page.mouse.move(20, 60);
      await wait(2720);
    }
  };
}
