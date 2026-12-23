import { clamp, saves, wrap, type Point } from './sim/course';
import type { Mode, Run } from './sim/game';
import { LIAM, presets, type RiderPose, type RiderState } from './rider/pose';

export const STORE_KEY = 'gauntlet.v1';
const ECHO_KEY = STORE_KEY + '.echo';

export interface Settings {
  preset: number;
  sensitivity: number;
  invertY: boolean;
  reducedMotion: boolean;
  hints: boolean;
  ghost: boolean;
  quality: number;
  master: number;
  music: number;
  effects: number;
  ambience: number;
  muted: boolean;
}

export interface Result {
  time: number;
  penalties: number;
  splits: number[];
  date: number;
}

export interface Stats {
  attempts: number;
  finishes: number;
  falls: number;
  rescues: number;
  best?: Result;
}

export type Profile = { settings: Settings; unlocked: number; stats: Record<Mode, Stats> };
const defaults = (): Settings => ({
  preset: 0,
  sensitivity: 1,
  invertY: false,
  reducedMotion: matchMedia('(prefers-reduced-motion:reduce)').matches,
  hints: true,
  ghost: true,
  quality: -1,
  master: 0.83,
  music: 0.74,
  effects: 0.89,
  ambience: 0.79,
  muted: false
});
const stats = (): Stats => ({ attempts: 0, finishes: 0, falls: 0, rescues: 0 });
export const modeNames: Record<Mode, string> = {
  practice: 'Practice',
  trial: 'Time Trial',
  presentation: 'Presentation Day'
};
const pad = (n: number) => ('0' + n).slice(-2);

export function clock(seconds: number, centis = true) {
  // Subtracting the error of repeated 1/120 s integration avoids losing a
  // centisecond at an exact split such as 11.65 s.
  seconds = Math.floor(seconds * 100 + 1e-6) / 100;
  if (seconds >= 3600)
    return Math.floor(seconds / 3600) + '∶' + pad(Math.floor(seconds / 60) % 60) + '∶' + pad(Math.floor(seconds % 60));
  return (
    pad(Math.floor(seconds / 60)) +
    ':' +
    pad(Math.floor(seconds % 60)) +
    (centis ? '.' + pad(Math.round(seconds * 100) % 100) : '')
  );
}

function trimNumber(n: unknown, low: number, high: number, fallback: number) {
  return typeof n === 'number' && Number.isFinite(n) ? clamp(n, low, high) : fallback;
}

export class Journal {
  data: Profile = {
    settings: defaults(),
    unlocked: 0,
    stats: { practice: stats(), presentation: stats(), trial: stats() }
  };
  persistent = true;

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!saved) return;
      const settings = this.data.settings;
      for (const k of Object.keys(settings) as (keyof Settings)[]) {
        const value = saved.settings?.[k];
        if (k === 'preset' || typeof value !== typeof settings[k]) continue;
        if (typeof value === 'number') {
          const lo = k === 'quality' ? -1 : k === 'sensitivity' ? 0.25 : 0;
          const hi = k === 'quality' ? 3 : k === 'sensitivity' ? 2.8 : 1;
          const n = trimNumber(value, lo, hi, 0);
          Object.assign(settings, { [k]: k === 'quality' ? Math.round(n) : n });
        } else if (typeof value === 'boolean') Object.assign(settings, { [k]: value });
      }
      this.data.unlocked = Math.trunc(trimNumber(saved.unlocked, 0, saves.length - 1, 0));
      for (const mode of ['practice', 'presentation', 'trial'] as const) {
        const record = saved.stats?.[mode],
          current = this.data.stats[mode];
        if (!record) continue;
        for (const key of ['attempts', 'falls', 'rescues', 'finishes'] as const)
          current[key] = Math.floor(trimNumber(record[key], 0, 1e8, 0));
        const r = record.best;
        if (
          r &&
          Number.isFinite(r.time) &&
          r.time > 0 &&
          Array.isArray(r.splits) &&
          r.splits.length === 5 &&
          r.splits.every(
            (v: unknown, i: number) =>
              typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= r.time + 0.001 && (!i || v > r.splits[i - 1])
          )
        )
          current.best = {
            time: r.time,
            splits: r.splits,
            penalties: trimNumber(r.penalties, 0, r.time, 0),
            date: trimNumber(r.date, 0, 1e14, 0)
          };
      }
      // Restore only after validating the records that grant the bonus rider.
      const savedRider = saved.settings?.preset;
      if (this.canRide(savedRider)) settings.preset = savedRider;
    } catch {
      this.persistent = false;
    }
  }

  canRide(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= presets.length) return false;
    // A best is saved only for a run from the start. Finishes also include
    // checkpoint practice, so that count cannot be used for this award.
    return index !== LIAM || Object.values(this.data.stats).some(record => !!record.best);
  }

  save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.data));
      this.persistent = true;
    } catch {
      this.persistent = false;
    }
  }

  finish(run: Run, track: Echo, fullCourse: boolean) {
    const record = this.data.stats[run.mode];
    record.finishes++;
    let best = false;
    if (fullCourse && (!record.best || run.total < record.best.time)) {
      best = true;
      record.best = { time: run.total, splits: [...run.splits], penalties: run.penalties, date: Date.now() };
      if (run.mode === 'trial') track.store(run.total, this.data.settings.preset);
    }
    this.save();
    return best;
  }
}

