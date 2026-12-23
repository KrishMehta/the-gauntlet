/** Change served files while an existing session stays open. Local only.
 * Check late art requests, a real pre-update finish and the new saved unlock.
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';

import { host, setup } from '../../tools/browser.mjs';
import { click, controlled, replay } from '../../tools/run-course.mjs';
import { plan } from '../../tools/route.ts';

assert.ok(process.argv[2], 'Pass a clean build of a previous game release');
const old = await host(resolve(process.argv[2]));
const current = await host(resolve(process.env.SITE || '../krishvmehta.com/dist'));
const origin = new URL(current.url).origin;
const { page, go, close, errors, requests } = await setup({ url: old.url, init: controlled });
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('gauntlet.v1')));
const picker = () => click(page, 'riders');
try {
  await go();
  const first = await page.locator('.cadet b').textContent();
  const original = first === 'Aster Vale';
  if (!original) assert.equal(first, 'Violet Sorrengail');
  // Model an atomic switch of the hosting alias. The tab keeps its original
  // entry point and can only fetch new resources from the next release.
  const before = requests.length;
  await page.route(new URL(old.url).origin + '/**', async route => {
    const u = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: origin + u.pathname + u.search }) });
  });
  await picker();
  await click(page, 'rider-3');
  await click(page, 'choose');
  await page.locator('body[data-screen=home]').waitFor();
  assert.equal((await state()).settings.preset, 3);
  assert.ok(requests.slice(before).some(u => u.includes('/packs/rider-3-')));
  assert.equal(await page.locator('.cadet b').textContent(), original ? 'Oren Aras' : 'Sawyer Henrick');
  console.log('PASS pre-update tab equipped a previously unrequested rider after the switch');

  await page.evaluate(() => window.freeze());
  await click(page, 'begin');
  const { inputs, visits, done, r } = plan({ mode: 'practice' });
  assert.ok(done);
  await replay(page, inputs, visits.at(-1).tick + 24, [], () => {}, 6);
  const save = await state();
  assert.equal(save.stats.practice.best.time, r.total);
  assert.equal(save.stats.practice.best.splits.length, 5);
  // Save the already-earned bonus on a release with the eleven-rider picker.
  // On a six-rider release we can only save slot four before migration.
  if (!original) {
    await page.locator('body[data-screen=cinema]').waitFor({ timeout: 15000 });
    await click(page, 'skip');
    await page.locator('body[data-screen=results]').waitFor();
    await click(page, 'home');
    await picker();
    await click(page, 'rider-10');
    await click(page, 'choose');
    await page.locator('body[data-screen=home]').waitFor();
    assert.equal((await state()).settings.preset, 10);
  }
  await page.reload();
  await page.locator('body[data-screen=home] #loader[hidden]').waitFor({ state: 'attached', timeout: 45000 });
  assert.equal(await page.locator('.cadet b').textContent(), original ? 'Sawyer Henrick' : 'Liam Mairi');
  assert.deepEqual((await state()).stats, save.stats);
  await picker();
  await click(page, 'rider-10');
  assert.equal(await page.locator('#honor').isVisible(), false);
  assert.ok(await page.locator('[data-act=choose]').isEnabled());
  await click(page, 'choose');
  await page.locator('body[data-screen=home]').waitFor();
  assert.equal(await page.locator('.cadet b').textContent(), 'Liam Mairi');
  assert.deepEqual(errors, []);
  console.log('PASS earlier Practice completion, scores and slot survived reload. Liam available immediately.');
} finally {
  await close();
  old.server.close();
  current.server.close();
}
