import assert from 'node:assert/strict';

export class Keyboard {
  constructor(session) {
    this.s = session;
    this.page = session.page;
    this.held = [];
    this.type = 'keys';
    this.hasStick = true;
  }

  pick(action) {
    return this.s.action(action).click();
  }

  pause() {
    return this.s.keys('Escape');
  }

  back() {
    return this.s.keys('Escape');
  }

  jump() {
    return this.s.keys('Space');
  }

  async jumpForward() {
    await this.drive('forward');
    await this.jump();
  }

  async drop() {
    await this.page.keyboard.down('ControlLeft');
    await this.s.frames();
    await this.page.keyboard.up('ControlLeft');
  }

  center() {
    return this.s.keys('KeyC');
  }

  retry() {
    return this.s.keys('KeyR');
  }

  grab(on) {
    return on ? this.page.keyboard.down('KeyE') : this.page.keyboard.up('KeyE');
  }

  async drive(direction, sprint = false) {
    if (sprint) this.held.push('ShiftLeft');
    if (direction !== 'right') this.held.push('KeyW');
    if (direction !== 'forward') this.held.push('KeyD');
    for (const key of this.held) await this.page.keyboard.down(key);
  }

  async stop() {
    for (const key of this.held.reverse()) await this.page.keyboard.up(key);
    this.held = [];
  }

  async look() {
    const { width, height } = this.page.viewportSize();
    await this.page.mouse.move(width * 0.29, height * 0.5);
    await this.page.mouse.down({ button: 'right' });
    await this.page.mouse.move(width * 0.73, height * 0.38, { steps: 8 });
    await this.page.mouse.up({ button: 'right' });
  }
}

/** navigator.getGamepads is the sole substituted browser API. The game
 * receives a standard controller sample through its ordinary polling loop. */
export class Controller {
  constructor(session) {
    this.s = session;
    this.page = session.page;
    this.type = 'pad';
    this.hasStick = true;
    this.held = new Set();
    this.axes = [0, 0, 0, 0];
  }

  async sample(extra = [], connected = true) {
    const buttons = [...this.held, ...extra];
    await this.page.evaluate(
      ({ buttons, axes, connected }) => {
        Object.defineProperty(navigator, 'getGamepads', {
          configurable: true,
          value: () =>
            connected
              ? [
                  {
                    id: 'QA standard controller',
                    index: 0,
                    mapping: 'standard',
                    timestamp: performance.now(),
                    connected,
                    axes,
                    buttons: Array.from({ length: 17 }, (_, i) => ({
                      pressed: buttons.includes(i),
                      touched: buttons.includes(i),
                      value: buttons.includes(i) ? 1 : 0
                    }))
                  },
                  null,
                  null,
                  null
                ]
              : [null, null, null, null]
        });
      },
      { buttons, axes: this.axes, connected }
    );
  }

  async send(extra = [], connected = true) {
    await this.sample(extra, connected);
    await this.s.frames();
  }

  async press(button) {
    await this.send([button]);
    await this.send();
  }

  async pick(action) {
    const first = await this.s.buttons();
    assert.ok(
      first.some(b => b.key === action),
      'Controller target unavailable ' + action
    );
    for (let i = 0; i <= first.length; i++) {
      const buttons = await this.s.buttons();
      const active = buttons.find(b => b.focused) ?? buttons.find(b => b.active) ?? buttons[0];
      if (active?.key === action) return this.press(0);
      await this.press(13);
    }
    assert.fail('D-pad did not reach ' + action);
  }

  pause() {
    return this.press(9);
  }

  back() {
    return this.press(1);
  }

  jump() {
    return this.press(0);
  }

  async jumpForward() {
    this.axes = [0, -1, 0, 0];
    await this.jump();
  }

  drop() {
    return this.press(1);
  }

  center() {
    return this.press(11);
  }

  retry() {
    return this.press(8);
  }

