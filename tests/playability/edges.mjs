import assert from 'node:assert/strict';

async function title(s, dev) {
  await dev.pause();
  await s.screen('paused');
  await dev.pick('home');
  await s.screen('home');
}

export async function edgeCases(s, dev) {
  if (dev.type !== 'touch') {
    await s.record('Scroll through all three records without a mouse', async () => {
      await dev.pick('settings');
      await dev.pick('stats');
      await s.screen('stats');
      const panel = s.page.locator('.pages');
      const max = await panel.evaluate(e => e.scrollHeight - e.clientHeight);
      assert.ok(max > 30, 'Need a short enough viewport to test overflow');
      for (const dir of [1, -1]) {
        if (dev.type === 'pad') {
          dev.axes = [0, 0, 0, dir];
          await dev.send();
        } else {
          await s.keys(dir > 0 ? 'PageDown' : 'PageUp');
          await s.page.waitForTimeout(500);
        }
        await s.page.waitForFunction(sign => {
          const el = document.querySelector('.pages');
          return sign > 0 ? el.scrollTop >= Math.min(el.scrollHeight - el.clientHeight - 1, 100) : el.scrollTop < 3;
        }, dir);
        if (dev.type === 'pad') await dev.stop();
      }
      await dev.back();
      await s.screen('settings');
      await dev.back();
      await s.screen('home');
      return { overflow: max };
    });
  }
  if (dev.type === 'keys') {
    await s.record('Space selects Begin and Resume without jumping', async () => {
      await s.action('begin').hover();
      const checkStationary = async () => {
        await s.screen('play');
        await s.frames(4);
        assert.match(await s.text('#hint'), /Move/);
        assert.equal(await s.page.locator('#lungs').evaluate(el => el.style.getPropertyValue('--bar')), '1');
      };
      await s.keys('Space');
      await checkStationary();
      await dev.pause();
      await s.screen('paused');
      await s.action('resume').hover();
      await s.keys('Space');
      await checkStationary();
    });
    await s.record('Mouse lock or drag fallback, pause shortcut and keyboard resume', async () => {
      await s.screen('play');
      await s.page.mouse.click(515, 390);
      await s.frames(5);
      const locked = await s.page.evaluate(() => document.pointerLockElement === document.querySelector('#vista'));
      await s.keys('KeyP');
      await s.screen('paused');
      await s.page.waitForFunction(() => !document.pointerLockElement);
      await s.keys('Escape');
      await s.screen('play');
      await title(s, dev);
      return { locked };
    });
  }

  if (dev.type === 'pad') {
    await s.record('Left stick dead zone, input release and reconnection', async () => {
      await dev.pick('trial');
      await s.screen('play');
      dev.axes = [0.1, -0.1, 0.08, -0.06];
      await dev.send();
      await s.page.waitForTimeout(420);
      assert.equal(await s.text('#timer'), '00:00.00');
      await dev.drive('forward', true);
      await s.staminaBelow(0.995);
      await dev.send([], false);
      await s.page.waitForTimeout(1450);
      assert.equal(await s.text('#obstacle'), 'Rotating Log');
      assert.equal(await s.text('#penalty'), 'Time Trial');
      assert.equal(await s.page.locator('#balance.visible').count(), 0);
      await dev.stop();
      await title(s, dev);
    });
  }

  if (dev.type === 'touch') {
    if (dev.hasStick)
      await s.record('Interrupted contact and switch from touch to keyboard', async () => {
        await dev.pick('begin');
        await s.screen('play');
        await dev.drive('forward');
        await dev.cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        dev.points.clear();
        await s.frames();
        assert.equal(await s.page.locator('#stick.on').count(), 0);
        await dev.grab(true);
        await dev.toggle('ShiftLeft', true);
        await s.page.keyboard.down('KeyW');
        await s.page.waitForTimeout(515);
        await s.page.keyboard.up('KeyW');
        assert.equal(await s.page.locator('body').getAttribute('data-input'), 'keys');
        assert.equal(await s.page.locator('.touch.on').count(), 0);
        assert.equal(await s.page.locator('#lungs').evaluate(el => el.style.getPropertyValue('--bar')), '1');
        await s.keys('Escape');
        await s.screen('paused');
        await dev.pick('home');
        await s.screen('home');
      });
    await s.record(
      dev.hasStick ? 'Touch toggles, pointer cleanup and pause with two fingers' : 'Touch toggles reset on pause',
      async () => {
        await dev.pick('begin');
        await s.screen('play');
        await dev.grab(true);
        await dev.grab(false);
        await dev.toggle('ShiftLeft', true);
        await dev.toggle('ShiftLeft', false);
        if (dev.hasStick) {
          await dev.drive('forward', true);
          await dev.contact(s.touch('Space'));
          await s.visible('#stick.on');
          await s.staminaBelow(0.98);
          await dev.contact(s.touch('Escape'));
          await dev.finger('touchEnd', 1);
        } else {
          await dev.grab(true);
          await dev.pause();
        }
        await s.screen('paused');
        await dev.pick('resume');
        await s.screen('play');
        assert.equal(await s.page.locator('.touch.on,#stick.on').count(), 0);
        assert.equal(await s.page.locator('#stick').getAttribute('style'), null);
        await title(s, dev);
      }
    );
    await s.record('Landscape and portrait control hit targets', async () => {
      const sizes = [
        [640, 360],
        [390, 844],
        [844, 390]
      ];
      const gaps = [];
      for (const [width, height] of sizes) {
        await s.page.setViewportSize({ width, height });
        await s.frames(5);
        await s.inspectButtons('#screen button');
        await s.photo('menu-' + width);
        await dev.pick('begin');
        await s.screen('play');
        await s.frames(5);
        await s.inspectButtons('.touch');
        const space = await s.page.evaluate(() => {
          const timer = document.getElementById('time').getBoundingClientRect();
          const aim = document.querySelector('.touch[data-code="KeyC"]').getBoundingClientRect();
          return Math.round(Math.max(aim.left - timer.right, timer.top - aim.bottom));
        });
        assert.ok(space >= 5, 'Touch timer and camera button need room on ' + width + ' by ' + height);
        gaps.push(space);
        assert.equal(await s.page.locator('#rotate').isVisible(), height > width);
        await s.photo('play-' + width);
        await title(s, dev);
      }
      return { sizes, gaps };
    });
  }
}
