import assert from 'node:assert/strict';

const toggles = ['invertY', 'reducedMotion', 'hints', 'ghost'];
const gains = ['master', 'music', 'effects', 'ambience'];
const snap = s =>
  s.page
    .locator('.settings [data-key]')
    .evaluateAll(els =>
      Object.fromEntries(els.map(el => [el.dataset.key, el.type === 'checkbox' ? el.checked : Number(el.value)]))
    );
const soundCount = s => s.session.requests.filter(u => u.includes('/sounds/')).length;

async function selectRider(s, dev) {
  const old = await s.text('.cadet b');
  await dev.pick('riders');
  await s.screen('riders');
  const names = await s.page.locator('.pips button').evaluateAll(els => els.map(el => el.getAttribute('aria-label')));
  assert.equal(names.length, 11);
  assert.equal(names.at(-1), 'Liam Mairi');
  const cycle = async dir => {
    if (dev.type === 'pad') await dev.press(dir === 'next' ? 15 : 14);
    else await dev.pick(dir);
  };
  const view = s.page.locator('#rider-view');
  const box = await view.boundingBox();
  const x = box.x + box.width * 0.69,
    y = box.y + box.height * 0.4;
  const swipe = async dir => {
    const start = x + (dir === 1 ? -90 : 0);
    if (dev.type === 'touch') {
      await dev.finger('touchStart', 1, start, y);
      await dev.finger('touchMove', 1, start + dir * 90, y);
      await dev.finger('touchEnd', 1);
    } else {
      await s.page.mouse.move(start, y);
      await s.page.mouse.down();
      await s.page.mouse.move(start + dir * 90, y, { steps: 6 });
      await s.page.mouse.up();
    }
    await s.frames(2);
  };
  if (dev.type !== 'pad' && dev.hasStick) {
    await swipe(-1);
    assert.equal(await s.text('#rider-name'), names[1]);
    await swipe(1);
    assert.equal(await s.text('#rider-name'), names[0]);
  }
  if (dev.type === 'keys') await s.keys('KeyV');
  else await dev.pick('model');
  await s.visible('#roster.model.ready .turn-help');
  if (dev.type === 'pad') await dev.look();
  else {
    if (dev.hasStick) await swipe(-1);
    if (dev.type === 'touch') await view.tap({ position: { x: x - box.x, y: y - box.y } });
    else {
      await s.keys('KeyA');
      await s.keys('KeyZ');
    }
  }
  await s.frames(6);
  assert.equal(await s.text('#rider-name'), names[0], 'rotating must not switch riders');
  await s.photo('turn');
  await cycle('prev');
  const last = await s.text('#rider-name');
  assert.equal(last, names.at(-1));
  assert.equal(await s.text('#honor'), "It's been my honor");
  assert.ok(await s.action('choose').isDisabled());
  assert.ok(await s.action('model').isHidden());
  assert.ok(!(await s.page.locator('#roster').evaluate(el => el.classList.contains('model'))));
  if (dev.type === 'pad') await dev.press(0);
  if (dev.type === 'keys') await s.keys('KeyV');
  await s.screen('riders');
  await dev.back();
  await s.screen('home');
  assert.equal(await s.text('.cadet b'), old);
  await dev.pick('riders');
  await s.screen('riders');
  assert.equal(await s.text('#rider-name'), old);
  for (const name of names.slice(1, -1)) {
    await cycle('next');
    assert.equal(await s.text('#rider-name'), name);
    await s.frames(3);
  }
  await s.photo('rider');
  await dev.pick('choose');
  await s.screen('home');
  const selected = names.at(-2);
  assert.equal(await s.text('.cadet b'), selected);
  return { selected, count: names.length };
}

async function quality(s, dev) {
  const field = s.field('quality');
  const labels = await field.locator('option').allTextContents();
  assert.equal(labels.length, 5);
  assert.match(labels[0], /Auto/);
  assert.deepEqual(labels.slice(1), ['Low', 'Medium', 'High', 'Ultra']);
  for (const level of [0, 1, 2, 3, -1, 0]) {
    if (dev.type === 'pad' && level === 2) {
      // A held direction starting on Medium must not silently pass High
      // while the renderer is allocating a new shadow map.
      await dev.send([15]);
      await s.page.waitForTimeout(950);
      await dev.send();
    } else if (dev.type === 'pad') await dev.press(15);
    else await field.selectOption(String(level));
    assert.equal(Number(await field.inputValue()), level);
    await s.frames(3);
    assert.ok(await s.page.locator('#loader').isHidden());
  }
  return labels;
}

