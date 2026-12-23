import { mkdirSync } from 'node:fs';

import { createServer } from 'vite';
import { chromium } from 'playwright';

const path = '.work/views';
mkdirSync(path, { recursive: true });
const size = Number(process.env.WIDTH || 1440);
const height = Number(process.env.HEIGHT || Math.round((size * 9) / 16));
const server = await createServer({ server: { port: 5999, host: '127.0.0.1', hmr: false }, logLevel: 'warn' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: size, height } });
  page.on('console', m => console.log(m.type(), m.text().slice(0, 1200)));
  page.on('pageerror', e => console.log(e.stack));
  page.on('response', r => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  await page.goto(server.resolvedUrls.local[0] + 'tools/inspect.html');
  await page.waitForFunction(() => !!window.view, undefined, { timeout: 15000 });
  const views = process.argv.slice(2);
  if (!views.length)
    views.push(
      'start:0,2.8,5.2,0,-11',
      'vista:-1,2,5,23,-2,50',
      'log:.1,2.38,-2,0,-11',
      'steps:0,3.9,-11,0,-8',
      'drum:0,5.6,-26,0,-12,58,6.36',
      'drop:0,6,-17,63,-42'
    );
  for (const item of views) {
    const [name, parameters] = item.split(':');
    const stat = await page.evaluate(v => window.view(v), parameters.split(',').map(Number));
    console.log(name, stat.calls, stat.triangles, stat.textures);
    await page.screenshot({ path: path + '/' + name + '.jpg', quality: 95 });
  }
} finally {
  await browser.close();
  await server.close();
}
