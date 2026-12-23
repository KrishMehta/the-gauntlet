/** Exercise the smallest layouts, including a second Safari tab in landscape. */
import assert from 'node:assert/strict';

import { setup } from '../../tools/browser.mjs';

const channel = process.env.CHANNEL || 'chrome';
const { go, page, shot, errors, close } = await setup({
  url: process.env.URL,
  channel,
  mobile: true,
  viewport: { width: 874, height: 292 }
});
const sizes = [
  [874, 292],
  [874, 338],
  [844, 390],
  [640, 360],
  [667, 265],
  [568, 233],
  [360, 640],
  [393, 749],
  [1024, 530]
];
const output = process.env.NAME || 'mobile-' + channel;
const trigger = act => page.locator('[data-act="' + act + '"]').tap({ timeout: 5000 });
const issues = [];

async function check(screen, selector, save = false) {
  await page.locator('body[data-screen="' + screen + '"]').waitFor({ timeout: 5000 });
  const { width, height } = page.viewportSize();
  await page.waitForTimeout(150);
  const failures = await page.evaluate(selector => {
    const issues = [];
    for (const el of document.querySelectorAll(selector)) {
      const b = el.getBoundingClientRect();
      const k = el.dataset.act || el.dataset.code || el.textContent.slice(0, 30);
      if (b.width === 0 || b.height === 0) {
        issues.push([k, 'absent']);
        continue;
      }
      if (b.top < -0.5 || b.bottom > innerHeight + 0.5 || b.left < -0.5 || b.right > innerWidth + 0.5)
        issues.push([k, 'clipped', [b.left, b.top, b.right, b.bottom].map(Math.round)]);
      if (el.matches('button') && !el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)))
        issues.push([k, 'covered']);
    }
    return issues;
  }, selector);
  for (const fail of failures) issues.push([width, height, screen, ...fail]);
  if (failures.length || save) await shot(output + '-' + width + 'x' + height + '-' + screen);
}

try {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await go();
  for (const [width, height] of sizes) {
    const save = width === 874 || width === 568;
    await page.setViewportSize({ width, height });
    await check('home', '.lobby h1,.menu button,.identity button,.utilities button', save);
    await trigger('settings');
    await check('settings', '.folio header,.folio .back', save);
    await trigger('back');
    await trigger('riders');
    const controls = '.folio header,.folio .back,.picker .pips button,.picker .utility,#rider-name,#rider-count';
    await check('riders', controls + ',.picker .primary,.change-view', save);
    await trigger('model');
    await check('riders', controls + ',.picker .primary,.change-view,.turn-help', save);
    assert.ok(await page.locator('.turn-help .zoom-hint').isVisible(), 'Zoom hint on ' + width + 'x' + height);
    await trigger('rider-10');
    assert.equal(await page.locator('#honor').textContent(), "It's been my honor");
    assert.equal(await page.locator('[data-act=choose]').isDisabled(), true);
    await check('riders', controls + ',#honor,#condition', save);
    await trigger('back');
    await trigger('begin');
    await check('play', '[data-code="Escape"],[data-code="Space"],[data-code="KeyE"],[data-code="ShiftLeft"]', save);
    await page.locator('[data-code="Escape"]').tap();
    await check('paused', '.suspend .menu button,.folio header', save);
    await trigger('home');
    console.log(width, height, 'checked');
  }
  console.log('Layout failures', JSON.stringify(issues));
  assert.deepEqual(issues, []);
  assert.deepEqual(errors, []);
} finally {
  await close();
}
