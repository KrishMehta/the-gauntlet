/** Smoke test using a separate, ephemeral Safari Driver session if already enabled.
 * This script never changes Safari's Develop settings or interacts with other tabs.
 */
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

import { host } from '../../tools/browser.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));
const server = createServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const { port } = server.address();
server.close();
const origin = 'http://127.0.0.1:' + port;
const driver = spawn('safaridriver', ['-p', String(port)], { stdio: 'inherit' });
const site = process.env.URL ? null : await host(process.env.SITE ? resolve(process.env.SITE) : undefined);
const url = process.env.URL || site.url;

const call = async (path, data, verb = data ? 'POST' : 'GET') => {
  const raw = await fetch(origin + path, {
    method: verb,
    body: data && JSON.stringify(data),
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(26000)
  });
  const { value } = await raw.json();
  if (value?.error) throw Error(value.error + ' ' + value.message);
  return value;
};

let session;
try {
  for (let i = 0; i < 25; ++i) {
    try {
      await call('/status');
      break;
    } catch {
      await delay(200);
    }
  }
  const value = await call('/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
  session = '/session/' + value.sessionId;
  console.log('Safari', value.capabilities.browserVersion);
  const evaluate = (script, ...args) => call(session + '/execute/sync', { script, args });
  const shot = async label => {
    const data = await call(session + '/screenshot');
    mkdirSync('.work/views', { recursive: true });
    writeFileSync('.work/views/safari-' + label + '.png', Buffer.from(data, 'base64'));
  };
  const click = async key => {
    const element = await call(session + '/element', { using: 'css selector', value: '[data-act="' + key + '"]' });
    await call(session + '/element/' + Object.values(element)[0] + '/click', {});
    await delay(530);
  };
  const state = () => evaluate('return document.body.dataset.screen');
  const ready = async () => {
    for (let i = 0; i < 150; ++i) {
      if (await evaluate("return document.body.dataset.screen==='home'&&document.getElementById('loader').hidden"))
        return;
      if (await evaluate("return !!document.querySelector('#load-state button')"))
        throw Error(await evaluate("return document.getElementById('load-state').textContent"));
      await delay(225);
    }
    throw Error('Menu timed out');
  };
  await call(session + '/url', { url });
  await ready();
  assert.equal(await call(session + '/url'), url);
  await shot('title');
  await click('begin');
  assert.equal(await state(), 'play');
  await call(session + '/actions', {
    actions: [
      {
        type: 'key',
        id: 'keyboard',
        actions: [
          { type: 'keyDown', value: '\ue008' },
          { type: 'keyDown', value: 'w' },
          { type: 'pause', duration: 1420 },
          { type: 'keyUp', value: 'w' },
          { type: 'keyUp', value: '\ue008' }
        ]
      }
    ]
  });
  await delay(350);
  await shot('granite');
  assert.equal(await evaluate("return document.getElementById('obstacle').textContent"), 'Granite Pillars');
  await call(session + '/refresh', {});
  await ready();
  assert.equal(await call(session + '/url'), url);
  assert.ok(await evaluate("return JSON.parse(localStorage.getItem('gauntlet.v1')).unlocked>=1"));
  console.log('PASS Safari menu, real key input, log, progress and refresh');
} finally {
  if (session) await call(session, null, 'DELETE').catch(() => {});
  driver.kill();
  site?.server.close();
}
