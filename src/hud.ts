import { $ } from './ui';
import { CHIMNEY, clamp, numerals, saves, WHEEL, wheelClearance, wheelTurn, wrap } from './sim/course';
import type { Run } from './sim/game';
import { clock, modeNames, type Result, type Settings } from './progress';
import type { Device } from './input';
import { presets } from './rider/pose';

const labels = {
  forward: ['W', 'Left stick', 'Left stick'],
  move: ['W A S D', 'Left stick', 'Left stick'],
  sprint: ['Shift', 'RT', 'Sprint'],
  jump: ['Space', 'A', 'Jump'],
  grab: ['E', 'X', 'Hand'],
  drop: ['Ctrl', 'B', 'Down'],
  dagger: ['Q', 'Y', 'Dagger'],
  left: ['A', 'Left', 'Left'],
  right: ['D', 'Right', 'Right'],
  turn: ['C', 'R3', 'Target'],
  look: ['Mouse', 'Right stick', 'Swipe']
};

export class Hud {
  private controls: Device | '' = '';
  private noticeTime = 0;
  private lastHint = '';
  private lastChapter = '';
  private splitCount = 0;
  private simTime = 0;
  private dialogue = 0;

  init(run: Run) {
    this.noticeTime = this.simTime = this.splitCount = 0;
    this.lastChapter = this.lastHint = '';
    this.dialogue = 0;
    $('banter').className = '';
    $('banter').textContent = '';
    $('notice').className = '';
    $('splits').innerHTML = '';
    $('hint').innerHTML = '';
    $('hint').className = '';
    $('hud').className = '';
    this.update(run, { hints: false } as Settings, this.controls || 'keys');
  }

  note(title: string, small = '', duration = 1.9) {
    this.noticeTime = this.simTime + duration;
    $('notice').className = 'visible';
    $('notice').innerHTML = (small ? '<small>' + small + '</small>' : '') + '<b>' + title + '</b>';
  }