async function editRange(s, dev, name) {
  const x = s.field(name);
  const old = Number(await x.inputValue());
  if (dev.type === 'pad') {
    await dev.press(13);
    assert.ok(await x.evaluate(el => el === document.activeElement), 'D-pad focus ' + name);
    await dev.press(14);
  } else {
    await x.scrollIntoViewIfNeeded();
    const r = await x.boundingBox();
    const position = { x: r.width * 0.59, y: r.height * 0.5 };
    if (dev.type === 'touch') await x.tap({ position });
    else {
      await x.click({ position });
      await s.keys('ArrowLeft');
    }
  }
  const value = Number(await x.inputValue());
  assert.notEqual(value, old, name + ' changed');
  const output = await x.locator('..').locator('output').textContent();
  assert.equal(output, name === 'sensitivity' ? value.toFixed(2) + '×' : Math.round(value * 100) + '%');
}

async function toggle(s, dev, name) {
  const field = s.field(name);
  const before = await field.isChecked();
  if (dev.type === 'pad') {
    await dev.press(13);
    assert.ok(await field.evaluate(el => el === document.activeElement), 'D-pad focus ' + name);
    if (name === 'hints') {
      await dev.send([14]);
      await s.page.waitForTimeout(950);
      await dev.send();
    } else await dev.press(0);
  } else if (dev.type === 'touch') await field.tap();
  else await field.click();
  assert.equal(await field.isChecked(), !before);
}

async function swipePanel(s, dev) {
  const panel = s.page.locator('.pages');
  const r = await panel.boundingBox();
  const size = await panel.evaluate(el => el.scrollHeight - el.clientHeight);
  if (size < 36) return 0;
  const x = r.x + r.width * 0.25,
    y = r.y + r.height * 0.85;
  await dev.finger('touchStart', 1, x, y);
  for (let n = 1; n <= 8; n++) {
    await dev.finger('touchMove', 1, x, y - r.height * 0.071 * n);
    await s.frames(1);
  }
  await dev.finger('touchEnd', 1);
  await s.page.waitForTimeout(550);
  const offset = await panel.evaluate(el => el.scrollTop);
  assert.ok(offset >= 24, 'Finger drag should scroll a long page');
  return Math.round(offset);
}

export async function menus(s, dev) {
  let saved, rider;
  await s.record('Browse rider presets, cancel, wrap and confirm', async () => {
    const result = await selectRider(s, dev);
    rider = result.selected;
    return result;
  });
  await s.record('Mute from the title and visit every graphics quality', async () => {
    await dev.pick('mute');
    assert.equal(await s.action('mute').getAttribute('aria-label'), 'Unmute');
    await dev.pick('settings');
    await s.screen('settings');
    assert.equal(await s.field('muted').isChecked(), true);
    return quality(s, dev);
  });
  await s.record('Look sensitivity, camera, hints, ghost and four volume controls', async () => {
    await editRange(s, dev, 'sensitivity');
    for (const key of toggles) await toggle(s, dev, key);
    if (dev.type === 'touch' && dev.hasStick) await swipePanel(s, dev);
    for (const key of gains) await editRange(s, dev, key);
    saved = await snap(s);
    await s.photo('settings');
    assert.equal(saved.hints, false);
    assert.equal(saved.ghost, false);
    await dev.back();
    await s.screen('home');
    return saved;
  });
  await s.record('Reload preserves rider and settings, muted start makes no audio requests', async () => {
    const before = soundCount(s);
    await s.open();
    assert.equal(await s.text('.cadet b'), rider);
    assert.equal(await s.action('mute').getAttribute('aria-label'), 'Unmute');
    await dev.pick('settings');
    await s.screen('settings');
    assert.deepEqual(await snap(s), saved);
    await dev.back();
    await s.screen('home');
    assert.equal(soundCount(s), before);
    await dev.pick('mute');
    assert.equal(await s.action('mute').getAttribute('aria-label'), 'Mute');
    await dev.pick('begin');
    await s.screen('play');
    await s.frames(5);
    assert.equal(await s.text('#hint'), '');
    await dev.pause();
    await s.screen('paused');
    await dev.pick('home');
    await s.screen('home');
    assert.ok(soundCount(s) > before, 'Sound can start after explicit unmute');
  });
  await s.record('Credits and license destination', async () => {
    await dev.pick('credits');
    await s.screen('credits');
    const a = s.page.locator('.credits a');
    const dest = await a.getAttribute('href');
    assert.equal(
      dest,
      s.entry.startsWith('/assets/the-gauntlet/') ? '/assets/the-gauntlet/credits.txt' : '/the-gauntlet/credits.txt'
    );
    await s.match('.credits', /Versilian Studios/);
    if (dev.type !== 'pad') {
      const [tab] = await Promise.all([
        s.page.context().waitForEvent('page', { timeout: 9000 }),
        dev.type === 'touch' ? a.tap() : a.click()
      ]);
      try {
        await tab.waitForURL(new URL(dest, s.url).href);
        const text = await tab.locator('body').innerText();
        for (const token of ['THE GAUNTLET', 'Versilian Studios', 'Yellowstone Sound Library', 'MIT License']) {
          assert.ok(text.includes(token), 'Missing attribution ' + token);
        }
      } finally {
        await tab.close();
        await s.page.bringToFront();
      }
    }
    await dev.back();
    await s.screen('home');
    return dest;
  });
}
