/** Execute against a private production build, with no app test hooks or clock override. */
import { resolve } from 'node:path';

import { host } from '../../tools/browser.mjs';
import { Session } from './harness.mjs';
import { Controller, Keyboard, Touch } from './devices.mjs';
import { exercise, penalties } from './course.mjs';
import { menus } from './menu.mjs';
import { edgeCases } from './edges.mjs';

const local = process.env.URL ? { url: process.env.URL } : await host(resolve(process.env.SITE || 'dist'));
const cases = process.argv.slice(2);
if (!cases.length)
  for (const browser of ['chrome', 'webkit', 'firefox']) {
    for (const profile of ['keys', 'pad', 'touch']) {
      if (process.env.QA_PART === 'penalties' && profile === 'touch' && browser !== 'chrome') continue;
      cases.push(browser + '-' + profile);
    }
  }
try {
  for (const task of cases) {
    const [channel, profile] = task.split('-');
    const s = new Session(local.url, channel, profile);
    let error;
    try {
      await s.start();
      const Device = { keys: Keyboard, pad: Controller, touch: Touch }[profile];
      const dev = new Device(s);
      await dev.init?.();
      if (process.env.QA_PART === 'penalties') await penalties(s, dev);
      else if (process.env.QA_PART !== 'menu') await exercise(s, dev);
      if (!['course', 'penalties'].includes(process.env.QA_PART)) {
        await edgeCases(s, dev);
        await menus(s, dev);
      }
      await s.record('No browser errors or off-route fetches', async () => s.checkResources());
    } catch (e) {
      error = e;
      process.exitCode = 1;
    } finally {
      await s.finish(error);
    }
  }
} finally {
  local.server?.close();
}
