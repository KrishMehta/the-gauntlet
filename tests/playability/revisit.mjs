/** Compare direct visits in one disposable browser profile. No request
 * interception, application state changes, storage writes or service workers. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { host, setup } from '../../tools/browser.mjs';

const local = process.env.URL ? null : await host(resolve(process.env.SITE || '../krishvmehta.com/dist'), true);
const target = process.env.URL || local.url;
const name = process.env.NAME || (local ? 'local-visit' : 'live-visit');
const { page, go, errors, close } = await setup({ url: target });
const results = [];
try {
  if (process.env.MBPS) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 120,
      downloadThroughput: +process.env.MBPS * 125000,
      uploadThroughput: 500000,
      connectionType: 'cellular4g'
    });
  }
  for (const visit of ['first', 'repeat', 'refresh']) {
    if (visit === 'refresh') {
      await page.reload({ timeout: 75000 });
      await page.locator('body[data-screen=home] #loader[hidden]').waitFor({ state: 'attached', timeout: 90000 });
      await page.evaluate(() => document.fonts.ready);
    } else await go();
    const ready = Math.round(await page.evaluate(() => performance.now()));
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(700);
    assert.equal(page.url(), target);
    const { assets, worker } = await page.evaluate(() => ({
      worker: navigator.serviceWorker?.controller?.scriptURL,
      assets: performance
        .getEntriesByType('resource')
        .filter(r => r.name.startsWith('http'))
        .map(r => ({
          path: new URL(r.name).pathname,
          transfer: r.transferSize,
          size: r.encodedBodySize,
          start: Math.round(r.startTime),
          end: Math.round(r.responseEnd)
        }))
    }));
    assert.ok(!worker);
    assert.ok(assets.every(a => a.path.startsWith('/assets/the-gauntlet/')));
    assert.ok(assets.every(a => !a.path.includes('/sounds/')));
    const versioned = assets.filter(a => /\/(?:build|packs)\//.test(a.path));
    const packs = assets.filter(a => a.path.includes('/packs/'));
    assert.ok(packs.length >= 10);
    const sum = a => a.reduce((n, m) => n + m.transfer, 0);
    const data = {
      visit,
      ready,
      assetCount: assets.length,
      transfer: sum(assets),
      versioned: versioned.length,
      versionedBytes: sum(versioned),
      packCount: packs.length,
      packBytes: sum(packs)
    };
    console.log(data);
    results.push({ ...data, assets });
    if (visit !== 'first' && sum(versioned))
      console.log(
        'Fetched',
        versioned.filter(a => a.transfer > 0)
      );
    if (visit === 'first') await page.goto('about:blank');
  }
  mkdirSync('.work/performance', { recursive: true });
  writeFileSync('.work/performance/' + name + '.json', JSON.stringify(results, null, 2));
  assert.deepEqual(errors, []);
  assert.ok(results[0].packBytes > 8000000);
  for (const entry of results.slice(1)) {
    assert.equal(entry.packCount, results[0].packCount);
    assert.equal(entry.versionedBytes, 0);
  }
  console.log('PASS first, repeat and refresh. All versioned content reused.');
} finally {
  await close();
  local?.server.close();
}
