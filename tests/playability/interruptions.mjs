/** Exercise incomplete responses in the isolated release only. Never intercept
 * traffic to the public site or write directly to the rider's journal. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

import { host, setup } from '../../tools/browser.mjs';

const local = await host(resolve(process.env.SITE || '../krishvmehta.com/dist'));
const channel = process.env.CHANNEL || 'chrome';
const { page, close, errors, requests, shot } = await setup({
  url: local.url,
  channel,
  viewport: { width: 1180, height: 690 }
});
const pick = key => page.locator('[data-act="' + key + '"]').click();
const home = () =>
  page.locator('body[data-screen=home] #loader[hidden]').waitFor({ state: 'attached', timeout: 40000 });
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('gauntlet.v1') || '{}')?.settings?.preset || 0);
const pack = family => new RegExp('/packs/' + family + '-[0-9a-f]{16}\\.bin$');
const partial = route =>
  route.fulfill({ status: 200, body: Buffer.from('partial'), contentType: 'application/octet-stream' });
const label = page.locator('[data-act=choose] span');
const attempts = family => requests.filter(url => pack(family).test(url)).length;
try {
  // Fail the visible hero while the environment is still coming in, then
  // allow the various progress callbacks to run after the recovery screen.
  let release;
  const gate = new Promise(r => (release = r));
  await page.route(pack('terrain'), async route => {
    await gate;
    await route.continue();
  });
  await page.route(pack('leather'), partial, { times: 2 });
  await page.goto(local.url);
  const retry = page.locator('#load-state button');
  await retry.waitFor({ state: 'visible', timeout: 12000 });
  assert.equal(attempts('leather'), 2);
  release();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1100);
  assert.ok(await retry.isVisible());
  assert.match(await page.locator('#load-state').innerText(), /could not load/);
  assert.ok(errors.some(s => s.includes('Could not enter the pass')));
  await shot('recovery-' + channel);
  errors.length = 0;
  console.log('PASS after two short leather transfers, scene progress could not overwrite retry');
  await page.route(pack('terrain'), partial, { times: 1 });
  const count = attempts('terrain');
  await retry.click();
  await home();
  assert.equal(attempts('terrain') - count, 2);
  assert.deepEqual(errors, []);
  console.log('PASS manual retry recovered. A later partial terrain response recovered automatically');
  // The second portrait loses a response. Move on before the retry fails.
  await page.route(pack('rider-1'), partial, { times: 2 });
  await pick('riders');
  await pick('rider-1');
  await pick('rider-4');
  await pick('choose');
  await home();
  await page.waitForTimeout(650);
  assert.equal(attempts('rider-1'), 2);
  assert.equal(await saved(), 4);
  assert.equal(await page.locator('.cadet b').textContent(), 'Jack Barlowe');
  await page.reload();
  await home();
  assert.equal(await page.locator('.cadet b').textContent(), 'Jack Barlowe');
  assert.deepEqual(errors, []);
  console.log('PASS an older failed portrait could not overwrite the successful selection');
  let letFail;
  const delaying = new Promise(r => (letFail = r));
  let failures = 0;
  await page.route(pack('rider-2'), async route => {
    if (++failures > 2) return route.continue();
    await delaying;
    return partial(route);
  });
  await pick('riders');
  await pick('rider-2');
  await pick('choose');
  letFail();
  await page.locator('[data-act=choose] span', { hasText: 'Try again' }).waitFor({ timeout: 4800 });
  assert.equal(await saved(), 4);
  await shot('recovery-portrait-' + channel);
  assert.equal(await label.textContent(), 'Try again');
  await pick('choose');
  await home();
  assert.equal(await saved(), 2);
  assert.equal(await page.locator('.cadet b').textContent(), 'Ridoc Gamlyn');
  assert.equal(attempts('rider-2'), 3);
  assert.deepEqual(errors, []);
  console.log('PASS failed portrait preserved previous choice, retry loaded and saved correct model');
  // A quick back before the model response cancels a pending choice.
  let finish;
  const wait = new Promise(r => (finish = r));
  await page.route(pack('rider-5'), async route => {
    await wait;
    await route.continue();
  });
  await pick('riders');
  await pick('rider-5');
  await pick('choose');
  await pick('back');
  finish();
  await home();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(650);
  assert.equal(await saved(), 2);
  assert.equal(await page.locator('.cadet b').textContent(), 'Ridoc Gamlyn');
  assert.deepEqual(errors, []);
  console.log('PASS Back cancels a delayed choice');
  // Break only the large artwork. The browser can still show the smaller
  // copy belonging to this rider, switch into 3D and equip her fitted kit.
  const large = /\/build\/imogen-(?!small-)[\w-]+\.webp$/;
  await page.route(large, route =>
    route.fulfill({ status: 200, body: Buffer.from('partial'), contentType: 'image/webp' })
  );
  await pick('riders');
  await pick('rider-6');
  await page.waitForFunction(
    () => {
      const image = document.querySelector('#portrait img:last-child');
      return image?.naturalWidth === 192 && image.src.includes('/imogen-small-');
    },
    null,
    { timeout: 7000 }
  );
  await pick('model');
  await page.locator('#roster.model.ready').waitFor();
  await pick('choose');
  await home();
  assert.equal(await saved(), 6);
  assert.equal(await page.locator('.cadet b').textContent(), 'Imogen Cardulo');
  assert.deepEqual(errors, []);
  console.log('PASS smaller portrait and model remain usable after a broken full portrait');
} finally {
  await close();
  local.server.close();
}
