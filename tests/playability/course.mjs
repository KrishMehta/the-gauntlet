import assert from 'node:assert/strict';

const modeLabel = { practice: 'Practice', presentation: 'Presentation Day', trial: 'Time Trial' };
const save = 'Granite Pillars';
const initial = 'Rotating Log';

async function panel(s, dev, name) {
  await dev.pick(name);
  await s.screen(name);
}

async function back(s, dev, name) {
  await dev.back();
  await s.screen(name);
}

async function play(s, dev, action, mode, obstacle = initial) {
  await dev.pick(action);
  await s.screen('play');
  await s.frames(3);
  assert.equal(await s.text('#obstacle'), obstacle);
  assert.equal(await s.text('#penalty'), modeLabel[mode]);
  assert.equal(await s.text('#timer'), mode === 'practice' ? '00:00' : '00:00.00');
  assert.equal(await s.page.locator('body').getAttribute('data-input'), dev.type);
}

async function paused(s, dev, mode) {
  await dev.pause();
  await s.screen('paused');
  assert.equal(await s.text('.suspend header small'), modeLabel[mode]);
  assert.equal(await s.action('retry').count(), mode === 'presentation' ? 0 : 1);
  const frozen = await s.text('.where');
  await s.page.waitForTimeout(360);
  assert.equal(await s.text('.where'), frozen);
  assert.ok(await s.page.locator('#hud').isHidden());
  await s.inspectButtons('.suspend .menu button');
  return frozen;
}

async function resume(s, dev) {
  await dev.pick('resume');
  await s.screen('play');
  await s.frames(3);
}

async function fall(s, dev) {
  await dev.drive('right');
  try {
    await s.match('#hint', /catch rope|reach for an edge/i);
  } finally {
    await dev.stop();
  }
  await s.match('#notice.visible b', /footing|landing|ledge|balance/);
  return s.text('#notice b');
}

async function retryAfterFall(s) {
  await s.match('#notice.visible small', /Retry|Restart/);
  await s.frames(2);
  await s.screen('play');
}

async function checkMode(s, mode, expected) {
  const records = await s.stats();
  assert.deepEqual(Object.keys(records).sort(), Object.values(modeLabel).sort());
  const row = records[modeLabel[mode]];
  assert.equal(row['Best full course'], 'No finish');
  for (const [key, count] of Object.entries(expected)) {
    assert.equal(Number(row[key]), count, mode + ' ' + key);
  }
  return row;
}

