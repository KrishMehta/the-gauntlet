import type { Camera } from 'three';

import { clips, type Clip } from './clips';

type Point = { x: number; y: number; z: number };
type Ground = 'stone' | 'wood' | 'iron' | 'gravel' | 'grass';
type Mode = 'menu' | 'play' | 'pause' | 'fall' | 'fail' | 'finish' | 'complete';

export interface SoundFrame {
  mode: Mode;
  ascent: number;
  position: Point;
  camera: Camera;
  surface?: Ground | 'rope' | 'air';
  speed?: number;
  /** Normalized gait cycle. The feet touch at zero and one half. */
  stridePhase?: number;
  voice?: 'm' | 'f';
  vertical?: number;
  stamina?: number;
  grip?: number;
  danger?: number;
  wind?: number;
  climbing?: boolean;
  swinging?: boolean;
  dragon?: Point;
  wheel?: Point;
}

export type SoundCue =
  | 'jump'
  | 'land'
  | 'step'
  | 'grab'
  | 'release'
  | 'drop'
  | 'slide'
  | 'scrape'
  | 'dagger'
  | 'pull'
  | 'rope'
  | 'checkpoint'
  | 'split'
  | 'start'
  | 'restart'
  | 'dead'
  | 'finish'
  | 'hover'
  | 'select'
  | 'back'
  | 'wing'
  | 'roar'
  | 'impact'
  | 'chain'
  | 'creak'
  | 'gravel'
  | 'thunder'
  | 'wind';

export interface Volumes {
  master: number;
  music: number;
  effects: number;
  ambience: number;
  muted: boolean;
}

type Track = 'high-court' | 'iron' | 'wings' | 'pass' | 'foley';
type Voice = {
  source: AudioBufferSourceNode;
  level: GainNode;
  pan?: StereoPannerNode;
  filter?: BiquadFilterNode;
  anchor?: Point;
  range: number;
  base: number;
  dragon?: boolean;
  fallingSince?: number;
};
type Bus = 'effects' | 'ambience' | 'stage';
type Pending = [name: SoundCue, point: Point | undefined, strength: number, stamp: number];

const clamp = (x: number) => Math.max(0, Math.min(x, 1));
const between = (a: number, b: number) => a + Math.random() * (b - a);
const delay = (node: AudioParam, value: number, time: number, seconds: number) =>
  node.setTargetAtTime(value, time, seconds);
const version = import.meta.env.BASE_URL + 'sounds/';
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const academy = { x: 175, y: -65, z: -220 };

function gain(ctx: AudioContext, sink: AudioNode, level = 0) {
  const g = ctx.createGain();
  g.gain.value = level;
  g.connect(sink);
  return g;
}

function makeBuses(ctx: AudioContext) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 9;
  limiter.ratio.value = 5;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.21;
  limiter.connect(ctx.destination);
  const master = gain(ctx, limiter);
  const music = gain(ctx, master);
  const effects = gain(ctx, master);
  const ambience = gain(ctx, master);
  const stage = gain(ctx, effects, 1);
  stage.channelCountMode = 'explicit';
  stage.channelCount = 2;
  // The first return is off the rock immediately beside the player. A much
  // quieter, darker reflection comes back from the opposite side of the cleft.
  for (const [time, amplitude, cutoff, side] of [
    [0.039, 0.112, 4900, -0.43],
    [0.218, 0.059, 2290, 0.51]
  ]) {
    const echo = ctx.createDelay(0.3);
    const wall = ctx.createBiquadFilter();
    const pan = ctx.createStereoPanner();
    echo.delayTime.value = time;
    wall.frequency.value = cutoff;
    pan.pan.value = side;
    stage
      .connect(echo)
      .connect(wall)
      .connect(pan)
      .connect(gain(ctx, effects, amplitude));
  }
  return { master, music, effects, ambience, stage };
}