const states: RiderState[] = [
  'idle',
  'move',
  'jump',
  'fall',
  'land',
  'balance',
  'hang',
  'swing',
  'climb',
  'pull',
  'slide',
  'recover',
  'win',
  'exhausted',
  'crouch',
  'brace',
  'dagger',
  'rope'
];

export class Echo {
  samples: number[][] = [];
  index = 0;
  preset = 0;
  nextFrame = 0;

  record(r: Run, pose: RiderPose) {
    if (r.mode !== 'trial' || !r.started || r.elapsed < this.nextFrame || this.samples.length > 36000) return;
    this.nextFrame = r.elapsed + 0.066;
    const row = [
      r.total,
      r.p.x,
      r.p.y,
      r.p.z,
      r.yaw,
      states.indexOf(pose.state ?? 'idle'),
      r.speed,
      r.v.y,
      r.lean,
      r.progress
    ];
    this.samples.push(row.map(n => Math.round(n * 1000)));
  }

  store(time: number, preset: number) {
    try {
      localStorage.setItem(ECHO_KEY, JSON.stringify({ v: 1, time, preset, samples: this.samples }));
    } catch {}
  }

  load(best?: Result) {
    if (!best) return false;
    try {
      const r = JSON.parse(localStorage.getItem(ECHO_KEY) || 'null');
      if (
        !r ||
        r.v !== 1 ||
        r.time !== best.time ||
        !Number.isInteger(r.preset) ||
        !Array.isArray(r.samples) ||
        !r.samples.length ||
        r.samples.length > 36001
      )
        return false;
      if (
        !r.samples.every(
          (s: unknown, i: number) =>
            Array.isArray(s) &&
            s.length === 10 &&
            s.every(Number.isFinite) &&
            s[0] >= 0 &&
            s[0] <= best.time * 1000 + 1 &&
            (!i || s[0] > r.samples[i - 1][0]) &&
            states[s[5] / 1000] !== undefined &&
            s.slice(1, 4).every(v => Math.abs(v) < 1e6)
        )
      )
        return false;
      if (!presets[r.preset]) return false;
      this.preset = r.preset;
      this.samples = r.samples;
      this.index = 0;
      return true;
    } catch {
      return false;
    }
  }

  sample(time: number): { pos: Point; yaw: number; pose: RiderPose } | undefined {
    const t = time * 1000,
      frames = this.samples;
    if (!frames.length || t > frames[frames.length - 1][0]) return;
    if (t < frames[this.index][0]) this.index = 0;
    while (this.index + 1 < frames.length && frames[this.index + 1][0] <= t) this.index++;
    const a = frames[this.index],
      b = frames[Math.min(this.index + 1, frames.length - 1)];
    if (b[0] - a[0] > 700) return;
    const alpha = clamp((t - a[0]) / Math.max(1, b[0] - a[0]));
    const lerp = (i: number) => (a[i] + (b[i] - a[i]) * alpha) * 0.001;
    return {
      pos: { x: lerp(1), y: lerp(2), z: lerp(3) },
      yaw: a[4] * 0.001 + wrap((b[4] - a[4]) * 0.001) * alpha,
      pose: { state: states[a[5] / 1000], speed: lerp(6), vertical: lerp(7), balance: lerp(8), progress: lerp(9) }
    };
  }
}