export async function exercise(s, dev) {
  await s.record('Input help and locked checkpoints', async () => {
    await panel(s, dev, 'help');
    await s.match(
      '.commands',
      dev.type === 'keys' ? /W A S D/ : dev.type === 'touch' ? /Swipe right side/ : /Right stick/
    );
    if (dev.type === 'touch') await s.match('.commands', /Toggle sprint.*Toggle grab/);
    assert.equal(await s.page.locator('.commands kbd').count(), 10);
    await dev.pick('tips');
    assert.equal(await s.page.locator('.field h4').count(), 9);
    await back(s, dev, 'home');
    if (dev.type === 'keys') {
      await s.keys('ArrowDown');
      assert.equal(await s.page.locator('.active').getAttribute('data-act'), 'practice');
      await s.keys('Enter');
      await s.screen('practice');
    } else await panel(s, dev, 'practice');
    assert.equal(await s.page.locator('.levels button').count(), 9);
    assert.equal(await s.page.locator('.levels button:enabled').count(), 1);
    await play(s, dev, 'cp-0', 'practice');
    await s.match('#hint', dev.type === 'keys' ? /Shift/ : dev.type === 'touch' ? /Swipe/ : /RT/);
  });

  if (dev.hasStick) await s.record('Free look and camera reset', () => s.checkCamera(dev));
  await s.record('Jump, nested pause panels and resume', async () => {
    await dev.jump();
    await s.staminaBelow(0.995);
    const where = await paused(s, dev, 'practice');
    await panel(s, dev, 'help');
    await back(s, dev, 'paused');
    await panel(s, dev, 'settings');
    await panel(s, dev, 'stats');
    await checkMode(s, 'practice', { Starts: 1, Finishes: 0, Falls: 0, Rescues: 0 });
    await back(s, dev, 'settings');
    await back(s, dev, 'paused');
    assert.equal(await s.text('.where'), where);
    await resume(s, dev);
    await dev.retry();
    await s.match('#notice.visible small', /Retry/);
    await s.frames(2);
    assert.equal(await s.text('#penalty'), 'Practice');
  });

  if (dev.hasStick) {
    await s.record('Sprint the log, unlock and retry at the next checkpoint', async () => {
      await dev.drive('forward', true);
      try {
        await s.visible('#balance.visible');
        await s.staminaBelow(0.99);
        await s.match('#obstacle', save);
      } finally {
        await dev.stop();
      }
      await s.match('#notice.visible small', /Checkpoint/);
      await s.page.waitForTimeout(350);
      await dev.retry();
      await s.match('#notice.visible small', /Retry/);
      assert.equal(await s.text('#notice b'), save);
      assert.equal(await s.text('#obstacle'), save);
      await s.photo('checkpoint');
    });
    await s.record('Catch the quarry rope, climb and keep the 30 second penalty', async () => {
      await dev.grab(true);
      await dev.drive('right');
      try {
        await s.match('#penalty', /^\+30s$/);
      } finally {
        await dev.stop();
        await dev.grab(false);
      }
      await s.match('#hint', /Climb the rope/);
      await s.visible('#hands.shown');
      await s.photo('rope');
      if (dev.type === 'pad') {
        // A menu back command must be consumed before returning to a game
        // where the very same button means "let go".
        await paused(s, dev, 'practice');
        await dev.back();
        await s.screen('play');
        await s.frames(4);
        assert.match(await s.text('#hint'), /Climb the rope/);
        assert.equal(await s.page.locator('#hands.shown').count(), 1);
      }
      await dev.drive('forward');
      try {
        await s.page.locator('#hands.shown').waitFor({ state: 'detached' });
      } finally {
        await dev.stop();
      }
      assert.equal(await s.text('#penalty'), '+30s');
      await dev.retry();
      await s.match('#notice.visible small', /Retry/);
      assert.equal(await s.text('#obstacle'), save);
    });
    await s.record('Practice fall and automatic checkpoint recovery', async () => {
      const reason = await fall(s, dev);
      await retryAfterFall(s);
      assert.equal(await s.text('#penalty'), '+30s');
      assert.equal(await s.text('#obstacle'), save);
      return reason;
    });
  }

  await s.record('Practice retry, restart run and return to title', async () => {
    await paused(s, dev, 'practice');
    await panel(s, dev, 'stats');
    await checkMode(s, 'practice', { Starts: 1, Finishes: 0, Falls: +dev.hasStick, Rescues: +dev.hasStick });
    await back(s, dev, 'paused');
    await play(s, dev, 'again', 'practice');
    await paused(s, dev, 'practice');
    await panel(s, dev, 'home');
  });

  await s.record('Presentation Day has no checkpoint restart', async () => {
    await play(s, dev, 'presentation', 'presentation');
    await dev.jump();
    await s.staminaBelow(0.99);
    if (dev.type !== 'touch') await dev.retry();
    await s.frames(3);
    assert.equal(await s.text('#penalty'), 'Presentation Day');
    assert.doesNotMatch((await s.status()).notice ?? '', /Retry/);
    await paused(s, dev, 'presentation');
    await resume(s, dev);
  });

  if (dev.hasStick)
    await s.record('Presentation Day fall, final summary and fresh retry', async () => {
      await s.page.waitForTimeout(880);
      const reason = await fall(s, dev);
      await s.screen('failed');
      await s.match('.score h2', /Run ended/);
      assert.equal(await s.text('.summary p'), reason);
      assert.deepEqual(await s.page.locator('.summary .record b').allTextContents(), [
        await s.text('.final-clock'),
        '+0s',
        '0'
      ]);
      await s.photo('ended');
      await panel(s, dev, 'stats');
      await checkMode(s, 'presentation', { Starts: 1, Finishes: 0, Falls: 1, Rescues: 0 });
      await back(s, dev, 'failed');
      await play(s, dev, 'again', 'presentation');
      return reason;
    });

  await s.record('Time Trial adds ten seconds per retry and per fall', async () => {
    await paused(s, dev, 'presentation');
    await panel(s, dev, 'home');
    await play(s, dev, 'trial', 'trial');
    await dev.jump();
    await s.staminaBelow(0.995);
    await dev.retry();
    await s.match('#penalty', /^\+10s$/);
    await s.match('#timer', /^00:1\d\./);
    await paused(s, dev, 'trial');
    await dev.pick('retry');
    await s.screen('play');
    await s.match('#penalty', /^\+20s$/);
    if (dev.hasStick) {
      await fall(s, dev);
      await retryAfterFall(s);
      await s.match('#penalty', /^\+30s$/);
    }
    const clock = await s.text('#timer');
    await paused(s, dev, 'trial');
    await panel(s, dev, 'stats');
    await checkMode(s, 'trial', { Starts: 1, Finishes: 0, Falls: +dev.hasStick, Rescues: 0 });
    await back(s, dev, 'paused');
    await play(s, dev, 'again', 'trial');
    await paused(s, dev, 'trial');
    await panel(s, dev, 'home');
    return clock;
  });

  await s.record('Reload preserves mode statistics and checkpoint availability', async () => {
    await s.open();
    await panel(s, dev, 'settings');
    await panel(s, dev, 'stats');
    for (const mode of Object.keys(modeLabel)) {
      await checkMode(s, mode, {
        Starts: 1,
        Finishes: 0,
        Falls: +dev.hasStick,
        Rescues: +(dev.hasStick && mode === 'practice')
      });
    }
    const result = await s.stats();
    await s.photo('statistics');
    await back(s, dev, 'settings');
    await back(s, dev, 'home');
    await panel(s, dev, 'practice');
    assert.equal(await s.page.locator('.levels button:enabled').count(), dev.hasStick ? 2 : 1);
    if (dev.hasStick) {
      await play(s, dev, 'cp-1', 'practice', save);
      await paused(s, dev, 'practice');
      await panel(s, dev, 'home');
    } else await back(s, dev, 'home');
    return result;
  });

  if (dev.hasStick)
    await s.record('Early jump to first pillar, ledge pull-up and voluntary drop', async () => {
      await panel(s, dev, 'practice');
      await play(s, dev, 'cp-1', 'practice', save);
      const catchLedge = async () => {
        await dev.grab(true);
        await dev.jumpForward();
        // Match the ledge prompt on the first animation frame. Locator
        // visibility checks back off for longer than the pull-up delay.
        try {
          await s.match('#hint', /Pull up.*Drop/);
        } finally {
          await dev.stop();
          await dev.grab(false);
        }
        await s.visible('#hands.shown');
        await s.match('#hint', /Pull up.*Drop/);
        assert.equal(await s.text('#penalty'), 'Practice');
      };
      await catchLedge();
      await s.photo('ledge');
      await dev.drive('forward');
      // Stop holding forward on the first frame of the pull, independently
      // of the time it takes for the grip meter to refill on the ground.
      try {
        await s.match('#hint', /^$/);
      } finally {
        await dev.stop();
      }
      await s.match('#hint', /Jump forward/);
      await s.page.locator('#hands.shown').waitFor({ state: 'detached' });
      await dev.retry();
      await s.match('#notice.visible small', /Retry/);
      await catchLedge();
      await dev.drop();
      await s.match('#notice.visible b', /Fell from the ledge/);
      await retryAfterFall(s);
      await paused(s, dev, 'practice');
      await panel(s, dev, 'home');
    });
}