  prompt(run: Run, device: Device, grabbing = false, sprinting = false) {
    const { s, row, state, lastFloor } = run;
    const k = (cmd: keyof typeof labels) =>
      '<kbd>' + labels[cmd][device === 'keys' ? 0 : device === 'pad' ? 1 : 2] + '</kbd>';
    const touch = device === 'touch';
    const catchAction = touch ? (grabbing ? 'Keep on' : 'Tap to catch') : 'Hold to catch';
    const gripCue = (action: string) =>
      k('grab') +
      ' ' +
      (touch ? (grabbing ? 'Keep on to ' : 'Tap to ') + action : action[0].toUpperCase() + action.slice(1));
    if (state === 'dead') return '';
    if (state === 'pull') return '';
    if (state === 'hang') return k('forward') + ' Pull up &nbsp; ' + k('drop') + ' Drop';
    if (state === 'rope') return run.reachingLine ? '' : k('forward') + ' Climb the rope';
    if (state === 'air' && run.rise < -0.35) {
      const near = run.nearbyLine(true);
      if (near)
        return touch
          ? gripCue('catch rope') + ' &nbsp; +30s'
          : k('grab') + ' Catch rope or ledge &nbsp; · &nbsp; Rope +30s';
      return gripCue('reach for an edge');
    }
    if (run.floor?.deck.form === 'stairs') return k('forward') + ' Follow the stairs';
    if (state === 'swing') {
      const swing = run.swing!;
      const go = run.stateTime >= (row === 1 ? 0.4 : 0.325) && swing.angle > 0.163 && swing.omega > -0.31;
      if (run.grip < 0.25) return k('jump') + ' Release before you slip';
      return go ? k('jump') + ' Release &nbsp; ' + k('grab') + ' ' + catchAction : k('forward') + ' Swing forward';
    }
    if ((row === 1 && s < 37.15) || (row === 2 && s < 23.56)) {
      if (state === 'air') return k('grab') + ' ' + catchAction;
      return (
        k('jump') +
        ' Jump from the edge &nbsp; ' +
        k('grab') +
        ' ' +
        (device === 'touch' ? (grabbing ? 'Keep on' : 'Tap to grab') : 'Hold to grab')
      );
    }
    const rhythm = (iron: boolean) => {
      const first = iron ? 'ironBase' : 'quarry',
        final = iron ? 'iron2' : 'pillar3';
      if (sprinting) {
        const slow = k('sprint') + (touch ? ' Tap to slow' : ' Release to slow');
        if (iron && state === 'air' && run.lastHook === 9 && s < 27.26)
          return slow + ' &nbsp; ' + k('jump') + ' Jump as you land';
        if (run.floor?.deck.id === first) return slow + ' &nbsp; ' + k('jump') + ' Just before the edge';
      }
      if (run.floor?.deck.id === first) return k('jump') + ' Jump just before the edge &nbsp; · &nbsp; Normal pace';
      if (lastFloor?.id === final && state === 'air') return k('grab') + ' ' + catchAction;
      if (run.floor && Math.hypot(run.v.x - run.floor.vx, run.v.z - run.floor.vz) < 0.6) {
        return k('forward') + ' + ' + k('jump') + ' Jump forward &nbsp; ' + k('grab') + ' ' + catchAction;
      }
      return device === 'touch'
        ? k('jump') + ' Tap as you land &nbsp; · &nbsp; Let go of stick to stop'
        : k('jump') + ' Jump as you land &nbsp; · &nbsp; Release ' + k('forward') + ' to stop';
    };
    if (row === 2 && s < 38.82) return rhythm(true);
    if (row === 3) {
      if (state === 'brace')
        return device === 'touch'
          ? 'Hold forward and tap ' + k('jump') + ' repeatedly'
          : 'Hold ' +
              k('forward') +
              ' &nbsp; · &nbsp; Alternate ' +
              k('left') +
              ' ' +
              k('right') +
              ' or tap ' +
              k('jump') +
              ' repeatedly';
      if (s < 15.76)
        return (
          k('sprint') +
          (device === 'touch'
            ? sprinting
              ? ' Keep on across the gaps'
              : ' Tap to cross the gaps'
            : ' Sprint over the gaps')
        );
      if (s < CHIMNEY.end && run.p.y < CHIMNEY.top - 0.5) {
        // From this ascent the outside of the mountain is on the left.
        const side = run.p.x - CHIMNEY.x;
        if (s >= CHIMNEY.begin - 0.48 && Math.abs(side) >= CHIMNEY.braceReach) {
          if (side >= CHIMNEY.outerWall) {
            if (s < CHIMNEY.end - 1.6) return k('forward') + ' Approach the rope &nbsp; +30s';
            return gripCue('catch the rope') + ' &nbsp; +30s';
          }
          if (side < 0 && s > CHIMNEY.begin - 0.15) return 'Back up and move left to the gap';
          if (side > 1.2) return k('left') + ' Move left toward the rope &nbsp; +30s';
          return side > 0 ? k('right') + ' Move right to the gap' : k('left') + ' Move left to the gap';
        }
        if (side > 1.31) return k('forward') + ' Approach the rope &nbsp; +30s';
        return gripCue(touch ? 'brace' : 'brace between the walls');
      }
    }
    if (row === 4) {
      if (state === 'dagger')
        return k('forward') + ' Pull on the blade &nbsp; ' + k('jump') + ' Leap &nbsp; ' + gripCue('catch');
      if (state === 'slide')
        return run.high.angle > 0.83 ? k('dagger') + ' Arrest your slide' : 'Back up, then sprint from the line';
      if (s > 26.09) return 'Reach the field';
      if (run.high.needRunUp && state === 'ground' && s < 21.86) return 'Back up, then sprint from the line';
      if (state === 'air') return gripCue('catch the ledge');
      if (run.high.angle > 1.04)
        return k('jump') + ' Leap &nbsp; ' + gripCue('catch') + ' &nbsp; · &nbsp; ' + k('dagger') + ' Plant blade';
      if (s > 14) return k('jump') + ' Jump at the gold band &nbsp; ' + k('grab') + ' ' + catchAction;
      return (
        k('sprint') +
        (touch ? (sprinting ? ' Keep on' : ' Tap to sprint') : ' Build speed') +
        ' &nbsp; · &nbsp; ' +
        k('dagger') +
        ' to climb the wall'
      );
    }
    if (row === 0) {
      if (s < 3 && !run.started && device === 'touch')
        return k('move') + ' Move &nbsp; ' + k('sprint') + ' Toggle &nbsp; ' + k('look') + ' Look';
      if (s < 3 && !run.started)
        return k('move') + ' Move &nbsp; ' + k('sprint') + ' Sprint &nbsp; ' + k('look') + ' Look';
      if (s < 7.57) {
        if (Math.abs(run.balance) > 0.29) {
          const side = run.balance > 0 ? 'left' : 'right';
          return (device === 'keys' ? k(side) + ' Tap ' : k('move') + ' Nudge ') + side;
        }
        return (
          k('sprint') +
          (touch
            ? sprinting
              ? ' Keep on &nbsp; · &nbsp; Balance'
              : ' Tap to sprint'
            : ' Sprint across &nbsp; · &nbsp; Keep your balance')
        );
      }
      if (s < 27) return rhythm(false);
      if (s < 30.96) return k('forward') + ' Walk up to the wheel';
      if (s < 31.83) {
        // Leave enough clearance for the rider to get through from a standstill.
        const open =
          s > 31.22 || (wheelClearance(1, 2.8, run.time) > 0.025 && wheelClearance(1, 2.8, run.time + 0.28) > 0);
        return open ? k('forward') + ' Through the opening' : 'Wait for the opening';
      }
      if (s < 37.81 && state !== 'air') {
        const a = wrap(wheelTurn(run.time));
        const v = Math.max(0, -run.v.z);
        const projected = s + v * 0.234 + (v * v) / 62;
        if (s < WHEEL.mark - 0.29 && v < 0.68) return 'Step up to the gold strip';
        if (s < WHEEL.mark - 0.29 && projected < WHEEL.mark + 0.15) return 'Stop at the gold strip';
        if (v > 1.21 && s < 35.87) return 'Stop here';
        if (a > 1.77 && a < 2.47) {
          return touch
            ? k('jump') + ' Jump forward &nbsp; ' + k('grab') + ' ' + catchAction
            : k('forward') + ' + ' + k('jump') + ' Jump forward &nbsp; ' + k('grab') + ' Hold to catch';
        }
        return 'Wait for the gap to swing down';
      }
    }
    return '';
  }