/** No sound assets or playback until the first trusted gesture. */
export class Soundscape {
  private prepared?: AudioContext;
  private ctx?: AudioContext;
  private decoder?: BaseAudioContext;
  private buses?: ReturnType<typeof makeBuses>;
  private volume: Volumes = { master: 0.84, music: 0.7, effects: 0.88, ambience: 0.8, muted: false };
  private assets = new Map<Track, AudioBuffer>();
  private fetching = new Set<Track>();
  private retries = new Map<Track, number>();
  private aborter = new AbortController();
  private closed = false;
  private activated = false;
  private pending: Pending[] = [];
  private voices = new Set<Voice>();
  private theme?: Voice;
  private pulse?: Voice;
  private finale?: Voice;
  private wind?: Voice;
  private gust?: Voice;
  private wheel?: Voice;
  private spriteLead = 0;
  private musicOrigin = -1;
  private finalOrigin = -1;
  private frame?: SoundFrame;
  private previousMode?: Mode;
  private previousAscent = 0;
  private lastMix = -1;
  private lastCue = new Map<SoundCue, number>();
  private lastClip = new Map<string, number>();
  private footPhase = 0.72;
  private lastFoot = -1;
  private footCooldown = 0;
  private grounded: Ground = 'stone';
  private lastStep = -1;
  private stress = 0;
  private effort = 0;
  private hush = 0;
  private gustKick = 0;
  private breathIn = 3.5;
  private heartIn = 0.05;
  private rubbleIn = 6;
  private timberIn = 1.35;
  private linkIn = 0.89;
  private flapIn = 1.68;
  private cryIn = 8.9;
  private stormIn = between(26, 49);
  private courtIn = 4.8;