/** Separate clean profile for penalty accounting in both timed modes. */
export async function penalties(s, dev) {
  assert.ok(dev.hasStick, 'A true stick or keyboard is required');
  const hundredths = text => {
    const [m, sec, frac] = text.split(/[:.]/).map(Number);
    return m * 6000 + sec * 100 + frac;
  };
  for (const mode of ['presentation', 'trial']) {
    await s.record(modeLabel[mode] + ' rescue, voluntary drop and penalty accounting', async () => {
      await play(s, dev, mode, mode);
      // The outside edge of the starting platform has a gold-ringed rope.
      // Walk diagonally toward it so this case does not depend on log timing.
      await dev.grab(true);
      await dev.drive('diagonal');
      try {
        await s.match('#penalty', /^\+30s$/);
      } finally {
        await dev.stop();
        await dev.grab(false);
      }
      await s.visible('#hands.shown');
      await dev.drop();
      await s.match('#notice.visible b', /Fell from the ledge/);
      let outcome;
      if (mode === 'presentation') {
        await s.screen('failed');
        const [run, paid, catches] = await s.page.locator('.summary .record b').allTextContents();
        const total = await s.text('.final-clock');
        assert.equal(paid, '+30s');
        assert.equal(catches, '1');
        assert.ok(Math.abs(hundredths(total) - hundredths(run) - 3000) <= 1, 'The penalty belongs in the total once');
        outcome = { run, paid, catches, total };
      } else {
        await retryAfterFall(s);
        await s.match('#penalty', /^\+40s$/);
        const total = await s.text('#timer');
        assert.ok(hundredths(total) >= 4000 && hundredths(total) < 5000);
        outcome = { total, paid: await s.text('#penalty') };
        await paused(s, dev, 'trial');
      }
      await s.photo(mode);
      await panel(s, dev, 'stats');
      await checkMode(s, mode, { Starts: 1, Falls: 1, Rescues: 1, Finishes: 0 });
      await back(s, dev, mode === 'trial' ? 'paused' : 'failed');
      await panel(s, dev, 'home');
      return outcome;
    });
  }
}
