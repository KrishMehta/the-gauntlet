// Example: OUT=.work/sgaeyl PARTS=face,fly,end node tools/drake.mjs Sgaeyl
import { mkdirSync } from 'node:fs';

import { createServer } from 'vite';
import { chromium } from 'playwright';

const { OUT = '.work/dragons/study', PARTS = 'face', TIMES = '10.6', LOW, AZ, EL, DIST, WIDTH, HEIGHT } = process.env;
const names = process.argv.slice(2);
if (!names.length)
  names.push(
    'Tairn',
    'Andarna',
    'Feirge',
    'Aotrom',
    'Sliseag',
    'Deigh',
    'Baide',
    'Cath',
    'Glane',
    'Cuir',
    'Sgaeyl',
    'Chradh'
  );
const number = v => (v === undefined ? undefined : Number(v));
const vite = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: Number(WIDTH) || 1280, height: Number(HEIGHT) || 800 } });
  page.on('pageerror', e => console.error(e));
  page.on('console', m => {
    if (m.type() === 'error') console.error(m.text());
  });
  await page.goto(vite.resolvedUrls.local[0] + 'tools/drake.html');
  await page.waitForFunction(() => !!window.view);
  mkdirSync(OUT, { recursive: true });
  if (process.env.CHECK) {
    const ratios = (process.env.RATIOS || '.462,1.33,1.778,2.16').split(',').map(Number);
    const check = await page.evaluate(
      args => window.sightlines(...args),
      [names, ratios, Number(process.env.CHECK), process.env.ORBIT === '1']
    );
    console.log(check);
    if (Object.keys(check.issues).length) process.exitCode = 1;
  } else
    for (const name of names)
      for (const part of PARTS.split(','))
        for (const t of TIMES.split(',').map(Number)) {
          const info = await page.evaluate(
            args => window.view(...args),
            [name, part, t, LOW === '1', number(AZ), number(EL), number(DIST)]
          );
          console.log(info);
          await page.screenshot({ path: OUT + '/' + name + '-' + part + '-' + t + '.jpg', quality: 96 });
        }
} finally {
  await browser?.close();
  await vite.close();
}
