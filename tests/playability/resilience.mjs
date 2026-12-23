/** Browser failures injected only into a disposable, locally hosted build. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

import { host, setup } from '../../tools/browser.mjs';

const local = await host(resolve(process.env.SITE || 'dist'));
const { page, close, errors, requests, shot } = await setup({
  url: local.url,
  channel: process.env.CHANNEL || 'chrome',
  viewport: { width: 1200, height: 720 }
});
const pick = id => page.locator('[data-act="' + id + '"]').click();
const ready = () =>
  page.locator('body[data-screen=home] #loader[hidden]').waitFor({ state: 'attached', timeout: 30000 });

const failure = async pattern => {
  const retry = page.locator('#load-state button');
  await retry.waitFor({ state: 'visible', timeout: 15000 });
  assert.match(await page.locator('#load-state').innerText(), pattern);
  return retry;
};

await page.addInitScript(() => {
  const type = location.hash;
  if (type === '#no-gl') {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (t, ...args) {
      return t === 'webgl2' ? null : original.call(this, t, ...args);
    };
  } else if (type === '#restricted') {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError');
      }
    });
    Object.defineProperty(window, 'AudioContext', { value: undefined });
    const gl = WebGL2RenderingContext.prototype,
      ext = gl.getExtension;
    gl.getExtension = function (name) {
      return ['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].includes(name) ? null : ext.call(this, name);
    };
  }
});
try {
  await page.goto(local.url + '#no-gl');
  await failure(/WebGL 2/);
  assert.equal(requests.filter(s => /\/(rider|world|materials|sounds|packs)\//.test(s)).length, 0);
  assert.deepEqual(errors, []);
  console.log('PASS no WebGL gives a retry and skips 3D assets');
  await page.goto('about:blank');
  await page.goto(local.url + '#restricted');
  await ready();
  await shot('reduced-env-' + (process.env.CHANNEL || 'chrome'));
  await pick('settings');
  assert.match(await page.locator('#screen').textContent(), /Local storage is unavailable/);
  await pick('back');
  await pick('begin');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(480);
  await page.keyboard.up('KeyW');
  await shot('reduced-env-' + (process.env.CHANNEL || 'chrome') + '-start');
  await page.keyboard.press('Escape');
  await page.locator('body[data-screen=paused]').waitFor();
  await pick('settings');
  assert.match(await page.locator('#screen').textContent(), /Local storage is unavailable/);
  assert.deepEqual(errors, []);
  assert.equal(
    requests.some(s => s.includes('/sounds/')),
    false
  );
  const glStatus = await page.evaluate(() => document.querySelector('#vista').getContext('webgl2').getError());
  assert.equal(glStatus, 0);
  console.log('PASS movement with audio, float color attachments and storage unavailable');
  await page.goto('about:blank');
  await page.route(/\/(?:world\/academy\.bin|packs\/terrain-[a-f0-9]+\.bin)$/, route => route.abort('failed'), {
    times: requests.some(url => url.includes('/packs/')) ? 2 : 1
  });
  await page.goto(local.url);
  const retry = await failure(/could not load/);
  assert.ok(errors.some(e => e.includes('Could not enter the pass')));
  errors.length = 0;
  await retry.click();
  await ready();
  await pick('settings');
  await page.locator('[data-key=muted]').check();
  await pick('back');
  assert.deepEqual(errors, []);
  console.log('PASS retry after deliberate network failure');
  const supported = await page.evaluate(() => {
    const ext = document.getElementById('vista').getContext('webgl2').getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), 800);
    return true;
  });
  if (supported) {
    await failure(/graphics device/);
    await ready();
    await pick('settings');
    assert.ok(await page.locator('[data-key=muted]').isChecked());
    assert.deepEqual(errors, []);
    console.log('PASS context restoration reloads safely with existing settings');
  } else console.log('SKIP context loss extension unavailable');
} finally {
  await close();
  local.server.close();
}
