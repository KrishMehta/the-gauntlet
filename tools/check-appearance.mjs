/** Compare live views with the site's own Zurich clock fixed so that a real
 * text or layout change can be distinguished from the passage of time. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright';

import { referencesGame } from './game-paths.mjs';

const task = process.argv[2],
  baseline = process.argv[3];
assert.ok(task === 'before' || task === 'after' || (task === 'verify' && baseline));
const replay = task === 'verify';
const base = '.work/appearance/' + (replay ? 'replay/' : '');
const hashes = replay ? JSON.parse(readFileSync('.work/baseline/routes.json', 'utf8')) : null;
// Use the same deterministic image decoder for both pages when rechecking
// archived bytes. Chrome can otherwise resample WebP covers on different tiles.
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: replay ? ['--disable-accelerated-image-decode', '--disable-gpu-rasterization'] : []
});
const issues = [];
try {
  for (const stage of replay ? ['before', 'after'] : [task]) {
    const dir = base + stage;
    mkdirSync(dir, { recursive: true });
    for (const [name, width, height] of [
      ['desktop', 1440, 950],
      ['phone', 393, 852]
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        colorScheme: 'light',
        reducedMotion: 'reduce',
        deviceScaleFactor: 1,
        isMobile: name === 'phone',
        hasTouch: name === 'phone'
      });
      await page.clock.setFixedTime(new Date('2026-12-21T11:00:00Z'));
      page.on('request', r => {
        if (referencesGame(r.url())) issues.push('game request ' + r.url());
      });
      page.on('pageerror', e => issues.push(String(e)));
      const address = 'https://krishvmehta.com/';
      if (replay && stage === 'before') {
        await page.route(address + '**', async route => {
          const uri = new URL(route.request().url()).pathname;
          const reference = hashes[uri];
          if (!reference || reference.code !== 200) {
            issues.push('unrecorded request ' + uri);
            return route.abort();
          }
          const data = readFileSync(join(baseline, uri === '/' ? 'index.html' : uri));
          assert.equal(createHash('sha256').update(data).digest('hex'), reference.hash, uri);
          return route.fulfill({ status: 200, contentType: reference.mime, body: data });
        });
      }
      const response = await page.goto(address, { waitUntil: 'load', timeout: 90000 });
      assert.equal(response.status(), 200);
      assert.equal(response.request().redirectedFrom(), null);
      assert.equal(page.url(), address);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() =>
        Promise.all(
          [...document.images].map(i => {
            i.loading = 'eager';
            return i.decode().catch(() => {});
          })
        )
      );
      await page.waitForTimeout(350);
      const links = await page.evaluate(() => Array.from(document.links, l => [l.innerText, l.getAttribute('href')]));
      assert.ok(!referencesGame(JSON.stringify(links)));
      const view = await page.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled', fullPage: true });
      writeFileSync(dir + '/' + name + '.json', JSON.stringify(links, null, 2));
      if (stage === 'after') {
        if (!view.equals(readFileSync(base + 'before/' + name + '.png')))
          issues.push('Full screenshot differs on ' + name);
        assert.deepEqual(links, JSON.parse(readFileSync(base + 'before/' + name + '.json', 'utf8')));
      }
      console.log(
        stage,
        name,
        links.length,
        'links',
        await page.locator('time.clock').innerText(),
        createHash('sha256').update(view).digest('hex')
      );
      await page.close();
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(issues, []);
