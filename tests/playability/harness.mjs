/** The built page uses its own clock unless a test supplies a frame scheduler. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { setup } from '../../tools/browser.mjs';

export const visibleButtons = () =>
  Array.from(document.querySelectorAll('#screen button:not(:disabled), #screen input, #screen select'))
    .filter(e => e.offsetWidth)
    .map(e => ({
      key: e.dataset.act ?? e.dataset.key,
      active: e.classList.contains('active'),
      focused: e === document.activeElement
    }));

export class Session {
  constructor(url, channel, profile) {
    this.url = url;
    this.channel = channel;
    this.profile = profile;
    this.name = channel + '-' + profile;
    const suite = ['menu', 'course', 'penalties'].includes(process.env.QA_PART) ? process.env.QA_PART : '';
    this.dir = resolve('tests/playability/output', suite, this.name);
    this.log = [];
  }

  async start(init) {
    await mkdir(this.dir, { recursive: true });
    const mobile = this.profile === 'touch';
    const viewport = mobile ? { width: 844, height: 390 } : { width: 1152, height: 720 };
    this.session = await setup({ url: this.url, channel: this.channel, viewport, mobile, init });
    this.page = this.session.page;
    this.page.setDefaultTimeout(11000);
    this.version = this.session.browser.version();
    await this.open();
    this.entry = await this.page.locator('script[type=module]').getAttribute('src');
  }

  async open() {
    await Promise.race([
      this.session.go(),
      this.page
        .locator('#load-state button')
        .waitFor({ state: 'visible', timeout: 31000 })
        .then(async () => {
          throw new Error(await this.text('#load-state'));
        })
    ]);
    await this.screen('home');
    assert.equal(this.page.url(), this.url);
  }

  async record(name, action) {
    const t = performance.now();
    try {
      const value = await action();
      const ms = Math.round(performance.now() - t);
      this.log.push({ name, ms, value });
      console.log('PASS', this.name, name, ms + 'ms', value ? JSON.stringify(value) : '');
    } catch (error) {
      this.log.push({ name, error: error.message });
      throw error;
    }
  }

  async status() {
    return this.page.evaluate(() => {
      const text = selector => document.querySelector(selector)?.textContent?.trim();
      return {
        page: document.body.dataset.screen,
        device: document.body.dataset.input,
        current: text('#screen .active'),
        mode: text('#screen small'),
        timer: text('#timer'),
        penalty: text('#penalty'),
        obstacle: text('#obstacle'),
        hint: text('#hint'),
        notice: text('#notice.visible'),
        loader: text('#loader:not([hidden])')
      };
    });
  }

  async finish(error) {
    const state = await this.status().catch(() => null);
    if (error) {
      console.error('FAIL', this.name, error.stack, JSON.stringify(state));
      await this.photo('failure').catch(() => {});
    }
    const report = {
      name: this.name,
      version: this.version,
      entry: this.entry,
      tests: this.log,
      errors: this.session?.errors,
      failure: error?.message,
      state
    };
    await this.session?.close();
    await writeFile(resolve(this.dir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  }

  async frames(n = 2) {
    await this.page.evaluate(
      n =>
        new Promise(resolve => {
          const next = () => (--n === 0 ? resolve() : requestAnimationFrame(next));
          requestAnimationFrame(next);
        }),
      n
    );
  }

  field(name) {
    return this.page.locator('[data-key="' + name + '"]');
  }

  action(name) {
    return this.page.locator('[data-act="' + name + '"]');
  }

  touch(code) {
    return this.page.locator('.touch[data-code="' + code + '"]');
  }

  text(selector) {
    return this.page.locator(selector).textContent();
  }

  visible(selector) {
    return this.page.locator(selector).waitFor({ state: 'visible' });
  }

  screen(which) {
    return this.page.locator('body[data-screen="' + which + '"]').waitFor({ state: 'attached' });
  }

  buttons() {
    return this.page.evaluate(visibleButtons);
  }

  keys(key) {
    return this.page.keyboard.press(key);
  }

  async match(selector, pattern, timeout = 10000) {
    await this.page.waitForFunction(
      ({ selector, pattern }) => {
        const node = document.querySelector(selector);
        return node && new RegExp(pattern, 'i').test(node.textContent);
      },
      { selector, pattern: pattern.source ?? pattern },
      { timeout }
    );
  }

  async staminaBelow(value) {
    await this.page.waitForFunction(limit => {
      const lungs = document.querySelector('#lungs');
      return Number(lungs?.style.getPropertyValue('--bar') || 1) < limit;
    }, value);
  }

  async photo(label) {
    if (label !== 'failure')
      await this.page.evaluate(async () => {
        const entrances = document
          .getAnimations()
          .filter(a => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime));
        await Promise.all(entrances.map(a => a.finished.catch(() => {})));
      });
    return this.page.screenshot({ path: resolve(this.dir, label + '.jpg'), type: 'jpeg', quality: 91, timeout: 10000 });
  }

  async view(label) {
    // Compare the central scene, excluding timer and prompts. The detached
    // image and canvas only read a screenshot of what the player sees.
    const jpg = await this.photo(label);
    return this.page.evaluate(async data => {
      const image = new Image();
      image.src = 'data:image/jpeg;base64,' + data;
      await image.decode();
      const c = document.createElement('canvas');
      c.width = 42;
      c.height = 20;
      const ctx = c.getContext('2d');
      const w = image.naturalWidth,
        h = image.naturalHeight;
      ctx.drawImage(image, w * 0.29, h * 0.17, w * 0.42, h * 0.61, 0, 0, c.width, c.height);
      const a = ctx.getImageData(0, 0, c.width, c.height).data;
      const gray = [];
      for (let i = 0; i < a.length; i += 4) gray.push((a[i] + a[i + 1] + a[i + 2]) / 3);
      return gray;
    }, jpg.toString('base64'));
  }

  async checkCamera(dev) {
    const delta = (a, b) => Math.round((10 * a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0)) / a.length) / 10;
    await this.page.waitForTimeout(650);
    const base = await this.view('course');
    await dev.look();
    await this.page.waitForTimeout(380);
    const side = await this.view('look');
    await dev.center();
    await this.page.waitForTimeout(820);
    const center = await this.view('center');
    const moved = delta(base, side),
      returned = delta(base, center);
    assert.ok(
      moved > 7 && returned < moved * 0.65,
      'View should rotate then return, observed ' + JSON.stringify({ moved, returned })
    );
    return { moved, returned };
  }

  async stats() {
    return this.page.locator('.field').evaluateAll(rows =>
      Object.fromEntries(
        rows.map(row => {
          const name = row.querySelector('h4').textContent;
          const values = Array.from(row.querySelectorAll('.record>div'), stat => [
            stat.querySelector('span').textContent,
            stat.querySelector('b').textContent
          ]);
          return [name, Object.fromEntries(values)];
        })
      )
    );
  }

  async inspectButtons(selector) {
    const blocked = await this.page.locator(selector).evaluateAll(buttons =>
      buttons
        .filter(b => b.offsetWidth && !b.disabled)
        .filter(b => {
          const r = b.getBoundingClientRect();
          const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return (
            r.left < 0 || r.right > innerWidth + 0.1 || r.top < 0 || r.bottom > innerHeight + 0.1 || !b.contains(el)
          );
        })
        .map(b => b.dataset.act ?? b.dataset.code)
    );
    assert.deepEqual(blocked, [], 'Offscreen or intercepted controls');
  }

  checkResources() {
    const prefix = this.url + '/';
    const assets = new URL('/assets/the-gauntlet/', this.url).href;
    const unrelated = this.session.requests.filter(
      u => /^https?:/.test(u) && u !== this.url && !u.startsWith(prefix) && !u.startsWith(assets)
    );
    assert.deepEqual(unrelated, [], 'Unexpected network request outside game path');
    assert.deepEqual(this.session.errors, [], 'Browser errors');
    return this.session.requests.length;
  }
}
