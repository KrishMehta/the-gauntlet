/** Time a cold menu and a first click on the ordinary browser clock. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';

import { setup } from '../../tools/browser.mjs';

const out = '.work/performance';
mkdirSync(out, { recursive: true });

async function measure(touch) {
  const { page, go, errors, close } = await setup({
    channel: process.env.CHANNEL || 'chrome',
    url: process.env.URL,
    mobile: touch,
    viewport: touch ? { width: 844, height: 390 } : { width: 1600, height: 900 },
    init: async p =>
      p.addInitScript(touch => {
        if (touch) Object.defineProperty(navigator, 'hardwareConcurrency', { value: 6 });
        const a = (window.timings = { frames: [], tasks: [], tap: 0, menu: 0 });
        if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
          new PerformanceObserver(list =>
            list.getEntries().forEach(e => a.tasks.push([e.startTime, e.duration]))
          ).observe({ entryTypes: ['longtask'] });
        }
        document.addEventListener(
          'pointerdown',
          () => {
            a.tap = performance.now();
          },
          { once: true, capture: true }
        );
        const frame = stamp => {
          const scene = document.body?.dataset.screen;
          const ready = !!document.querySelector('#loader[hidden]');
          if (!a.menu && ready) a.menu = performance.now();
          a.frames.push([performance.now(), scene, stamp, ready]);
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }, touch)
  });
  try {
    await go();
    const begin = page.locator('[data-act=begin]');
    if (touch) await begin.tap();
    else await begin.click();
    await page.waitForTimeout(2260);
    await page.keyboard.down('w');
    await page.waitForTimeout(980);
    await page.keyboard.up('w');
    const report = await page.evaluate(() => {
      const { frames, tasks, tap, menu } = window.timings;
      const first = frames.findIndex(a => a[1] === 'play');
      const play = frames.slice(first);
      const durations = play.slice(1).map((a, i) => a[0] - play[i][0]);
      const slow = durations.filter(n => n > 33.5);
      const posts = performance.getEntriesByType('resource');
      const bytes = posts.filter(r => r.startTime < tap).reduce((n, r) => n + r.encodedBodySize, 0);
      return {
        summary: {
          ready: Math.round(menu),
          tap: Math.round(tap),
          latency: Math.round(play[0][0] - tap),
          slow: slow.map(Math.round),
          fps: ((durations.length * 1000) / durations.reduce((a, b) => a + b, 0)).toFixed(2),
          bytes,
          tasks: tasks.filter(t => t[0] + t[1] > menu),
          width: document.getElementById('vista').width
        },
        frames,
        tasks,
        resources: posts.map(p => [p.name, Math.round(p.responseEnd), p.encodedBodySize])
      };
    });
    writeFileSync(
      out + '/' + (process.env.NAME || 'open') + '-' + (touch ? 'phone' : 'desktop') + '.json',
      JSON.stringify(report, null, 2)
    );
    assert.deepEqual(errors, []);
    console.log(touch ? 'phone' : 'desktop', JSON.stringify(report.summary));
  } finally {
    await close();
  }
}

await measure(false);
await measure(true);
