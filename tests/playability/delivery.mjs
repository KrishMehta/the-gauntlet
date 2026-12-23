/** Compare two complete static website builds on the same simulated link.
 * The server is loopback only. The fresh profiles have neither local saves nor
 * cached responses. The test reads the rendered loader and browser timings.
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { host, setup } from '../../tools/browser.mjs';

const delay = Number(process.env.RTT || 120);
const mbps = Number(process.env.MBPS || 20);
const dest = '.work/performance';
mkdirSync(dest, { recursive: true });
const name = process.env.NAME || 'transfer';
const roots = process.argv.slice(2);
if (!roots.length) roots.push('../krishvmehta.com/dist');
for (const phone of [false, true]) {
  for (const [id, dir] of roots.entries()) {
    const local = await host(resolve(dir));
    const viewport = phone ? { width: 844, height: 390 } : { width: 1440, height: 900 };
    const { page, close, go, errors, shot } = await setup({
      channel: 'chrome',
      mobile: phone,
      url: local.url,
      viewport
    });
    const label = name + '-' + id + '-' + (phone ? 'mobile' : 'desktop');
    try {
      await page.addInitScript(phone => {
        if (phone) Object.defineProperty(navigator, 'hardwareConcurrency', { value: 6 });
        const points = (window.marks = []);
        const sample = () => {
          const bar = document.querySelector('#progress');
          if (!bar || document.querySelector('#loader[hidden]')) return;
          points.push([Math.round(performance.now()), Math.round(parseFloat(bar.style.width) || 0)]);
          requestAnimationFrame(sample);
        };
        addEventListener('DOMContentLoaded', sample);
      }, phone);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: delay,
        downloadThroughput: mbps * 125000,
        uploadThroughput: 500000,
        connectionType: 'cellular4g'
      });
      const first = go();
      await page.locator('#loader:not([hidden])').waitFor({ timeout: 15000 });
      await shot(label + '-loading', 2200);
      if (process.env.TIP) await shot(label + '-note', 2850);
      await first;
      const ready = await page.evaluate(() => performance.now());
      await page.waitForLoadState('networkidle', { timeout: 30000 });
      await page.waitForTimeout(700);
      const { points, resources } = await page.evaluate(() => ({
        points: window.marks,
        resources: performance
          .getEntriesByType('resource')
          .filter(r => r.name.startsWith('http'))
          .map(r => [new URL(r.name).pathname, Math.round(r.startTime), Math.round(r.responseEnd), r.encodedBodySize])
      }));
      const ticks = points.filter((p, i) => !i || p[1] !== points[i - 1][1]);
      const gaps = ticks.slice(1).map(([t], i) => t - ticks[i][0]);
      const http = resources.length;
      const bytes = resources.reduce((a, r) => a + r[3], 0);
      const data = {
        label,
        mbps,
        delay,
        ready: Math.round(ready),
        http,
        bytes,
        barUpdates: ticks.length,
        longestPause: Math.max(...gaps)
      };
      console.log(JSON.stringify(data));
      writeFileSync(dest + '/' + label + '.json', JSON.stringify({ ...data, ticks, resources }, null, 2));
      assert.deepEqual(errors, []);
      if (resources.some(([url]) => url.includes('/packs/'))) {
        assert.ok(ticks.every((t, i) => !i || t[1] >= ticks[i - 1][1]));
        assert.ok(ticks.length > 20);
        assert.ok(http <= 24);
        // A comparison can include a snapshot from before the URL change.
        const base = '/assets' + new URL(local.url).pathname + '/';
        assert.ok(resources.every(([url]) => url.startsWith(base)));
        assert.ok(resources.every(([url]) => !url.includes('/sounds/')));
      }
      await shot(label + '-home');
    } finally {
      await close();
      local.server.close();
    }
  }
}
