import assert from 'node:assert/strict';

/** Exercise the actual pointer handlers with real Chromium pointer capture.
 * This runs in the local rig workshop, outside of any shipped game page. */
export async function inspectViewer(page) {
  await page.evaluate(async () => {
    const { Roster } = await import('../../src/rider/roster.ts');
    const roster = new Roster();
    const host = document.createElement('div');
    host.id = 'inspector';
    host.style.cssText = 'position:fixed;inset:0';
    host.innerHTML = roster.markup(8, true);
    document.body.append(host);
    document.getElementById('rider-view').style.cssText = 'position:fixed;inset:0;touch-action:none;z-index:1';
    roster.bind(() => {
      throw Error('The rider changed while turning a model');
    });
    roster.toggle();
    window.viewer = roster;
  });
  const frame = () => page.evaluate(() => window.viewer.frame(1 / 60, 0, 0, true));
  const first = await frame();
  assert.ok(first > 0.5 && first < 0.9, 'upper body on entry');
  for (const zoom of [1, 0, first]) {
    await page.mouse.click(180, 110);
    assert.equal(await frame(), zoom, 'cycle the three 3D views');
  }
  await page.mouse.move(255, 207);
  await page.mouse.down();
  await page.mouse.move(315, 214, { steps: 5 });
  await page.mouse.up();
  assert.equal(await frame(), first, 'turning must not zoom');
  assert.ok(await page.evaluate(() => window.viewer.yaw > 0.4));
  const client = await page.context().newCDPSession(page);
  const at = x => ({ x, y: 300, id: 1 });
  const other = x => ({ x, y: 300, id: 2 });
  const touch = async (type, ...touchPoints) => {
    await client.send('Input.dispatchTouchEvent', { type, touchPoints });
    // Chromium coalesces multi-touch moves until the next display refresh.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  };
  // The moving finger and the second finger begin 120 pixels apart.
  // Baseline the pinch at their current positions, not the original tap.
  await touch('touchStart', at(130));
  await touch('touchMove', at(210));
  await touch('touchStart', at(210), other(330));
  await touch('touchMove', at(210), other(348));
  const zoom = await frame();
  assert.ok(zoom > first && zoom < 1, 'a widening pinch must zoom in');
  await touch('touchMove', at(250), other(295));
  assert.ok((await frame()) < 0.22, 'pinch back towards the full figure');
  await touch('touchCancel');
  await page.touchscreen.tap(225, 235);
  assert.equal(await frame(), first, 'touch recovers after cancellation');
  await touch('touchStart', at(220), other(295));
  await touch('touchMove', at(180), other(380));
  await touch('touchEnd');
  assert.equal(await frame(), 1, 'lifting the second finger must not toggle zoom');
  await client.detach();
  const locked = await page.evaluate(() => {
    const r = window.viewer;
    r.show(10, true);
    r.toggle();
    return r.model;
  });
  assert.equal(locked, false);
  await page.evaluate(() => {
    document.getElementById('inspector').remove();
    delete window.viewer;
  });
  console.log('Passed model framing, turn, tap, two-finger zoom, cancellation and locked preview.');
}
