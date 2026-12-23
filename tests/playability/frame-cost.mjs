/** Per-interval GPU timings and geometry estimates for a built page.
 * Measurements bracket native WebGL2 calls in a test context only. The
 * ordinary-clock browser benchmark is realtime.mjs.
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';

import { setup } from '../../tools/browser.mjs';
import { plan } from '../../tools/route.ts';
import { click, codes, controlled } from '../../tools/run-course.mjs';

const dimensions = [
  [844, 390],
  [1280, 720],
  [1600, 900],
  [1920, 1080]
];
const { inputs, done } = plan({ mode: 'presentation' });
assert.ok(done);
const watches = [
  0, 105, 251, 476, 710, 905, 1202, 1460, 1625, 1876, 2173, 2420, 2680, 2766, 2969, 3215, 3518, 3838, 4066, 4361, 4501,
  4804, 5020, 5346, 5637, 5911, 5964, 6342, 6713, 6888, 7105, 7390
];
const step = async (page, n) => page.evaluate(t => window.stepFrames(t, 6), n);

const startProfile = async page => {
  await controlled(page);
  await page.addInitScript(() => {
    const api = WebGL2RenderingContext.prototype;
    let record;
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = api[name],
        instanced = name.includes('Instanced'),
        array = name.includes('Arrays');
      api[name] = function (...args) {
        if (record && args[0] === this.TRIANGLES) {
          record.calls++;
          const n = ((array ? args[2] : args[1]) * (instanced ? args.at(-1) : 1)) / 3;
          record.triangles += n;
          if (instanced) record.instances += n;
        }
        return original.apply(this, args);
      };
    }
    window.frameCost = async n => {
      const gl = document.getElementById('vista').getContext('webgl2');
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const pixel = new Uint8Array(4),
        sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const query = ext ? gl.createQuery() : null;
      sync();
      const start = performance.now();
      record = { calls: 0, triangles: 0, instances: 0 };
      if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      window.stepFrames(n * 2, 2);
      if (query) gl.endQuery(ext.TIME_ELAPSED_EXT);
      const js = (performance.now() - start) / n;
      sync();
      const total = (performance.now() - start) / n;
      let gpu;
      if (query) {
        for (let i = 0; i < 64 && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE); i++)
          await new Promise(r => setTimeout(r, 2));
        if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(ext.GPU_DISJOINT_EXT)) {
          gpu = gl.getQueryParameter(query, gl.QUERY_RESULT) / (1e6 * n);
        }
        gl.deleteQuery(query);
      }
      const result = Object.fromEntries(Object.entries(record).map(([k, v]) => [k, Math.round(v / n)]));
      record = null;
      const screen = document.body.dataset.screen;
      return {
        ...result,
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        js,
        total,
        gpu,
        screen,
        error: gl.getError()
      };
    };
  });
};

const measure = async q => {
  const [width, height] = dimensions[q];
  const { go, page, errors, close } = await setup({
    init: startProfile,
    viewport: { width, height },
    url: process.env.URL,
    mobile: q === 0
  });
  const hit = async a => {
    await page.waitForTimeout(310);
    await click(page, a);
  };
  const frames = [];
  try {
    await go();
    await hit('settings');
    await page.locator('[data-key=quality]').selectOption(String(q));
    await hit('back');
    await page.waitForTimeout(700);
    await page.evaluate(() => window.freeze());
    const title = await page.evaluate(() => window.frameCost(10));
    assert.equal(title.error, 0);
    await hit('presentation');
    let keys = [],
      prev = 0;
    const ticks = [...new Set([...inputs.map(i => i.tick), ...watches])].sort((a, b) => a - b);
    for (let i = 0; i < ticks.length; i++) {
      const t = ticks[i];
      if (t > prev) await step(page, t - prev);
      const event = inputs.find(e => e.tick === t);
      if (event) {
        for (const k of keys) if (!event.keys.includes(k)) await page.keyboard.up(codes[k]);
        for (const k of event.keys) if (!keys.includes(k)) await page.keyboard.down(codes[k]);
        keys = event.keys;
      }
      prev = t;
      if (!watches.includes(t)) continue;
      const n = Math.min(6, Math.floor(((ticks[i + 1] ?? t + 12) - t) / 2));
      if (!n) continue;
      const stats = await page.evaluate(n => window.frameCost(n), n);
      assert.equal(stats.error, 0);
      frames.push({ tick: t, n, ...stats });
      prev += 2 * n;
    }
    assert.equal(frames.at(-1).screen, 'results');
    assert.deepEqual(errors, []);
    mkdirSync('.work/performance', { recursive: true });
    writeFileSync(
      '.work/performance/' + (process.env.NAME || 'frame') + '-' + q + '.json',
      JSON.stringify({ q, width, height, title, frames }, null, 2)
    );
    const stats = {};
    for (const key of ['calls', 'triangles', 'width', 'js', 'total', 'gpu']) {
      const data = frames
        .map(f => f[key])
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      stats[key] = [0.5, 0.95, 1].map(p => +data[Math.floor(p * (data.length - 1))]?.toFixed(2));
    }
    console.log(q, width, height, 'median, p95 and peak', JSON.stringify(stats));
  } finally {
    await close();
  }
};

for (const q of process.argv.length > 2 ? process.argv.slice(2).map(Number) : [0, 1, 2, 3]) await measure(q);
