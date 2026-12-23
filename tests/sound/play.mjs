/** Launch an isolated local browser, exercise actual decoding and meter both output channels. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

import { createServer } from 'vite';

const playwright = await import('playwright');
const selection = process.argv.slice(2);
const browsers = selection.length ? selection : ['chromium', 'webkit', 'firefox'];
const server = await createServer({
  cacheDir: resolve('tools/sound/cache/vite'),
  server: { host: '127.0.0.1', port: 5274, hmr: false, watch: null },
  optimizeDeps: { entries: ['tools/sound/index.html'] },
  logLevel: 'error'
});
await server.listen();
const url = server.resolvedUrls.local[0] + 'tools/sound/index.html';
const results = [];
for (const name of browsers) {
  let browser;
  let page;
  let failures = [];
  const fetches = [];
  try {
    console.log('Opening audio stage in ' + name);
    const touch = name.endsWith('-touch');
    const compact = name.endsWith('-compact');
    const browserName = name.replace(/-(touch|compact)$/, '');
    const engine = browserName === 'chrome' ? 'chromium' : browserName;
    browser = await playwright[engine].launch({
      executablePath: process.env['PW_' + browserName.toUpperCase()],
      channel: browserName === 'chrome' ? 'chrome' : undefined,
      args: engine === 'chromium' ? ['--autoplay-policy=user-gesture-required'] : undefined,
      headless: true,
      timeout: 15000
    });
    page = await browser.newPage(
      touch ? { isMobile: true, hasTouch: true, viewport: { width: 844, height: 390 } } : {}
    );
    page.on('pageerror', e => failures.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error' || (m.type() === 'warning' && /AudioContext|autoplay/i.test(m.text())))
        failures.push(m.text());
    });
    page.on('response', res => {
      if (!res.url().includes('.mp3')) return;
      fetches.push([res.status(), new URL(res.url()).pathname]);
    });
    const until = async (predicate, args = null, timeout = 10000) => page.waitForFunction(predicate, args, { timeout });
    const status = () => page.evaluate(() => lab.status());
    const set = patch => page.evaluate(p => Object.assign(lab.frame, p).mode, patch);
    const mix = patch => page.evaluate(p => lab.sound.setVolumes(p), patch);
    const sound = (key, point) => page.evaluate(([k, p]) => lab.sound.cue(k, p), [key, point]);
    const quiet = async () => {
      await page.waitForTimeout(550);
      const state = await status();
      assert.ok(Math.max(...state.stereo) < 0.0001, 'output was not silent');
    };
    const audible = async () => until(() => Math.min(...lab.read()) > 0.002);
    if (compact) await page.addInitScript(() => Object.defineProperty(navigator, 'deviceMemory', { value: 2 }));
    await page.goto(url + (compact ? '?muted' : ''));
    await until(() => window.lab && (!lab.sound.prepared || lab.status().prepared === 'suspended'));
    assert.equal((await status()).state, 'locked');
    assert.equal(fetches.length, 0);
    if (compact) {
      assert.equal((await status()).prepared, undefined);
      await page.click('#enable');
      assert.equal((await status()).state, 'locked');
      assert.equal(fetches.length, 0);
      await page.evaluate(() =>
        document.addEventListener('click', () => lab.sound.setVolumes({ muted: false }), { once: true })
      );
      await page.click('#enable');
      await until(() => lab.sound.ctx?.state === 'running');
      await page.evaluate(() => {
        lab.openTimings.length = 0;
      });
    }
    if (touch) await page.tap('#enable');
    else await page.click('#enable');
    await until(() => lab.sound.assets.size === 3 && lab.sound.ctx.state === 'running');
    await audible();
    const title = await status();
    const startDetails = await page.evaluate(() => {
      const f = lab.sound.assets.get('foley');
      return {
        prepareMs: lab.status().prepCost,
        clickMs: lab.openTimings[0].cost,
        firstOutputMs: lab.firstOutput - lab.openTimings[0].now,
        firstCueOffset: f.getChannelData(0).findIndex(v => Math.abs(v) > 0.012) / f.sampleRate - lab.sound.spriteLead
      };
    });
    console.log(name, startDetails);
    assert.ok(Math.abs(startDetails.firstCueOffset - 0.08) < 0.002);
    assert.deepEqual(Object.keys(title.assets).sort(), ['foley', 'high-court', 'pass']);
    await mix({ muted: true });
    await quiet();
    await mix({ muted: false, music: 0, ambience: 0, effects: 1 });
    await quiet();
    // A localized stationary source should travel across the listener when
    // the camera turns. Record the direct channel energy on either flank.
    await sound('chain', { x: 5, y: 0, z: 0 });
    await page.waitForTimeout(165);
    const right = (await status()).stereo;
    assert.ok(right[1] > right[0] * 1.85 && right[1] > 0.003, 'right pan');
    await page.waitForTimeout(810);
    await page.evaluate(() => {
      lab.camera.rotation.y = Math.PI;
    });
    await sound('chain', { x: 5, y: 0, z: 0 });
    await page.waitForTimeout(165);
    const left = (await status()).stereo;
    assert.ok(left[0] > left[1] * 1.85 && left[0] > 0.003, 'left pan');
    await mix({ effects: 0, music: 0.7 });
    await audible();
    await mix({ music: 0, ambience: 0.7 });
    await audible();
    await mix({ ambience: 0 });
    await quiet();
    await mix({ music: 0.67, ambience: 0.89, effects: 0.88 });
    await set({ mode: 'play', surface: 'wood', speed: 4.56, wheel: { x: 2, y: 2, z: -2 } });
    await until(
      () => lab.sound.assets.size === 4 && lab.status().levels.pulse > 0.025 && lab.status().levels.wheel > 0.01
    );
    const start = await status();
    for (const surface of ['stone', 'gravel', 'iron', 'wood', 'grass', 'rope', 'air']) {
      await set({ surface, speed: 5.7 });
      await page.waitForTimeout(295);
    }
    await set({ ascent: 4, speed: 7.3, stamina: 0.3, grip: 0.38, swinging: true, danger: 0.77, wind: 0.41 });
    await until(() => lab.sound.assets.size === 5 && lab.status().levels.pulse > 0.38);
    const high = await status();
    assert.ok(high.levels.pulse > start.levels.pulse);
    for (const role of ['high-court', 'iron']) {
      assert.ok(Math.abs(high.assets[role][0] - 96) < 0.1);
      assert.equal(high.assets[role][1], 2);
    }
    const memory = Object.values(high.assets).reduce((sum, [seconds, ch, rate]) => sum + seconds * ch * rate * 4, 0);
    if (compact) assert.ok(memory < 52000000);
    for (const key of [
      'jump',
      'land',
      'grab',
      'pull',
      'rope',
      'release',
      'drop',
      'slide',
      'scrape',
      'chain',
      'creak',
      'gravel',
      'wing',
      'roar',
      'dagger',
      'impact',
      'wind',
      'thunder',
      'split',
      'checkpoint',
      'hover',
      'select',
      'back',
      'start',
      'step'
    ]) {
      await sound(key);
      await page.waitForTimeout(50);
    }
    await set({ mode: 'fall', vertical: -18, swinging: false });
    await page.waitForTimeout(370);
    await sound('dead');
    await set({ mode: 'fail' });
    await page.waitForTimeout(240);
    await sound('restart');
    await set({ mode: 'pause' });
    await until(() => lab.status().levels.pulse < 0.02 && lab.status().levels.wheel < 0.01);
    await set({ mode: 'play', ascent: 5, speed: 2, vertical: 0, surface: 'grass' });
    await set({ mode: 'finish' });
    await until(() => !!lab.sound.finale);
    await sound('finish');
    await until(() => lab.status().levels.theme < 0.002 && lab.status().levels.pulse < 0.002);
    await audible();
    await set({ mode: 'complete' });
    await page.waitForTimeout(500);
    await set({ mode: 'menu' });
    await until(() => lab.status().levels.theme > 0.51 && lab.status().levels.finale === null);
    await mix({ master: 0 });
    await quiet();
    await page.evaluate(() => {
      lab.sound.dispose();
      lab.sound.dispose();
    });
    assert.equal((await status()).voices, 0);
    assert.equal(fetches.length, 5);
    for (const [code, path] of fetches) {
      assert.equal(code, 200);
      assert.ok(path.startsWith('/the-gauntlet/sounds/'));
    }
    assert.deepEqual(failures, []);
    const row = {
      name,
      version: browser.version(),
      assets: high.assets,
      right,
      left,
      memoryMB: Math.round(memory / 100000) / 10
    };
    results.push(row);
    console.log(JSON.stringify(row));
  } catch (e) {
    console.error(name, e.message, failures);
    if (page)
      console.error(
        await Promise.race([
          page.evaluate(() => window.lab?.status()).catch(() => null),
          new Promise(r => setTimeout(() => r(null), 2000))
        ])
      );
    process.exitCode = 1;
  } finally {
    await browser?.close();
  }
}
await server.close();
assert.equal(results.length, browsers.length);