  update(r: Run, prefs: Settings, device: Device, pb?: Result, grabbing = false, sprinting = false) {
    if (this.controls !== device) {
      this.controls = device;
      $('controls').innerHTML =
        device === 'keys' ? '<kbd>Esc</kbd> Pause' : device === 'pad' ? '<kbd>Menu</kbd> Pause' : '';
    }
    const flight = r.row,
      id = saves[r.checkpoint];
    const name = r.floor?.deck.form === 'stairs' ? 'Switchback' : (id?.name ?? '');
    if (this.lastChapter !== flight + name) {
      $('roman').textContent = numerals[flight];
      $('flight').textContent = 'Ascent ' + numerals[flight];
      $('obstacle').textContent = name;
      this.lastChapter = flight + name;
    }
    const now = (this.simTime = r.time);
    if (this.noticeTime && now > this.noticeTime) {
      $('notice').className = '';
      this.noticeTime = 0;
    }
    {
      $('timer').textContent = clock(r.total, r.mode !== 'practice');
      $('penalty').textContent = r.penalties ? '+' + r.penalties + 's' : modeNames[r.mode];
      $('penalty').classList.toggle('paid', r.penalties > 0);
    }
    if (r.mode === 'trial' && this.splitCount !== r.splits.length) {
      this.splitCount = r.splits.length;
      $('splits').innerHTML = r.splits
        .map((t, n) => {
          const best = pb?.splits[n],
            gap = best ? t - best : 0;
          return `<div><em>${numerals[n]}</em>${clock(t)}${best ? ` <b class="${gap > 0 ? 'late' : 'early'}">${gap <= 0 ? '−' : '+'}${Math.abs(gap).toFixed(1)}</b>` : ''}</div>`;
        })
        .join('');
    }
    const stamina = $('lungs'),
      grip = $('hands');
    stamina.style.setProperty('--bar', String(r.stamina));
    grip.style.setProperty('--bar', String(r.grip));
    grip.classList.toggle(
      'shown',
      r.grip < 0.996 || ['swing', 'hang', 'brace', 'rope', 'dagger', 'pull'].includes(r.state)
    );
    grip.classList.toggle('danger', r.grip < 0.28);
    stamina.classList.toggle('danger', r.stamina < 0.28);
    $('balance').classList.toggle(
      'visible',
      r.floor?.deck.form === 'log' || r.floor?.deck.form === 'post' || r.floor?.deck.form === 'iron'
    );
    $('balance').style.setProperty('--balance', clamp(r.balance, -1, 1) * 48 + '%');
    // Only cadets waiting on the starting platform can hear this exchange.
    const line =
      prefs.hints && r.mode === 'practice' && !r.started && r.checkpoint === 0 && now > 1.25 && now < 7.9
        ? now < 4.17
          ? 1
          : now > 4.52
            ? 2
            : 0
        : 0;
    if (line !== this.dialogue) {
      this.dialogue = line;
      const actor = presets[line === prefs.preset ? 0 : line].name.split(' ')[0];
      const words = line === 1 ? 'I can’t even see where it ends.' : 'Look at the first landing. That’s all you need.';
      if (line) $('banter').innerHTML = '<b>' + actor + '</b> ' + words;
      $('banter').className = line ? 'visible' : '';
    }
    const hint = prefs.hints ? this.prompt(r, device, grabbing, sprinting) : '';
    if (hint !== this.lastHint) {
      this.lastHint = hint;
      $('hint').innerHTML = hint;
      $('hint').className = hint ? 'visible' : '';
    }
    $('touchpad').classList.toggle('blade', flight === 4);
    $('touchpad').classList.toggle('can-drop', r.state !== 'ground' && r.state !== 'air' && r.state !== 'slide');
    $('touchpad').classList.toggle('suspended', ['swing', 'hang', 'rope', 'brace'].includes(r.state));
  }
}
