import { setup } from './browser.mjs';

const [prefix = 'initial', width = 1440, height = 900, ...commands] = process.argv.slice(2);
const { go, page, shot, errors, requests, close } = await setup({
  viewport: { width: +width, height: +height },
  mobile: !!process.env.TOUCH,
  url: process.env.URL
});
try {
  await go();
  for (const s of commands.length
    ? commands
    : ['+home', 'riders', '+riders', 'back', 'settings', '+settings', 'back', 'begin', '+start']) {
    const [k, v] = s.split(':');
    if (k.startsWith('+')) await shot(prefix + '-' + k.slice(1), Number(v || 540));
    else if (k === 'down') await page.keyboard.down(v);
    else if (k === 'up') await page.keyboard.up(v);
    else if (k === 'press') await page.keyboard.press(v);
    else if (k === 'wait') await page.waitForTimeout(Number(v));
    else if (k === 'frames')
      console.log(
        'Frames',
        await page.evaluate(async n => {
          const ts = [];
          for (let i = 0; i < n; i++) ts.push(await new Promise(r => requestAnimationFrame(r)));
          const intervals = ts
            .slice(1)
            .map((t, i) => t - ts[i])
            .sort((a, b) => a - b);
          return {
            fps: Math.round((1000 * (n - 1)) / (ts.at(-1) - ts[0])),
            median: intervals[Math.floor(n * 0.5)],
            p95: intervals[Math.floor(n * 0.95)]
          };
        }, Number(v))
      );
    else {
      const item = page.locator('[data-act="' + k + '"]');
      if (process.env.TOUCH) await item.tap({ timeout: 2500 });
      else await item.click({ timeout: 2500 });
    }
  }
  console.log(
    'Checks',
    errors.length,
    'errors',
    requests.length,
    'requests',
    await page.locator('body').getAttribute('data-screen')
  );
} finally {
  await close();
}