  /**
   * Some desktop audio devices take a full frame or more to open. Optionally
   * pay that cost behind the loading screen. Do not connect sources or fetch
   * assets here. The graph stays suspended until the first interaction.
   */
  prepare() {
    if (this.prepared || this.ctx || this.closed || this.volume.muted || !this.volume.master) return;
    if (typeof window === 'undefined' || !window.AudioContext || document.hidden) return;
    // Chromium can synchronously stall for more than 100 ms on a cold device.
    // Other engines open directly on input. Firefox warns at construction time
    // before user activation, even if the graph stays entirely disconnected.
    const ua = navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } };
    if (!ua.userAgentData?.brands?.some(b => b.brand === 'Chromium')) return;
    try {
      this.prepared = new AudioContext({ latencyHint: 'interactive' });
      void this.prepared.suspend().catch(() => {});
    } catch {
      // A browser may defer device access until the gesture itself.
    }
  }

  /** Call on pointerdown or keydown, including the first menu interaction. */
  unlock() {
    if (this.closed || typeof window === 'undefined' || !window.AudioContext) return;
    this.activated = true;
    if (this.volume.muted || this.volume.master === 0) return;
    const first = !this.ctx;
    if (!this.ctx) {
      try {
        const ctx = this.prepared ?? new AudioContext({ latencyHint: 'interactive' });
        this.prepared = undefined;
        this.buses = makeBuses(ctx);
        this.ctx = ctx;
        // A fixed-rate decoder preserves the originals and avoids holding the
        // entire score at a 48/96 kHz hardware rate on small devices.
        try {
          const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
          const compact = (memory ?? 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
          this.decoder = new OfflineAudioContext(2, 1, compact ? 24000 : 32000);
        } catch {
          this.decoder = ctx;
        }
        document.addEventListener('visibilitychange', this.onVisibility);
        document.addEventListener('touchend', this.onTouch, { passive: true });
        this.applyVolumes();
      } catch {
        return;
      }
    }
    if (first || this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    this.requestAudio();
  }

  private onTouch = () => {
    // Some mobile browsers grant activation on touchend, after pointerdown.
    const ctx = this.ctx;
    if (ctx && !document.hidden && ctx.state !== 'running') void ctx.resume().catch(() => {});
  };

  private onVisibility = () => {
    const ctx = this.ctx;
    if (!ctx || this.closed) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else void ctx.resume().catch(() => {});
  };

  setVolumes(patch: Partial<Volumes>) {
    for (const key of ['master', 'music', 'effects', 'ambience'] as const) {
      const amount = patch[key];
      if (amount !== undefined && Number.isFinite(amount)) this.volume[key] = clamp(amount);
    }
    if (typeof patch.muted === 'boolean') this.volume.muted = patch.muted;
    if (this.activated && !this.ctx && !this.volume.muted && this.volume.master > 0) this.unlock();
    this.applyVolumes();
    this.requestAudio();
  }

  private applyVolumes() {
    if (!this.ctx || !this.buses) return;
    const v = this.volume,
      now = this.ctx.currentTime;
    delay(this.buses.master.gain, v.muted ? 0 : v.master, now, 0.016);
    delay(this.buses.music.gain, v.music, now, 0.032);
    delay(this.buses.ambience.gain, v.ambience, now, 0.025);
    delay(this.buses.effects.gain, v.effects, now, 0.019);
  }

  private requestAudio() {
    const v = this.volume;
    if (!this.ctx || this.closed || v.muted || v.master === 0) return;
    if (v.effects || v.ambience) void this.load('foley');
    if (v.ambience) void this.load('pass');
    if (v.music) {
      void this.load('high-court');
      // Additional music does not compete with first paint or menu assets.
      if (this.frame && this.frame.mode !== 'menu') {
        void this.load('iron');
        if (this.frame.ascent >= 3 || this.finalOrigin >= 0) void this.load('wings');
      }
    }
  }

  private async load(track: Track) {
    if (this.fetching.has(track) || this.assets.has(track) || !this.decoder) return;
    if (performance.now() < (this.retries.get(track) ?? 0)) return;
    this.fetching.add(track);
    try {
      const response = await fetch(version + track + '.mp3', { signal: this.aborter.signal });
      if (!response.ok) throw new Error('Sound unavailable');
      const buffer = await this.decoder.decodeAudioData(await response.arrayBuffer());
      if (this.closed || !this.ctx) return;
      if (track === 'foley') {
        // Some decoders retain a partial MP3 frame before the first transient.
        // Measure its actual start so even the shortest steps and loop align.
        const first = buffer.getChannelData(0).subarray(0, buffer.sampleRate * 0.16);
        const onset = first.findIndex(v => Math.abs(v) > 0.012) / buffer.sampleRate;
        this.spriteLead = Math.min(0.052, Math.max(0, onset - clips.stone0[0] - 0.001));
      }
      this.assets.set(track, buffer);
      this.startLayers();
      if (track === 'foley') {
        for (const [name, point, level, stamp] of this.pending.splice(0)) {
          if (performance.now() - stamp < 360) this.cue(name, point, level);
        }
      }
    } catch {
      // A failed download or unsupported decoder must never prevent a run.
      this.retries.set(track, performance.now() + 12000);
    } finally {
      this.fetching.delete(track);
    }
  }

  private startLayers() {
    const ctx = this.ctx,
      buses = this.buses;
    if (!ctx || !buses) return;
    const now = ctx.currentTime;
    const theme = this.assets.get('high-court');
    const iron = this.assets.get('iron');
    const wind = this.assets.get('pass');
    const foley = this.assets.get('foley');
    if (theme && !this.theme) {
      this.musicOrigin = now + 0.025;
      this.theme = this.voice(theme, buses.music, 0, 1);
      this.playLoop(this.theme, this.musicOrigin, 96);
    }
    if (iron && this.theme && !this.pulse) {
      // Start at the current beat even if the second stem arrived a minute later.
      const when = Math.max(this.musicOrigin, now + 0.025);
      this.pulse = this.voice(iron, buses.music, 0, 1);
      this.playLoop(this.pulse, when, 96, (when - this.musicOrigin) % 96);
    }
    if (wind && !this.wind) {
      this.wind = this.voice(wind, buses.ambience, 0, 1);
      this.playLoop(this.wind, now, 18.8);
      this.gust = this.voice(wind, buses.ambience, 0, 1.22);
      this.playLoop(this.gust, now, 18.8, 6.5);
    }
    if (foley && this.frame?.wheel && !this.wheel) {
      const [offset, length] = clips.wheel;
      const start = offset + this.spriteLead;
      this.wheel = this.voice(foley, buses.ambience, 0, 1, this.frame.wheel, 5.5);
      this.wheel.source.loop = true;
      this.wheel.source.loopStart = start;
      this.wheel.source.loopEnd = start + length;
      this.wheel.source.start(now, start);
    }
    this.playFinale();
    this.lastMix = -1;
  }

  private playLoop(v: Voice, when: number, duration: number, offset = 0) {
    v.source.loop = true;
    v.source.loopEnd = Math.min(duration, v.source.buffer!.duration);
    v.source.start(when, offset);
  }

  private endFinale() {
    if (this.finale && this.ctx) {
      const now = this.ctx.currentTime;
      delay(this.finale.level.gain, 0, now, 0.12);
      this.finale.source.stop(now + 0.6);
      this.finale = undefined;
    }
    this.finalOrigin = -1;
  }

  replayArrival() {
    this.endFinale();
    this.cue('finish');
  }

  private playFinale() {
    if (this.finale || this.finalOrigin < 0 || !this.ctx || !this.buses) return;
    const track = this.assets.get('wings');
    const elapsed = this.ctx.currentTime - this.finalOrigin;
    if (!track || elapsed > track.duration - 0.15) return;
    this.finale = this.voice(track, this.buses.music, 0.76, 1);
    this.finale.source.start(0, Math.max(0, elapsed));
  }

  private voice(buffer: AudioBuffer, target: AudioNode, level: number, rate: number, anchor?: Point, range = 5): Voice {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const v: Voice = { source, level: gain(ctx, target, level), base: level, range, anchor };
    if (anchor) {
      v.pan = ctx.createStereoPanner();
      v.filter = ctx.createBiquadFilter();
      v.filter.channelCountMode = 'explicit';
      v.filter.channelCount = 1;
      v.filter.Q.value = -0.7;
      source.connect(v.filter).connect(v.pan).connect(v.level);
      this.localize(v, ctx.currentTime, true);
    } else {
      source.connect(v.level);
    }
    this.voices.add(v);
    source.onended = () => {
      this.voices.delete(v);
      v.filter?.disconnect();
      v.pan?.disconnect();
      v.source.disconnect();
      v.level.disconnect();
      source.onended = null;
    };
    return v;
  }

  private localize(v: Voice, now: number, initial = false) {
    const f = this.frame;
    const p = v.dragon ? (f?.dragon ?? v.anchor) : v.anchor;
    if (!f || !p || !v.pan || !v.filter) return;
    // World-space camera axes give azimuth independent of the cadet's facing.
    // Oblique and remote sounds also lose high frequencies before reaching us.
    const m = f.camera.matrixWorld.elements;
    const t = v.fallingSince === undefined ? 0 : Math.max(0, now - v.fallingSince);
    const x = p.x - m[12] + 1.61 * t;
    const y = p.y - m[13] - t * (1.8 + 4.91 * t);
    const z = p.z - m[14] - 1.24 * t;
    const d = Math.max(1, Math.hypot(x, y, z));
    const pan = (x * m[0] + y * m[1] + z * m[2]) / d;
    const rear = clamp((x * m[8] + y * m[9] + z * m[10]) / d);
    const volume = v.base / Math.sqrt(1 + (d / v.range) ** 2);
    const hz = 1050 + (13200 * (1 - 0.44 * rear)) / (1 + 0.031 * d);
    if (initial) {
      v.pan.pan.value = pan * 0.85;
      v.filter.frequency.value = hz;
      v.level.gain.value = volume;
    } else {
      delay(v.pan.pan, pan * 0.85, now, 0.034);
      delay(v.filter.frequency, hz, now, 0.044);
      delay(v.level.gain, volume, now, 0.043);
    }
  }

  private variant(prefix: string, count: number) {
    const prev = this.lastClip.get(prefix);
    let n = Math.floor(Math.random() * (prev === undefined ? count : count - 1));
    if (prev !== undefined && n >= prev) n++;
    this.lastClip.set(prefix, n);
    return (prefix + n) as Clip;
  }

  private hit(key: Clip, level: number, rate = 1, point?: Point, range = 7, bus: Bus = 'stage', late = 0) {
    const foley = this.assets.get('foley');
    if (!foley || !this.buses || !this.ctx || this.voices.size > 38 || level <= 0.001) return;
    if (this.volume.muted || this.volume.master === 0) return;
    const [offset, duration] = clips[key];
    const v = this.voice(foley, this.buses[bus], level, rate, point && { ...point }, range);
    if (point && point === this.frame?.dragon) v.dragon = true;
    if (point && key.startsWith('chips')) v.fallingSince = this.ctx.currentTime + late;
    v.source.start(this.ctx.currentTime + late, offset + this.spriteLead, duration);
  }

  private step(strength: number) {
    this.hit(this.variant(this.grounded, 4), 0.22 + strength * 0.27, between(0.91, 1.08));
    this.hit(this.variant('leather', 4), 0.055 + 0.073 * strength, between(0.88, 1.27), undefined, 0, 'effects', 0.034);
    this.footCooldown = 0.105;
  }

  private chirrup?: AudioBuffer;

  // A shorter wing stroke and a two-note, falling answer from Andarna.
  // Route her call through the same spatial filters as Tairn's roar.
  fledgling(cue: 'wing' | 'land' | 'reply', position: Point) {
    const ctx = this.ctx;
    if (!ctx || !this.buses || this.closed || this.volume.muted || this.volume.master === 0) return;
    if (cue === 'wing') return this.hit(this.variant('wing', 2), 0.28, 1.62, position, 17);
    if (cue === 'land') return this.hit('land', 0.39, 1.23, position, 20);
    if (!this.chirrup) {
      const rate = 24000;
      this.chirrup = ctx.createBuffer(1, Math.ceil(rate * 0.879), rate);
      const samples = this.chirrup.getChannelData(0);
      for (const [onset, length, hz, level] of [
        [0, 0.244, 387, 0.48],
        [0.197, 0.677, 287, 0.69]
      ]) {
        let phase = 0;
        for (let i = 0; i < Math.floor(length * rate); i++) {
          const u = i / (length * rate);
          const pitch = hz * (1.23 - 0.47 * u + 0.24 * Math.sin(u * 5.51) + 0.014 * Math.sin(i * 0.0023));
          phase += (2 * Math.PI * pitch) / rate;
          const rasp = 0.69 * Math.sin(phase * 0.496) + 0.178 * Math.sin(phase * 3.057);
          const wave =
            Math.sin(phase + rasp) + 0.38 * Math.sin(phase * 2.01 + 0.71 * rasp) + 0.14 * Math.sin(phase * 3);
          const env = Math.min(1, u * 9) * (1 - u) ** 1.45;
          samples[Math.round(onset * rate) + i] += Math.tanh(wave * 1.26) * level * env;
        }
      }
    }
    this.voice(this.chirrup, this.buses.stage, 0.32, 1, { ...position }, 21).source.start();
  }

  cue(name: SoundCue, position?: Point, strength = 1, cadence = 1) {
    const ctx = this.ctx;
    if (!ctx || this.closed || this.volume.muted) return;
    const now = ctx.currentTime;
    if (name === 'finish') {
      if (this.finalOrigin < 0) this.finalOrigin = now;
      this.requestAudio();
      this.playFinale();
      return;
    }
    if (!this.assets.has('foley')) {
      if (name !== 'hover' && name !== 'step') {
        if (this.pending.length > 3) this.pending.shift();
        this.pending.push([name, position, strength, performance.now()]);
      }
      return;
    }
    const gap = name === 'hover' ? 0.09 : name === 'scrape' ? 0.4 : name === 'wing' ? 0.32 : 0.066;
    if (now - (this.lastCue.get(name) ?? -10) < gap) return;
    this.lastCue.set(name, now);
    const s = clamp(strength);
    const shift = between(0.91, 1.07) * cadence;
    const point = position && this.frame && distance(position, this.frame.position) < 1.4 ? undefined : position;
    switch (name) {
      case 'hover':
        this.hit('hover', 0.067 * s, shift, undefined, 0, 'effects');
        break;
      case 'select':
        this.hit('select', 0.21 * s, 1, undefined, 0, 'effects');
        break;
      case 'back':
        this.hit('back', 0.18 * s, 1, undefined, 0, 'effects');
        break;
      case 'checkpoint':
        this.hit('checkpoint', 0.33 * s, 1, undefined, 0, 'effects');
        break;
      case 'split':
        this.hit('split', 0.45 * s, 1, undefined, 0, 'effects');
        break;
      case 'start':
      case 'restart':
        this.hit(this.variant('leather', 4), 0.33, 0.84);
        this.hit('grip', 0.27, 0.72);
        this.hush = 0;
        this.footPhase = 0.71;
        break;
      case 'step':
        this.lastStep = now;
        if (this.footCooldown <= 0) this.step(s);
        break;
      case 'jump':
        this.step(0.69);
        this.hit(this.variant('leather', 4), 0.27, 1.21);
        break;
      case 'land':
        this.hit('land', 0.14 + s * 0.39, shift * (0.99 - 0.2 * s));
        this.step(s);
        this.footPhase = 0;
        if (this.grounded === 'wood' && s > 0.55) this.cue('creak', position, s * 0.78);
        if (this.grounded === 'iron' && s > 0.45) this.cue('chain', position, s * 0.69);
        break;
      case 'grab':
      case 'pull':
        this.hit('grip', (this.frame?.swinging ? 0.31 : 0.41) * s, shift * (name === 'grab' ? 1 : 0.81));
        this.hit(this.variant('leather', 4), 0.25 * s, between(0.82, 1.13));
        if (this.frame?.swinging) this.cue('chain', position, 0.81 * s);
        break;
      case 'rope':
        this.hit('rope', 0.7 * s, shift);
        this.hit('grip', 0.41 * s, 0.89);
        this.hit(this.variant('creak', 3), 0.25 * s, 1.12, point);
        break;
      case 'drop':
      case 'release':
        this.hit(this.variant('leather', 4), 0.34 * s, shift * 1.29);
        break;
      case 'slide':
        this.hit(this.variant('scrape', 2), 0.27 * s, shift, point);
        break;
      case 'scrape':
        // A climbing step has a quick scuff and a positive heel plant.
        // Keep the long grinding tail for a sustained slide.
        if (this.frame?.climbing) {
          this.hit(this.variant('scrape', 2), 0.089 * s, between(1.72, 2.03), point);
          this.hit(this.variant('stone', 4), 0.23 * s, between(0.89, 1.08), point, 7, 'stage', 0.066);
        } else this.hit(this.variant('scrape', 2), 0.18 * s, shift, point);
        break;
      case 'dagger':
        this.hit('dagger', 0.68 * s, shift, point);
        break;
      case 'chain':
        this.hit(this.variant('chain', 3), 0.184 * s, between(0.83, 1.16), point);
        break;
      case 'creak':
        this.hit(this.variant('creak', 3), 0.28 * s, shift, point);
        break;
      case 'gravel':
        this.hit(this.variant('chips', 2), 0.43 * s, shift, position, 8);
        break;
      case 'wind':
        this.gustKick = s;
        break;
      case 'thunder':
        this.hit('thunder', 0.47 * s, shift, position, 283, 'ambience');
        break;
      case 'wing':
        this.hit(this.variant('wing', 2), 0.64 * s, shift, position, 27);
        break;
      case 'roar':
        this.hit(this.frame?.mode === 'finish' ? 'roar0' : this.variant('roar', 2), 0.79 * s, shift, position, 66);
        break;
      case 'impact':
        this.hit('impact', 0.93 * s, shift, position, 28);
        this.gustKick = 0.85;
        break;
      case 'dead':
        this.hit('heart', 0.57 * s, 0.74, undefined, 0, 'effects');
        this.hit('land', 0.31 * s, 0.58);
        this.hush = 0.6;
        break;
    }
  }

  update(dt: number, frame: SoundFrame) {
    const ctx = this.ctx;
    const entered = frame.mode !== this.previousMode;
    const upper = frame.ascent >= 3 && this.previousAscent < 3;
    this.frame = frame;
    if (frame.surface && frame.surface !== 'air' && frame.surface !== 'rope') this.grounded = frame.surface;
    if (this.closed || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const active = frame.mode === 'play' || frame.mode === 'fall';
    const finished = frame.mode === 'finish' || frame.mode === 'complete';
    const delta = Math.max(0, Math.min(0.15, dt));
    if (entered) {
      if (finished) {
        if (this.finalOrigin < 0) this.finalOrigin = now;
        this.playFinale();
      } else if (this.finalOrigin >= 0 && frame.mode !== 'pause') {
        this.endFinale();
      }
      if (frame.mode === 'fall') this.hush = 0.52;
      if (frame.mode === 'menu') {
        this.stress = this.effort = this.gustKick = this.hush = 0;
      }
      this.previousMode = frame.mode;
      this.lastMix = -1;
    }
    if (entered || upper) this.requestAudio();
    this.previousAscent = frame.ascent;
    if (!this.wheel && frame.wheel && this.assets.has('foley')) this.startLayers();
    const pace = clamp((frame.speed ?? 0) / 7.35);
    const fatigue = 1 - Math.min(frame.stamina ?? 1, frame.grip ?? 1);
    const exposed = clamp((frame.ascent - 1) / 4);
    const risk = active ? clamp(Math.max(frame.danger ?? 0, fatigue * 0.67, frame.swinging ? 0.35 : 0)) : 0;
    const work = active ? clamp(pace * 0.73 + fatigue * 0.64 + (frame.climbing ? 0.52 : 0)) : 0;
    if (risk > 0.82 && this.stress < 0.58 && this.hush <= 0) this.hush = 0.45;
    this.stress += (risk - this.stress) * (1 - Math.exp(-delta * (risk > this.stress ? 5 : 1.55)));
    this.effort += (work - this.effort) * (1 - Math.exp(-delta * (work > this.effort ? 1.6 : 0.42)));
    this.hush = Math.max(0, this.hush - delta);
    this.gustKick = Math.max(0, this.gustKick - delta * 0.94);

    if (now - this.lastMix >= 0.028) {
      this.lastMix = now;
      const paused = frame.mode === 'pause';
      const failed = frame.mode === 'fail';
      const falling = clamp(-(frame.vertical ?? 0) / 17);
      const focus = 1 - 0.88 * clamp(this.hush * 3);
      const intensity = clamp(0.074 + 0.55 * exposed + 0.23 * pace + 0.52 * this.stress);
      const music = finished
        ? 0
        : frame.mode === 'menu'
          ? 0.75
          : paused
            ? 0.24
            : failed
              ? 0.115
              : 0.48 - 0.09 * intensity;
      const pulse = active ? 0.63 * intensity : 0;
      const duck = finished || this.hush > 0 ? 0.068 : paused || failed ? 0.14 : 0.65;
      if (this.theme) delay(this.theme.level.gain, music * focus, now, duck);
      if (this.pulse) delay(this.pulse.level.gain, pulse * focus, now, duck);
      if (this.finale) delay(this.finale.level.gain, paused ? 0.14 : 0.76, now, 0.096);

      const quiet = (paused ? 0.26 : failed ? 0.27 : finished ? 0.56 : 1) * (0.38 + 0.62 * focus);
      const gust = clamp(
        this.gustKick + (active ? 0.14 * pace + 0.66 * falling + 0.44 * Math.abs(frame.wind ?? 0) : 0)
      );
      if (this.wind) {
        delay(this.wind.level.gain, quiet * (0.22 + 0.13 * exposed), now, 0.21);
        delay(this.wind.source.playbackRate, 0.89 + exposed * 0.16 + 0.09 * gust, now, 0.38);
      }
      if (this.gust) {
        delay(this.gust.level.gain, quiet * (0.04 + 0.51 * gust), now, 0.125);
        delay(this.gust.source.playbackRate, 1.19 + 0.73 * gust, now, 0.23);
      }
      if (this.wheel) {
        this.wheel.base = frame.wheel && active ? 0.23 * quiet : 0;
        if (frame.wheel) this.wheel.anchor = frame.wheel;
      }
      for (const v of this.voices) if (v.anchor) this.localize(v, now);
    }
    if (this.volume.muted || !this.assets.has('foley')) return;
    if (active) this.movement(frame, delta, pace, now);
    if (active || frame.mode === 'menu') this.mountain(frame, delta, exposed);
  }

  private movement(f: SoundFrame, dt: number, pace: number, now: number) {
    this.footCooldown -= dt;
    const grounded = f.surface && f.surface !== 'air' && f.surface !== 'rope' && !f.climbing && !f.swinging;
    if (f.stridePhase !== undefined) {
      const foot = f.stridePhase < 0.5 ? 0 : 1;
      if (
        grounded &&
        pace > 0.045 &&
        this.lastFoot >= 0 &&
        foot !== this.lastFoot &&
        this.footCooldown <= 0 &&
        now - this.lastStep > 0.64
      )
        this.step(pace);
      this.lastFoot = grounded ? foot : -1;
    } else if (grounded && pace > 0.045) {
      const cadence = Math.min(3.84, Math.sqrt(pace) * 3.93);
      this.footPhase += cadence * dt;
      if (this.footPhase >= 1) {
        if (this.footCooldown <= 0 && now - this.lastStep > 0.64) this.step(pace);
        this.footPhase %= 1;
      }
    } else if (pace < 0.03) {
      this.footPhase = 0.72;
    }

    this.breathIn -= dt * (0.48 + 1.11 * this.effort);
    if (this.breathIn <= 0 && this.effort > 0.23) {
      this.breathIn = between(2.02, 2.39);
      const voice = f.voice === 'm' ? 0.877 : 1;
      this.hit(
        this.variant('breath', 3),
        0.027 + this.effort ** 2 * 0.139,
        (between(0.86, 0.99) + this.effort * 0.17) * voice,
        undefined,
        0,
        'effects'
      );
    }

    this.heartIn -= dt;
    if (this.heartIn <= 0 && this.stress > 0.21) {
      this.heartIn = 0.89 - 0.39 * this.stress;
      this.hit('heart', 0.052 + 0.49 * this.stress ** 1.55, 1 + this.stress * 0.17, undefined, 0, 'effects');
    }

    this.linkIn -= dt;
    this.timberIn -= dt;
    this.rubbleIn -= dt;
    if (this.linkIn <= 0 && (f.swinging || f.surface === 'iron')) {
      this.linkIn = between(0.88, 1.88);
      this.cue('chain', undefined, f.swinging ? 0.76 : 0.45);
    }
    if (this.timberIn <= 0 && (f.surface === 'wood' || f.surface === 'rope' || f.climbing)) {
      this.timberIn = between(2.5, 4.8);
      this.cue('creak', undefined, 0.6);
    }
    if (this.rubbleIn <= 0 && (f.surface === 'stone' || f.surface === 'gravel') && pace > 0.25) {
      this.rubbleIn = between(8, 15);
      const p = f.position;
      this.cue('gravel', { x: p.x + 2.25, y: p.y - 2.3, z: p.z - 1.1 }, 0.61);
    }
  }

  private mountain(f: SoundFrame, dt: number, exposed: number) {
    this.stormIn -= dt;
    this.courtIn -= dt;
    this.flapIn -= dt;
    this.cryIn -= dt;
    if (this.stormIn <= 0) {
      this.stormIn = between(41, 78);
      this.cue('thunder', { x: 160, y: 122, z: between(-375, 268) }, 0.66 + 0.32 * exposed);
    }
    if (this.courtIn <= 0) {
      this.courtIn = between(38, 61);
      this.hit('court', 0.18 - 0.093 * exposed, 1, academy, 212, 'ambience');
    }
    if (f.dragon) {
      const d = distance(f.dragon, f.position);
      if (this.flapIn <= 0 && d < 84) {
        this.flapIn = between(1.72, 2.44);
        this.hit(this.variant('wing', 2), 0.43, between(0.89, 1.11), f.dragon, 29, 'ambience');
      }
      if (this.cryIn <= 0) {
        this.cryIn = between(29, 52);
        this.hit(this.variant('roar', 2), 0.41, between(0.83, 1.06), f.dragon, 118, 'ambience');
      }
    }
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    this.aborter.abort();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
      document.removeEventListener('touchend', this.onTouch);
    }
    for (const v of this.voices) {
      v.source.onended = null;
      v.source.disconnect();
      v.level.disconnect();
      v.pan?.disconnect();
      v.filter?.disconnect();
    }
    this.voices.clear();
    this.assets.clear();
    this.pending.length = 0;
    this.theme = this.pulse = this.finale = this.wind = this.gust = this.wheel = undefined;
    this.decoder = undefined;
    this.buses = undefined;
    if (this.prepared) void this.prepared.close().catch(() => {});
    this.prepared = undefined;
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close().catch(() => {});
    this.ctx = undefined;
  }
}
