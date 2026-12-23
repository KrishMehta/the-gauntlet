/** Exercise the mixer and recorder through the real built game in a clean local profile. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

import { host, setup } from '../../tools/browser.mjs';
import { installSoundCapture } from '../../tools/sound/capture.mjs';

const local = await host(resolve(process.argv[2] ?? 'dist'));
let capture, browser;
try {
  browser = await setup({
    url: local.url,
    viewport: { width: 1280, height: 720 },
    init: async page => {
      capture = await installSoundCapture(page);
      await page.addInitScript(() => {
        const stats = (window.mixStats = { contexts: [], frames: [], screenChanges: [], actions: [] });
        const Audio = window.AudioContext;
        window.AudioContext = class extends Audio {
          constructor(options) {
            const now = performance.now();
            super(options);
            const obj = { created: now, cost: performance.now() - now, states: [] };
            this.addEventListener('statechange', () => obj.states.push({ t: performance.now(), s: this.state }));
            stats.contexts.push(obj);
          }
        };
        const seen = e =>
          stats.actions.push({ t: performance.now(), code: e.code ?? e.target.closest?.('[data-act]')?.dataset.act });
        window.addEventListener('pointerdown', seen, true);
        window.addEventListener('keydown', seen, true);
        let prev;
        function tick(t) {
          const screen = document.body?.dataset.screen;
          if (screen !== prev) stats.screenChanges.push({ screen, t: performance.now() });
          prev = screen;
          stats.frames.push({ t, screen });
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
    }
  });
  const { go, page, requests, errors } = browser;
  await go();
  const sounds = () => requests.filter(url => url.includes('/sounds/'));
  assert.equal(sounds().length, 0, 'audio before activation');
  const click = id =>
    page
      .locator('[data-act="' + id + '"]')
      .first()
      .click();
  const at = name => page.locator('body[data-screen="' + name + '"]').waitFor({ state: 'attached' });
  await click('settings');
  await at('settings');
  const out = resolve('tools/sound/cache/live.wav');
  await capture.start(out, { overwrite: true });
  await page.waitForTimeout(910);
  await click('back');
  await at('home');
  await page.waitForTimeout(650);
  await click('begin');
  await at('play');
  await page.keyboard.down('w');
  await page.waitForTimeout(750);
  await page.keyboard.up('w');
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(490);
    await page.keyboard.press('Escape');
    await at('paused');
    await page.waitForTimeout(610);
    await click('resume');
    await at('play');
  }
  await page.waitForTimeout(450);
  await page.keyboard.press('Space');
  await page.waitForTimeout(1300);
  const recording = await capture.stop();
  const stats = await page.evaluate(() => window.mixStats);
  const delays = [];
  for (const action of stats.actions.filter(a => a.code === 'resume' || a.code === 'begin' || a.code === 'settings')) {
    const next = stats.screenChanges.find(c => c.t > action.t);
    const f = stats.frames.find(v => v.t > action.t && v.screen === next?.screen);
    delays.push({
      name: action.code,
      screen: next?.screen,
      changeMs: next?.t - action.t,
      nextFrameMs: f?.t - action.t
    });
  }
  console.log('Audio contexts', JSON.stringify(stats.contexts));
  console.log('Delays from pointer down', delays);
  console.log('Audio requests', sounds().length, 'recorded', recording);
  assert.equal(stats.contexts.length, 1);
  assert.equal(sounds().length, 4);
  assert.ok(recording.durationMs > 4200);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  local.server.close();
}
