/** Input plan developed on the same fixed-step motion model as the browser.
 * Outputs only timed buttons. The browser never imports this file. */
import { neutral, Run, type Input, type Mode } from '../src/sim/game';
import { CHIMNEY, sideLine, wheelTurn, wrap } from '../src/sim/course';

const codes = {
  w: 'forward',
  a: 'left',
  d: 'right',
  s: 'back',
  shift: 'sprint',
  e: 'grab',
  space: 'jump',
  ctrl: 'drop',
  q: 'dagger'
};
export type Key = keyof typeof codes;
export const keyboard = (keys: Key[], yaw: number): Input =>
  ({
    ...neutral(),
    yaw,
    forward: +keys.includes('w') - +keys.includes('s'),
    right: +keys.includes('d') - +keys.includes('a'),
    ...{
      sprint: keys.includes('shift'),
      jump: keys.includes('space'),
      grab: keys.includes('e'),
      drop: keys.includes('ctrl'),
      dagger: keys.includes('q')
    }
  }) as Input;

export function plan(
  opts: {
    mode?: Mode;
    checkpoint?: number;
    end?: string;
    log?: boolean;
    rope?: boolean;
    blade?: boolean;
    intro?: number;
    orbTime?: number;
    barTime?: number;
    angle?: number;
    precise?: number;
    simple?: boolean;
    watch?: (r: Run, tick: number) => void;
  } = {}
) {
  const r = new Run(opts.mode ?? 'presentation', opts.checkpoint ?? 0);
  let current: Key[] = [],
    last = '',
    attempt = 0,
    done = false;
  const inputs: { tick: number; keys: Key[] }[] = [],
    visits: { tick: number; place: string; x: number; y: number; z: number }[] = [];
  const goals = [10.81, 14.34, 17.91, 21.49, 25.04].map(x => x + (opts.precise ?? 0));
  let n = 0,
    upto = 0,
    iron = 0,
    leapt = false,
    knife = false;
  const ironLeaps = [26.68, 30.02, 33.42, 36.92];
  for (let tick = 0; tick < 120 * 240; tick++) {
    const names: Key[] = [];
    const { s, row } = r;
    if (tick >= (opts.intro ?? 0)) {
      if (row === 0) {
        if ((opts.checkpoint ?? 0) === 2) n = goals.length;
        if (s < 7.79) names.push('shift');
        names.push('w');
        if (!attempt && s > 8.03 && s < 9) {
          attempt = tick + 16;
        }
        if (attempt > tick) names.push('a');
        if (n < goals.length && s >= goals[n]) {
          names.push('space');
          n++;
        }
        if (n === goals.length && s >= 35.28 && s < 36.23 && r.state === 'ground') {
          const a = wrap(wheelTurn(r.time));
          if (a >= 1.98 && a < 2.26) {
            names.push('space');
          } else names.splice(names.indexOf('w'), 1);
        }
      } else if (row === 1 || row === 2) {
        names.push('w');
        const sphere = row === 1;
        if (s < (sphere ? 37.15 : 23.56) && r.floor?.deck.form !== 'stairs') {
          names.push('e');
          if (
            (r.state === 'swing' && r.stateTime >= (sphere ? (opts.orbTime ?? 0.501) : (opts.barTime ?? 0.44))) ||
            (r.floor?.deck.id === (sphere ? 'launch' : 'barStart') && s > (sphere ? 5.06 : 3.58))
          )
            names.push('space');
        }
        if (!sphere && iron < 4 && s >= ironLeaps[iron]) {
          names.push('space');
          iron++;
        }
      } else if (row === 3) {
        names.push('w');
        if (s < 16.66) names.push('shift');
        if (s > 18.9) names.push('e');
        if ((opts.rope || !opts.simple) && s > 16.1 && s < 19.89 && r.state === 'ground') {
          const error = (opts.rope ? sideLine.x : CHIMNEY.x) - r.p.x - r.v.x * 0.085;
          if (Math.abs(error) > 0.095) names.push(error > 0 ? 'a' : 'd');
        }
        if (r.state === 'brace') names.push(Math.floor(r.stateTime / 0.46) % 2 === 0 ? 'a' : 'd');
        if (opts.rope && s > 25.08 && s < 27.86 && r.p.x > CHIMNEY.x + 0.27) names.push('d');
      } else {
        names.push('w', 'shift', 'e');
        if (r.floor?.deck.form === 'ramp' && r.high.angle > (opts.angle ?? 1.21) && !leapt && !knife) {
          if (opts.blade) {
            names.push('q');
            knife = true;
          } else {
            names.push('space');
            leapt = true;
          }
        }
        if (r.state === 'dagger' && r.stateTime > 0.61 && !leapt) {
          names.push('space');
          leapt = true;
        }
      }
    }
    if (names.join() !== current.join()) {
      inputs.push({ tick, keys: names });
      current = names;
    }
    if (tick === 0 || !current.includes('space')) upto = tick;
    const i = keyboard(names, r.facing);
    r.tick(i);
    const where = r.state === 'won' ? 'won' : (r.floor?.deck.id ?? r.state);
    if (where !== last) {
      visits.push({ tick, place: where, x: r.p.x, y: r.p.y, z: r.p.z });
      if (opts.log)
        console.log(
          tick,
          (tick / 120).toFixed(2),
          where,
          r.s.toFixed(2),
          r.p.x.toFixed(2),
          r.p.y.toFixed(2),
          r.v.z.toFixed(2)
        );
      last = where;
    }
    opts.watch?.(r, tick);
    r.events = [];
    if (where === opts.end) {
      done = true;
      break;
    }
    if (r.state === 'dead' || r.state === 'won' || (tick > 2100 && visits.at(-1)!.tick < tick - 1760)) {
      done = r.state === 'won';
      break;
    }
  }
  return { r, inputs, visits, done, upto };
}
