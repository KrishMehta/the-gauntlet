/** Compare public routes and asset bodies against the site's checked-out distribution. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright';

import { game, legacy, referencesGame } from './game-paths.mjs';

const [stage, root] = process.argv.slice(2);
if (!['baseline', 'post', 'check'].includes(stage) || !root)
  throw Error('Pass baseline, post or check and a reference site dist directory');
const folder = '.work/' + stage;
mkdirSync(folder, { recursive: true });
const origin = 'https://krishvmehta.com';
const hash = d => createHash('sha256').update(d).digest('hex');
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile())
  .map(f => path.relative(root, path.join(f.parentPath, f.name)))
  .filter(n => !referencesGame(n) && !n.includes('.DS_Store'))
  .sort();
let checks = {};
const uris = new Map(files.map(f => ['/' + f.replace(/^(index)\.html$/, '').replace(/\.html$/, ''), f]));
for (const u of [
  '/credits.html',
  '/sibbork.html',
  '/index.html',
  '/sibbork?layer=forest',
  '/missing-gauntlet-baseline-404',
  game.route,
  legacy.route
])
  uris.set(u, null);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 950 },
    colorScheme: 'light',
    reducedMotion: 'reduce'
  });
  const page = await ctx.newPage();
  console.log(
    await page.evaluate(() => {
      const g = document.createElement('canvas').getContext('webgl2');
      return g?.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    })
  );
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  for (const [url, key] of [
    ['/', 'homepage'],
    ['/sibbork', 'sibbork'],
    ['/credits', 'credits']
  ]) {
    const requests = [];
    const count = r => requests.push(new URL(r.url()).pathname);
    page.on('request', count);
    const res = await page.goto(origin + url, { waitUntil: 'networkidle' });
    assert.equal(res.status(), 200);
    await page.evaluate(() => document.fonts.ready);
    for (const { slug } of [game, legacy])
      assert.ok(!(await page.locator(`[href*="${slug}"],[src*="${slug}"]`).count()));
    assert.ok(!requests.some(referencesGame));
    await page.screenshot({ path: folder + '/' + key + '.png' });
    page.off('request', count);
  }
  const queue = Array.from(uris);
  async function check() {
    while (queue.length) {
      const [u, file] = queue.shift();
      const res = await ctx.request.get(origin + u, { maxRedirects: 0, failOnStatusCode: false });
      const h = res.headers(),
        d = await res.body();
      checks[u] = {
        code: res.status(),
        redirect: h.location || '',
        index: h['x-robots-tag'] || '',
        mime: h['content-type'],
        hash: res.status() === 200 ? hash(d) : null
      };
      if (file) {
        const local = hash(readFileSync(path.join(root, file)));
        if (local !== hash(d)) errors.push(u + ' body differs from reference build');
      }
      if (u === legacy.route && stage === 'post') {
        assert.equal(res.status(), 308);
        assert.equal(new URL(h.location, origin).href, origin + game.route);
      }
      if (u === game.route && stage === 'post') {
        assert.equal(res.status(), 200);
        for (const k of ['noindex', 'nofollow', 'noarchive'])
          assert.ok(h['x-robots-tag'].includes(k) && d.toString().includes(k));
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, check));
  const sorted = Object.fromEntries(Object.entries(checks).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(folder + '/routes.json', JSON.stringify(sorted, null, 2));
  if (stage !== 'baseline') {
    const before = JSON.parse(readFileSync('.work/baseline/routes.json', 'utf8'));
    for (const u of Object.keys(before))
      if (u !== game.route && u !== legacy.route && JSON.stringify(before[u]) !== JSON.stringify(checks[u]))
        errors.push(u + ' changed since baseline');
  }
  console.log(
    'Checked',
    Object.keys(checks).length,
    'routes including',
    files.length,
    'static files',
    checks[game.route],
    errors
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
