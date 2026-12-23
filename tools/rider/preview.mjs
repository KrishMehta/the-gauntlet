import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { createServer } from 'vite';
import { chromium } from 'playwright';

const base = fileURLToPath(new URL('.work/', import.meta.url));
mkdirSync(base, { recursive: true });
const server = await createServer({
  server: { host: '127.0.0.1', port: 5958, hmr: false },
  logLevel: 'warn',
  cacheDir: 'tools/rider/.work/cache'
});
const opts = new URLSearchParams(process.env.OPTIONS || '');
const shots = process.argv.slice(2);
try {
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: +(process.env.W || 900), height: +(process.env.H || 1190) }
    });
    page.on('pageerror', e => console.error(e.stack));
    page.on('console', m => console.log(m.type(), m.text()));
    page.on('response', r => {
      if (r.status() >= 400) console.log(r.status(), r.url());
    });
    const host = server.resolvedUrls.local[0].replace(/\/$/, '');
    await page.goto(host + '/tools/rider/studio.html?' + opts);
    await page.waitForFunction(() => typeof window.render === 'function', null, { timeout: 12000 });
    for (const preset of (process.env.PRESETS || '').split(',')) {
      if (preset) await page.evaluate(i => window.select(i), Number(preset));
      for (const shot of shots.length ? shots : ['0', '180', '90']) {
        const [angle, depth, height, tilt, offset, state, phase, ghost, progress] = shot.split(',');
        const options = {
          angle: +angle,
          depth: depth ? +depth : undefined,
          height: height ? +height : undefined,
          tilt: tilt ? +tilt : undefined,
          offset: offset ? +offset : undefined,
          state,
          phase: phase ? +phase : undefined,
          ghost: !!ghost,
          progress: progress ? +progress : undefined
        };
        const stats = await page.evaluate(o => window.render(o), options);
        const file =
          base + (process.env.PREFIX || 'view-') + (preset ? preset + '-' : '') + shot.replaceAll(',', '_') + '.png';
        await page.screenshot({ path: file });
        console.log(file, stats);
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
