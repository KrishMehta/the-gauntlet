/** Record and inspect an isolated production-mixer run. Local test artifacts stay in cache. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { chromium } from 'playwright';
import { createServer } from 'vite';

import { installSoundCapture } from '../../tools/sound/capture.mjs';

const cache = resolve('tools/sound/cache');
const srv = await createServer({
  cacheDir: cache + '/vite-record',
  server: { host: '127.0.0.1', port: 5296, hmr: false, watch: null },
  optimizeDeps: { entries: ['tools/sound/index.html'] },
  logLevel: 'error'
});
await srv.listen();
let browser;
try {
  const engine = process.argv[2] === 'chromium' ? { executablePath: process.env.PW_CHROMIUM } : { channel: 'chrome' };
  browser = await chromium.launch({ ...engine, headless: true, args: ['--autoplay-policy=user-gesture-required'] });
  const page = await browser.newPage();
  const errors = [],
    loads = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('request', r => {
    if (r.url().endsWith('.mp3')) loads.push(r.url());
  });
  const recorder = await installSoundCapture(page);
  await page.goto(srv.resolvedUrls.local[0] + 'tools/sound/index.html');
  const ready = () => page.waitForFunction(() => lab.sound.ctx?.state === 'running' && Math.min(...lab.read()) > 0.002);
  const button = () => page.click('#enable');
  await button();
  await ready();
  await page.waitForFunction(() => lab.sound.assets.size === 3);
  const first = await page.evaluate(() => ({
    start: lab.openTimings[0],
    ms: lab.firstOutput - lab.openTimings[0].now
  }));
  console.log('Cold start', first);
  await page.waitForTimeout(500);
  const resume = [];
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => lab.sound.ctx.suspend());
    await page.waitForTimeout(145);
    await button();
    await ready();
    resume.push(
      await page.evaluate(() => ({
        cpu: lab.openTimings.at(-1).cost,
        ms: performance.now() - lab.openTimings.at(-1).now
      }))
    );
    await page.waitForTimeout(140);
  }
  console.log('Resume', resume);
  assert.equal(loads.length, 3, 'Repeated unlock must not duplicate a download');
  await page.evaluate(() => lab.sound.setVolumes({ ambience: 0, music: 0, effects: 1, master: 1 }));
  await page.waitForTimeout(450);
  const probe = cache + '/sync.wav';
  const timing = await recorder.start(probe, { overwrite: true });
  await page.waitForTimeout(250);
  const events = [];
  for (let i = 0; i < 3; i++) {
    events.push(
      await page.evaluate(() => {
        lab.sound.cue('select');
        return performance.now();
      })
    );
    await page.waitForTimeout(980);
  }
  const result = await recorder.stop();
  const pcm = await readFile(probe);
  assert.equal(pcm.toString('ascii', 0, 4), 'RIFF');
  assert.equal(pcm.length, result.frames * 4 + 44);
  const onset = [];
  let ignore = 0;
  for (let i = 0; i < result.frames; i++) {
    if (i < ignore || Math.abs(pcm.readInt16LE(44 + 4 * i)) < 190) continue;
    onset.push((i / timing.sampleRate) * 1000);
    ignore = i + timing.sampleRate * 0.72;
  }
  assert.equal(onset.length, events.length, 'Expected three isolated clicks');
  const latencies = onset.map((off, i) => timing.startMs + off - events[i]);
  console.log('Stereo clock alignment', result, 'cue latency milliseconds', latencies);
  assert.ok(
    latencies.every(v => Math.abs(v) < 55),
    'Audio synchronization error'
  );
  await page.evaluate(() => lab.sound.setVolumes({ ambience: 0.8, music: 0.7, effects: 0.88, master: 0.84 }));
  if (!process.argv.includes('short')) {
    await recorder.start(cache + '/soundcheck.wav', { overwrite: true });
    await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const set = cfg => Object.assign(lab.frame, cfg);
      const cue = (...args) => lab.sound.cue(...args);
      await wait(1140);
      cue('select');
      set({ mode: 'play', surface: 'stone', speed: 4.56, wheel: { x: 0, y: 2, z: -30 } });
      cue('start');
      await wait(1600);
      set({ speed: 7.15, surface: 'wood', danger: 0.26, wind: 0.2 });
      await wait(1200);
      cue('jump');
      set({ surface: 'air' });
      await wait(630);
      set({ surface: 'stone', ascent: 2, stamina: 0.77 });
      cue('land');
      cue('checkpoint');
      await wait(760);
      set({ surface: 'air', swinging: true, danger: 0.68, grip: 0.8 });
      cue('grab');
      await wait(1800);
      cue('release');
      set({ swinging: false, danger: 0.9, mode: 'fall', vertical: -11 });
      await wait(480);
      cue('rope');
      set({ mode: 'play', surface: 'rope', ascent: 3, stamina: 0.48, climbing: true, vertical: 1.2, danger: 0.64 });
      await wait(1020);
      cue('pull');
      await wait(650);
      set({ surface: 'iron', ascent: 4, stamina: 0.66, speed: 5.6, danger: 0.55, climbing: false, vertical: 0 });
      cue('land');
      await wait(1620);
      cue('split');
      set({ surface: 'wood', ascent: 5, speed: 7.35, stamina: 0.75, danger: 0.27 });
      await wait(1500);
      cue('dagger');
      set({ surface: 'air', climbing: true, danger: 0.79, speed: 0 });
      await wait(850);
      cue('pull');
      await wait(700);
      set({ mode: 'finish', surface: 'grass', climbing: false, danger: 0 });
      const p = { x: 3, y: 1, z: -14 };
      cue('finish');
      await wait(1500);
      cue('wing', p, 0.65);
      await wait(2500);
      cue('wing', p);
      await wait(2000);
      cue('impact', p);
      await wait(1650);
      cue('roar', p);
      await wait(2850);
      set({ mode: 'complete' });
      await wait(11700);
      set({ mode: 'menu' });
      await wait(750);
    });
    console.log('Full mix', await recorder.stop());
  }
  const stats = await page.evaluate(() => {
    const pct = (key, p) => {
      const values = lab.frameTimings.map(f => f[key]).sort((a, b) => a - b);
      return values[Math.floor(p * (values.length - 1))];
    };
    return {
      frames: lab.frameTimings.length,
      update95: pct('cost', 0.95),
      update99: pct('cost', 0.99),
      worst: pct('cost', 1),
      gap95: pct('gap', 0.95),
      gap99: pct('gap', 0.99)
    };
  });
  console.log('Frame times ms', stats);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await srv.close();
}
