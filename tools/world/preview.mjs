import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { createServer } from 'vite';
import { chromium, firefox, webkit } from 'playwright';

const path = fileURLToPath(new URL('./.work/', import.meta.url));
mkdirSync(path, { recursive: true });
const options = process.argv.slice(2);
const option = (name, fallback) => options.find(arg => arg.startsWith('--' + name + '='))?.split('=')[1] || fallback;
const views = options.filter(arg => !arg.startsWith('--')).map(arg => arg.split(',').map(Number));
const quality = Number(option('quality', process.env.Q || 2));
const name = option('browser', 'chrome');
const engine = { chrome: chromium, chromium, firefox, webkit }[name];
if (!engine) throw new Error('Expected chrome, chromium, firefox or webkit');
if (![0, 1, 2, 3].includes(quality)) throw new Error('Expected quality 0, 1, 2 or 3');
if (!views.length) views.push([24, 0], [95, 0], [185, 0], [275, 0], [43, -29], [38, -11, 23]);
const server = await createServer({ server: { host: '127.0.0.1', port: 5943, hmr: false }, logLevel: 'warn' });
try {
  await server.listen();
  const browser = await engine.launch({ channel: name === 'chrome' ? name : undefined, headless: true });
  try {
    const w = Number(option('size', process.env.SIZE || 1600));
    const h = Number(option('height', Math.round((w * 9) / 16)));
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const failures = [];
    page.on('pageerror', error => {
      failures.push(error.message);
      console.error(error.stack);
    });
    page.on('console', message => {
      if (message.type() === 'error') failures.push(message.text());
      console.log(message.type(), message.text());
    });
    page.on('response', r => {
      if (r.status() >= 400) failures.push(r.status() + ' ' + r.url());
    });
    const host = server.resolvedUrls.local[0].replace(/\/$/, '');
    await page.goto(host + '/tools/world/inspect.html?q=' + quality);
    console.log(name, browser.version(), w, h, 'quality', quality);
    await page.waitForFunction(() => typeof window.view === 'function', null, { timeout: 25000 });
    console.log(
      await page.evaluate(() => {
        const gl = window.renderer.getContext();
        const ext = navigator.userAgent.includes('Firefox/') ? null : gl.getExtension('WEBGL_debug_renderer_info');
        return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
      })
    );
    for (const args of views) {
      const stats = await page.evaluate(a => window.view(a), args);
      const prefix = option('prefix', 'view');
      if (!/^[A-Za-z0-9-]+$/.test(prefix)) throw new Error('Invalid image prefix');
      const output = path + prefix + '-' + args.join('_') + '.png';
      await page.screenshot({ path: output });
      console.log(output.split('/').at(-1), stats.calls, stats.triangles);
    }
    if (options.includes('--check')) {
      const measurements = await page.evaluate(async quality => {
        const gl = window.renderer.getContext();
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const draw = i => window.view([i * 2.5, -5 - 12 * Math.sin(i * 0.13), 55, 0, 3, -8, i / 60]);
        const samples = [],
          calls = [],
          tris = [];
        for (let i = 0; i < 12; i++) draw(i * 12);
        gl.finish();
        let previous = await frame();
        for (let i = 0; i < 144; i++) {
          const result = draw(i);
          calls.push(result.calls);
          tris.push(result.triangles);
          const current = await frame();
          samples.push(current - previous);
          previous = current;
        }
        const mean = data => data.reduce((a, b) => a + b, 0) / data.length;
        const pct = (data, p) => data.slice().sort((a, b) => a - b)[Math.floor(data.length * p)];
        const report = {
          fps: 1000 / mean(samples),
          medianMs: pct(samples, 0.5),
          p95Ms: pct(samples, 0.95),
          calls: [Math.min(...calls), Math.round(mean(calls)), Math.max(...calls)],
          tris: [Math.min(...tris), Math.round(mean(tris)), Math.max(...tris)]
        };
        const levels = [];
        for (const q of [quality, 0, 1, 2, 3, quality]) {
          window.world.setQuality(q);
          for (let i = 0; i < 8; i++) draw(i * 18);
          await frame();
          levels.push({ q, ...window.renderer.info.memory });
          if (gl.getError() !== gl.NO_ERROR) throw new Error('WebGL error switching quality');
        }
        window.world.dispose();
        draw(5);
        const final = { ...window.renderer.info.memory };
        if (window.renderer.info.render.calls || final.geometries || final.textures) {
          throw new Error('World resources still allocated ' + JSON.stringify(final));
        }
        return { report, levels, final };
      }, quality);
      console.log(JSON.stringify(measurements));
    }
    if (failures.length) throw new Error(failures.join('\n'));
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
