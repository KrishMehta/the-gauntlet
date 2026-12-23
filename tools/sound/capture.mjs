/**
 * Test-only stereo recorder. Inject before navigation. Records this game's
 * compressor output to PCM WAV, without system audio or microphone access.
 *
 *   const capture = await installSoundCapture(page)
 *   await page.goto(url)
 *   // Make a real menu interaction to unlock audio.
 *   const start = await capture.start(wavPath)
 *   // ... drive gameplay and record video ...
 *   const timing = await capture.stop()
 *
 * startMs and endMs use the same clock as performance.now() in this document.
 * Subtract startMs from a video frame timestamp to find its time in the WAV.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, open } from 'node:fs/promises';
import { dirname } from 'node:path';

function header(bytes, rate) {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0);
  b.writeUInt32LE(bytes + 36, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(bytes, 40);
  return b;
}

// This function executes on the AudioWorklet thread. It never waits for the
// renderer, disk or network. Each block is a transferable 32 KiB buffer.
function worklet() {
  class Capture extends AudioWorkletProcessor {
    constructor() {
      super();
      this.ended = false;
      this.frames = 0;
      this.used = 0;
      this.out = new Int16Array(16384);
      this.port.onmessage = () => {
        this.ended = true;
        this.flush();
        this.port.postMessage({ end: true, frames: this.frames });
      };
    }
    flush() {
      if (this.used === 0) return;
      const bytes = this.out.buffer;
      this.port.postMessage({ bytes, used: this.used * 2 }, [bytes]);
      this.used = 0;
      this.out = new Int16Array(16384);
    }
    process(inputs) {
      if (this.ended) return false;
      const [left, right = left] = inputs[0];
      if (!left) return true;
      if (!this.frames) this.port.postMessage({ first: currentFrame });
      for (let i = 0; i < left.length; ++i) {
        this.out[this.used++] = Math.round(32767 * Math.max(-1, Math.min(1, left[i])));
        this.out[this.used++] = Math.round(32767 * Math.max(-1, Math.min(1, right[i])));
        if (this.used === this.out.length) this.flush();
      }
      this.frames += left.length;
      return true;
    }
  }
  registerProcessor('capture-master', Capture);
}

function bootstrap({ name, broker, processor }) {
  // Restrict the tap to the master limiter feeding the game tab's speakers.
  if (self !== top || !self.AudioNode) return;
  const original = AudioNode.prototype.connect;
  let output, ctx, node, previousContext, pending, finished, finish;
  let sinkError;
  AudioNode.prototype.connect = function (...args) {
    const result = Reflect.apply(original, this, args);
    if (this instanceof DynamicsCompressorNode && args[0] === this.context.destination) {
      ctx = this.context;
      output = this;
    }
    return result;
  };

  async function deliver(data) {
    const bytes = new Uint8Array(data.bytes, 0, data.used);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    await self[broker](btoa(binary));
  }

  async function start() {
    if (node) throw new Error('Audio capture is already active');
    if (!ctx.audioWorklet) throw new Error('Use localhost or HTTPS to enable AudioWorklet');
    if (previousContext !== ctx) {
      const url = URL.createObjectURL(new Blob([processor], { type: 'text/javascript' }));
      try {
        await ctx.audioWorklet.addModule(url);
        previousContext = ctx;
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    const result = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No audible graph clock')), 4000);
      pending = Promise.resolve();
      sinkError = null;
      finished = new Promise(done => {
        finish = done;
      });
      node = new AudioWorkletNode(ctx, 'capture-master', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: 'explicit'
      });
      node.onprocessorerror = () => {
        clearTimeout(timer);
        sinkError = new Error('Recorder worklet interrupted');
        reject(sinkError);
        finish({ frames: 0 });
      };
      node.port.onmessage = ({ data }) => {
        if (data.first !== undefined) {
          clearTimeout(timer);
          const sampleRate = ctx.sampleRate;
          const firstTime = data.first / sampleRate;
          const graphStartMs = performance.now() + 1000 * (firstTime - ctx.currentTime);
          const output = ctx.getOutputTimestamp?.();
          const outputStartMs =
            output?.performanceTime > 0
              ? output.performanceTime + 1000 * (firstTime - output.contextTime)
              : graphStartMs;
          resolve({ startMs: graphStartMs, outputStartMs, firstTime, sampleRate, timeOrigin: performance.timeOrigin });
        } else if (data.end) {
          finish({ frames: data.frames, endMs: performance.now() });
        } else {
          pending = pending
            .then(() => deliver(data))
            .catch(e => {
              sinkError = e;
            });
        }
      };
      // The recorder writes zeros to its own output. Original playback continues.
      node.connect(ctx.destination);
      output.connect(node);
    });
    return result;
  }

  async function stop() {
    if (!node) throw new Error('Audio capture has not started');
    node.port.postMessage('finish');
    let timer;
    try {
      const meta = await Promise.race([
        finished,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Audio clock suspended before capture finished')), 3000);
        })
      ]);
      await pending;
      if (sinkError) throw sinkError;
      return meta;
    } finally {
      clearTimeout(timer);
      output.disconnect(node);
      node.disconnect();
      node.port.close();
      node = null;
    }
  }

  Object.defineProperty(self, name, {
    value: {
      ready: () => !!output && ctx?.state === 'running',
      rate: () => ctx.sampleRate,
      start,
      stop
    }
  });
}

export async function installSoundCapture(page) {
  const name = '__soundCapture_' + randomUUID().replaceAll('-', '');
  const broker = name + '_pcm';
  let active;
  await page.exposeBinding(broker, async ({ frame }, data) => {
    if (frame !== page.mainFrame() || !active) throw new Error('Unexpected audio packet');
    if (typeof data !== 'string' || data.length > 43700) throw new Error('Invalid audio packet');
    const b = Buffer.from(data, 'base64');
    const record = active;
    if (b.length % 4 !== 0 || record.bytes + b.length >= 0xffffffff - 36) throw new Error('Invalid wave data size');
    const { bytesWritten } = await record.file.write(b, 0, b.length, 44 + record.bytes);
    if (bytesWritten !== b.length) throw new Error('Short PCM write');
    record.bytes += b.length;
  });
  await page.addInitScript(bootstrap, { name, broker, processor: '(' + worklet.toString() + ')()' });

  async function close() {
    const record = active;
    if (!record) return;
    active = undefined;
    try {
      const h = header(record.bytes, record.rate);
      await record.file.write(h, 0, h.length, 0);
    } finally {
      await record.file.close();
    }
  }

  return {
    async start(filePath, { timeout = 10000, overwrite = false } = {}) {
      if (active) throw new Error('Already recording');
      await page.waitForFunction(n => globalThis[n]?.ready(), name, { timeout });
      const rate = await page.evaluate(n => globalThis[n].rate(), name);
      await mkdir(dirname(filePath), { recursive: true });
      const file = await open(filePath, overwrite ? 'w' : 'wx');
      active = { file, bytes: 0, rate };
      try {
        active.start = await page.evaluate(n => globalThis[n].start(), name);
        return active.start;
      } catch (error) {
        await close();
        throw error;
      }
    },
    async stop() {
      if (!active) throw new Error('Recording is not active');
      try {
        const end = await page.evaluate(n => globalThis[n].stop(), name);
        if (end.frames * 4 !== active.bytes) throw new Error('Incomplete capture');
        const durationMs = (1000 * end.frames) / active.rate;
        const driftMs = end.endMs - active.start.startMs - durationMs;
        return { ...active.start, ...end, durationMs, driftMs };
      } finally {
        await close();
      }
    }
  };
}