  async grab(on) {
    if (on) this.held.add(2);
    else this.held.delete(2);
    await this.send();
  }

  async drive(direction, sprint = false) {
    if (sprint) this.held.add(7);
    this.axes = [direction === 'forward' ? 0 : 1, direction === 'right' ? 0 : -1, 0, 0];
    await this.send();
  }

  async stop() {
    this.axes = [0, 0, 0, 0];
    this.held.delete(7);
    await this.send();
  }

  async look() {
    this.axes = [0, 0, 1, -0.28];
    await this.send();
    await this.page.waitForTimeout(490);
    await this.stop();
  }
}

export class Touch {
  constructor(session) {
    this.s = session;
    this.page = session.page;
    this.type = 'touch';
    this.hasStick = session.channel === 'chrome';
    this.points = new Map();
  }

  async init() {
    if (this.hasStick) this.cdp = await this.page.context().newCDPSession(this.page);
  }

  pick(action) {
    return this.s.action(action).tap();
  }

  pause() {
    return this.s.touch('Escape').tap();
  }

  back() {
    return this.pick('back');
  }

  jump() {
    return this.s.touch('Space').tap();
  }

  async jumpForward() {
    await this.drive('forward');
    await this.contact(this.s.touch('Space'));
  }

  drop() {
    return this.contact(this.s.touch('ControlLeft'));
  }

  center() {
    return this.s.touch('KeyC').tap();
  }

  async retry() {
    await this.pause();
    await this.s.screen('paused');
    await this.pick('retry');
    await this.s.screen('play');
  }

  async toggle(code, on) {
    const b = this.s.touch(code);
    const pressed = () => b.evaluate(el => el.classList.contains('on'));
    if ((await pressed()) !== on) await b.tap();
    assert.equal(await pressed(), on, code + ' tap toggle');
    if (on) assert.equal(await b.getAttribute('aria-pressed'), 'true');
  }

  grab(on) {
    return this.toggle('KeyE', on);
  }

  async finger(type, id, x, y) {
    // Chromium expects the lifted contact on a partial release. An empty
    // touchEnd releases every finger, including a held virtual joystick.
    let touchPoints;
    if (type === 'touchEnd') {
      touchPoints = this.points.size > 1 ? [this.points.get(id)] : [];
      this.points.delete(id);
    } else {
      this.points.set(id, { id, x, y, radiusX: 4, radiusY: 4, force: 0.68 });
      touchPoints = [...this.points.values()];
    }
    await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }

  async contact(selector, id = 2) {
    const b = await selector.boundingBox();
    assert.ok(b, 'Missing touch target');
    await this.finger('touchStart', id, b.x + b.width / 2, b.y + b.height / 2);
    await this.s.frames();
    await this.finger('touchEnd', id);
  }

  async drive(direction, sprint = false) {
    await this.toggle('ShiftLeft', sprint);
    const { width, height } = this.page.viewportSize();
    const x = width * 0.17,
      y = height * 0.68;
    await this.finger('touchStart', 1, x, y);
    await this.finger('touchMove', 1, x + (direction === 'forward' ? 0 : 61), y - (direction === 'right' ? 0 : 61));
    await this.s.visible('#stick.on');
    assert.match((await this.s.page.locator('#nub').getAttribute('style')) ?? '', /translate/);
  }

  async stop() {
    await this.finger('touchEnd', 1);
    await this.s.page.locator('#stick.on').waitFor({ state: 'detached' });
    assert.equal(await this.s.page.locator('#nub').getAttribute('style'), null);
  }

  async look() {
    const { width, height } = this.page.viewportSize();
    await this.finger('touchStart', 1, width * 0.52, height * 0.5);
    for (let i = 1; i <= 5; i++)
      await this.finger('touchMove', 1, width * (0.52 + i * 0.054), height * (0.5 - i * 0.03));
    await this.finger('touchEnd', 1);
  }
}
