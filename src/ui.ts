import { type Device } from './input';
import { clock, Journal, modeNames, type Settings } from './progress';
import { LIAM, presets } from './rider/pose';
import { bondFor, bondLabel } from './drake/bonds';
import { DragonPortrait } from './drake/portrait';
import { Roster } from './rider/roster';
import { numerals, saves } from './sim/course';
import type { Mode, Run } from './sim/game';
import { crestRule, icon, wingArrow, wordmark, type Glyph } from './glyphs';
import { crest } from './emblem';

export type Screen =
  | 'home'
  | 'practice'
  | 'settings'
  | 'help'
  | 'credits'
  | 'riders'
  | 'stats'
  | 'play'
  | 'paused'
  | 'failed'
  | 'results'
  | 'cinema'
  | 'bond';

interface Hooks {
  start: (mode: Mode, cp: number) => void;
  view: (screen: Screen, prev: Screen) => void;
  select: (preset: number) => Promise<boolean>;
  apply: (key: keyof Settings) => void;
  resume: () => void;
  retry: () => void;
  sfx: (event: 'hover' | 'select' | 'back') => void;
  skip: () => void;
  error: (msg: string) => void;
}

const button = (id: string, title: string, cls = '', extra = '') =>
  `<button type="button" data-act="${id}" class="${cls}" ${extra}>${wingArrow}<span>${title}</span></button>`;
const utility = (id: string, g: Glyph, name: string) =>
  `<button type="button" data-act="${id}" class="utility" aria-label="${name}" title="${name}">${icon(g)}</button>`;
const key = (s: string) => `<kbd>${s}</kbd>`;
const tips = [
  [
    'Rotating Log',
    'Sprint straight across. If the log rolls you right, tap left. Jump from the last section if you start to slip.'
  ],
  [
    'Granite Pillars',
    'Run at a normal pace. Jump a stride before the edge, then tap Jump as your feet touch each stone. Release movement on landing to stop and line up your next leap.'
  ],
  [
    'Turning Wheel',
    'Walk up to the rim and wait for the gap. Use a normal run inside. Stop on the gold strip, then jump forward as the opening drops on the far side.'
  ],
  ['Hanging Spheres', 'Jump with Grab held. Swing forward and press Jump again as you move past the chain.'],
  ['Swinging Bars', 'Keep Grab active for the next catch. Swing back and forward to build speed.'],
  [
    'Iron Pillars',
    'Land near the middle and jump again as you land. The iron sways, so keep your pace even. You can let go of forward to steady yourself.'
  ],
  ['Spinning Posts', 'Sprint over the crowns. Correct your footing as each roller changes direction.'],
  [
    'Chimney',
    'Grab between the walls. Push forward and alternate left and right, or tap Jump to drive upward. The left rope costs 30 seconds.'
  ],
  [
    'Final Ramp',
    'Sprint from the starting line and leap high on the curve. Hold Grab for the rim or use the dagger against the timber.'
  ]
];
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class Interface {
  screen: Screen = 'home';
  stack: Screen[] = [];
  device: Device = 'keys';
  selection = 0;
  readonly roster = new Roster();
  readonly portrait = new DragonPortrait();
  entrant = 0;
  bonusEarned = false;
  private loadingRider?: Promise<boolean>;
  private riderFailed = false;
  run?: Run;
  best = false;
  autoQuality = 2;
  helpTab = 0;
  focusId = '';
  private lastHover = 0;
  private chapter = -1;

  constructor(
    readonly journal: Journal,
    readonly hooks: Hooks
  ) {
    const el = $('screen');
    el.addEventListener('click', event => {
      const b = (event.target as Element)?.closest<HTMLButtonElement>('button[data-act]');
      if (!b || b.disabled) return;
      this.act(b.dataset.act!);
    });
    el.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      const b = (e.target as Element).closest<HTMLButtonElement>('button[data-act]');
      if (!b || b.disabled || b.classList.contains('active')) return;
      this.highlight(b, false);
    });
    el.addEventListener('focusin', e => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button[data-act]');
      if (b) this.highlight(b, false);
    });
    el.addEventListener('input', e => {
      const field = e.target as HTMLInputElement;
      if (!field.dataset.key) return;
      const name = field.dataset.key as keyof Settings;
      const value = field.type === 'checkbox' ? field.checked : Number(field.value);
      Object.assign(this.journal.data.settings, { [name]: value });
      this.range(field);
      this.hooks.apply(name);
      this.journal.save();
    });
    document.addEventListener('fullscreenchange', () => this.updateUtilities());
    document.addEventListener('keydown', e => {
      if (e.repeat || this.screen === 'play' || e.altKey || e.metaKey) return;
      if (this.screen === 'cinema') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.hooks.skip();
        }
        return;
      }
      if (this.screen === 'results' && e.code === 'KeyV') {
        this.act('inspect');
        return;
      }
      if (this.screen === 'bond') {
        if (e.code === 'KeyZ') {
          this.act('distance');
          return;
        }
        if (e.code === 'KeyV') {
          this.act('partner');
          return;
        }
        if (e.code === 'KeyA' || e.code === 'KeyD') {
          this.portrait.turn(e.code === 'KeyA' ? -0.3 : 0.3, 0);
          return;
        }
      }
      if (this.screen === 'riders') {
        if (e.code === 'KeyV') {
          this.act('model');
          return;
        }
        if (e.code === 'KeyZ' && this.roster.model) {
          this.roster.toggleZoom();
          return;
        }
        if (this.roster.model && (e.code === 'KeyA' || e.code === 'KeyD')) {
          this.roster.yaw += ((e.code === 'KeyA' ? -1 : 1) * Math.PI) / 6;
          return;
        }
      }
      if (e.code === 'PageDown' || e.code === 'PageUp') {
        const content = document.querySelector<HTMLElement>('.pages,.score');
        if (content) {
          e.preventDefault();
          content.scrollBy({
            top: content.clientHeight * 0.76 * (e.code === 'PageUp' ? -1 : 1),
            behavior: this.journal.data.settings.reducedMotion ? 'instant' : 'smooth'
          });
        }
        return;
      }
      if ((e.target as HTMLElement).matches('select,input')) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        this.pad(e.key.slice(5).toLowerCase() as 'up' | 'down' | 'left' | 'right');
      } else if ((e.key === 'Enter' || e.key === ' ') && !(e.target as HTMLElement).matches('button')) {
        e.preventDefault();
        this.pad('ok');
      }
    });
    this.paintTouch();
    this.selection = journal.data.settings.preset;
  }

  private range(input: HTMLInputElement) {
    if (input.type !== 'range') return;
    const v = +input.value;
    input.style.setProperty('--value', (100 * (v - Number(input.min))) / (Number(input.max) - Number(input.min)) + '%');
    const out = input.parentElement?.querySelector('output');
    if (out) out.textContent = input.dataset.key === 'sensitivity' ? v.toFixed(2) + '×' : Math.round(v * 100) + '%';
  }

  setDevice(d: Device) {
    this.device = d;
    document.body.dataset.input = d;
    if (this.screen === 'help' && this.helpTab === 0) this.render();
  }

  private paintTouch() {
    const touch = (code: string, g: Glyph, title: string) =>
      `<button class="touch" data-code="${code}" aria-label="${title}">${icon(g)}</button>`;
    $('touchpad').innerHTML =
      `<div id="stick"><i id="nub"></i></div>` +
      touch('Space', 'jump', 'Jump or release') +
      touch('KeyE', 'grab', 'Grab') +
      touch('ShiftLeft', 'sprint', 'Sprint') +
      touch('KeyQ', 'dagger', 'Dagger') +
      touch('ControlLeft', 'drop', 'Drop') +
      touch('KeyC', 'aim', 'Face the course') +
      touch('Escape', 'pause', 'Pause') +
      touch('KeyR', 'replay', 'Retry');
  }

  show(screen: Screen, remember = false) {
    const prev = this.screen;
    if (remember) this.stack.push(prev);
    if (screen === 'home' || screen === 'play' || screen === 'paused' || screen === 'failed' || screen === 'results')
      this.stack = [];
    this.screen = screen;
    this.render();
    this.hooks.view(screen, prev);
  }

  private highlight(b: HTMLElement, focus: boolean) {
    const el = $('screen');
    const old = el.querySelector<HTMLElement>('.active');
    if (old === b) return;
    if (old) old.classList.remove('active');
    b.classList.add('active');
    if (focus) {
      b.focus({ preventScroll: true });
      b.scrollIntoView({ block: 'nearest' });
    } else if (document.activeElement instanceof HTMLButtonElement && document.activeElement !== b)
      document.activeElement.blur();
    if (performance.now() - this.lastHover > 66) {
      this.hooks.sfx('hover');
      this.lastHover = performance.now();
    }
  }

  pad(command: 'up' | 'down' | 'ok' | 'back' | 'left' | 'right', repeat = false): void {
    if (this.screen === 'play') return;
    if (command === 'back') {
      this.back();
      return;
    }
    if (this.screen === 'cinema') {
      if (command === 'ok') this.hooks.skip();
      return;
    }
    const els = Array.from(
      $('screen').querySelectorAll<HTMLElement>('button:not(:disabled),input,select,a[href]')
    ).filter(el => el.offsetWidth);
    if (!els.length) return;
    let k = els.findIndex(el => el === document.activeElement);
    if (k < 0) k = els.findIndex(el => el.classList.contains('active'));
    if (k < 0) k = 0;
    if (command === 'ok') {
      if (els[k] instanceof HTMLSelectElement) return this.pad('right');
      els[k].click();
    } else if ((command === 'left' || command === 'right') && els[k].matches('input,select')) {
      const item = els[k] as HTMLInputElement | HTMLSelectElement;
      // Discrete choices should never cycle while a stick is held. Sliders
      // and lists can still repeat without a trip back through neutral.
      if (repeat && item.type !== 'range') return;
      const d = command === 'left' ? -1 : 1;
      if (item instanceof HTMLSelectElement)
        item.selectedIndex = (item.selectedIndex + d + item.options.length) % item.options.length;
      else if (item.type === 'checkbox') item.checked = !item.checked;
      else d > 0 ? item.stepUp(3) : item.stepDown(3);
      item.dispatchEvent(new Event('input', { bubbles: true }));
    } else if ((command === 'left' || command === 'right') && this.screen === 'riders') {
      this.act(command === 'left' ? 'prev' : 'next');
      // After cycling, Enter or the gamepad's primary button confirms the
      // visible rider. On a locked preview it stays on the same portrait.
      const target = this.journal.canRide(this.selection) ? '[data-act=choose]' : '.pips .current';
      this.highlight($('screen').querySelector<HTMLElement>(target)!, true);
    } else this.highlight(els[(k + (command === 'up' || command === 'left' ? -1 : 1) + els.length) % els.length], true);
  }

  back() {
    if (this.screen === 'paused') {
      this.hooks.resume();
      return;
    }
    if (this.screen === 'cinema') {
      this.hooks.skip();
      return;
    }
    if (this.screen === 'play' || this.screen === 'home') return;
    if (this.screen === 'riders') {
      this.loadingRider = undefined;
      this.riderFailed = false;
      void this.hooks.select(this.journal.data.settings.preset);
    }
    this.hooks.sfx('back');
    this.show(this.stack.pop() ?? 'home');
  }

  act(action: string) {
    if (action === 'back') {
      this.back();
      return;
    }
    this.hooks.sfx('select');
    if (action.startsWith('cp-')) return this.hooks.start('practice', Number(action.slice(3)));
    if (action.startsWith('rider-')) {
      const next = Number(action.slice(6));
      if (!Number.isInteger(next) || !presets[next] || next === this.selection) return;
      this.selection = next;
      this.preview();
      return;
    }
    switch (action) {
      case 'begin':
        this.hooks.start('practice', 0);
        return;
      case 'presentation':
      case 'trial':
        this.hooks.start(action, 0);
        return;
      case 'resume':
        this.hooks.resume();
        return;
      case 'retry':
        this.hooks.retry();
        return;
      case 'again':
        this.hooks.start(this.run?.mode ?? 'practice', 0);
        return;
      case 'home':
        this.show('home');
        return;
      case 'mute': {
        const s = this.journal.data.settings;
        s.muted = !s.muted;
        this.journal.save();
        this.hooks.apply('muted');
        this.updateUtilities();
        return;
      }
      case 'fullscreen': {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else
          document.documentElement
            .requestFullscreen?.()
            .catch(() => this.hooks.error('Fullscreen is unavailable in this browser.'));
        return;
      }
      case 'riders':
        this.selection = this.journal.data.settings.preset;
        this.show('riders', true);
        return;
      case 'inspect':
        this.portrait.reset();
        this.show('bond', true);
        return;
      case 'partner':
        if (bondFor(this.entrant).length === 2) {
          this.portrait.reset(!this.portrait.secondary);
          this.updatePortrait();
        }
        return;
      case 'distance':
        this.portrait.toggle();
        this.updatePortrait();
        return;
      case 'arrival':
        this.show('cinema');
        return;
      case 'reward':
        if (this.screen !== 'results' || !this.bonusEarned || !this.journal.canRide(LIAM)) return;
        this.selection = LIAM;
        this.show('riders', true);
        this.preview();
        return;
      case 'next':
      case 'prev':
        this.selection = (this.selection + (action === 'next' ? 1 : -1) + presets.length) % presets.length;
        this.preview();
        return;
      case 'model':
        if (!this.riderFailed && this.journal.canRide(this.selection)) this.roster.toggle();
        return;
      case 'choose':
        void this.choose();
        return;
      case 'skip':
        this.hooks.skip();
        return;
      case 'tips':
      case 'buttons':
        this.helpTab = action === 'tips' ? 1 : 0;
        this.render();
        return;
      case 'help':
        this.helpTab = 0;
        this.show(action, true);
        return;
      case 'stats':
      case 'settings':
      case 'practice':
      case 'credits':
        this.show(action, true);
        return;
    }
  }

  private async choose() {
    if (!this.journal.canRide(this.selection)) return;
    if (this.riderFailed) this.preview();
    const choice = this.selection;
    // A quick confirmation during loading stays on the picker until the
    // complete model can be shown. Back or a new choice cancels the request.
    if (this.loadingRider && !(await this.loadingRider)) return;
    if (this.screen !== 'riders' || choice !== this.selection) return;
    this.journal.data.settings.preset = choice;
    this.journal.save();
    this.show('home');
  }

  private preview() {
    this.riderFailed = false;
    const locked = !this.journal.canRide(this.selection);
    this.roster.show(this.selection, locked);
    if (locked) {
      this.loadingRider = undefined;
      return;
    }
    const pending = (this.loadingRider = this.hooks.select(this.selection));
    const label = $('screen').querySelector<HTMLElement>('[data-act=choose] span')!;
    label.textContent = 'Loading rider';
    pending.then(ok => {
      if (pending !== this.loadingRider || this.screen !== 'riders') return;
      this.loadingRider = undefined;
      this.riderFailed = !ok;
      $('roster').classList.toggle('ready', ok);
      if (!ok) {
        $('rider-count').textContent = 'Could not load';
        if (this.roster.model) this.roster.toggle();
        $('roster').querySelector<HTMLButtonElement>('[data-act=model]')!.hidden = true;
      }
      label.textContent = ok ? 'Select rider' : 'Try again';
    });
  }

  private updateUtilities() {
    const muted = this.journal.data.settings.muted;
    const mute = $('screen').querySelector('[data-act=mute]');
    if (mute) {
      mute.innerHTML = icon(muted ? 'muted' : 'sound');
      mute.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
      mute.setAttribute('title', muted ? 'Unmute' : 'Mute');
    }
    const full = $('screen').querySelector('[data-act=fullscreen]');
    if (full) full.innerHTML = icon(document.fullscreenElement ? 'shrink' : 'expand');
  }

  private tools() {
    return `<div class="utilities">${utility('mute', 'sound', 'Mute')}${document.fullscreenEnabled ? utility('fullscreen', 'expand', 'Fullscreen') : ''}</div>`;
  }

  private home() {
    return `<section class="lobby">${wordmark}<div class="menu">
      ${button('begin', 'Begin', 'primary')}
      ${button('practice', 'Practice')}
      ${button('presentation', 'Presentation Day')}
      ${button('trial', 'Time Trial')}
      <div class="ruling"></div>
      ${button('help', 'How to Play')}
      ${button('settings', 'Settings')}
      ${button('credits', 'Credits')}
    </div></section>
    <div class="identity">
     <button type="button" class="cadet" data-act="riders">
        <div><small>Change rider</small><b>${presets[this.journal.data.settings.preset].name}</b></div>
        <span class="escutcheon">${crest()}</span>
     </button>
    </div>
    ${this.tools()}`;
  }

  private panel(title: string, caption: string, inside: string, style = '') {
    return `<section class="folio ${style}"><header>${caption ? `<small>${caption}</small>` : ''}<h2>${title}</h2></header><div class="line"></div>
     <div class="pages">${inside}</div>
     ${button('back', icon('back') + ' Back', 'back')}</section>`;
  }

  private practice() {
    const unlocked = this.journal.data.unlocked;
    return this.panel(
      'Practice',
      'Training grounds',
      `<p>Choose a starting point. Each checkpoint you reach unlocks a new place to train.</p>
     <div class="levels">${saves
       .map(
         s => `<button data-act="cp-${s.id}" ${s.id > unlocked ? 'disabled' : ''}>
      ${wingArrow}<em>${numerals[s.row]}</em><span>${s.name}</span>${s.id > unlocked ? icon('lock') : s.id === unlocked && s.id > 0 ? '<small>Latest</small>' : ''}</button>`
       )
       .join('')}</div>`
    );
  }

  private settings() {
    const s = this.journal.data.settings;
    type K = keyof Settings;
    const range = (prop: K, name: string, min = 0, max = 1, step = 0.01) =>
      `<label>${name}<input data-key="${prop}" type="range" min="${min}" max="${max}" step="${step}" value="${s[prop]}"><output></output></label>`;
    const tick = (prop: K, name: string) =>
      `<label>${name}<input type="checkbox" data-key="${prop}" ${s[prop] ? 'checked' : ''}></label>`;
    const quality = ['Low', 'Medium', 'High', 'Ultra'];
    return this.panel(
      'Settings',
      '',
      `<form>
       <label>Graphics<select data-key="quality">${['Auto (' + quality[this.autoQuality] + ')', ...quality].map((name, i) => `<option value="${i - 1}" ${s.quality === i - 1 ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
       ${range('sensitivity', 'Look sensitivity', 0.25, 2.8, 0.05)}
       ${tick('invertY', 'Invert vertical look')}${tick('reducedMotion', 'Reduce camera motion')}${tick('hints', 'Show guidance')}${tick('ghost', 'Time Trial ghost')}
       <h4>Sound</h4>
       ${range('master', 'Master')}${range('music', 'Music')}${range('effects', 'Effects')}${range('ambience', 'Ambience')}${tick('muted', 'Mute all audio')}
    </form>${this.saveNotice()}${button('stats', 'Run statistics', 'sub')}`,
      'settings'
    );
  }

  private help() {
    const keys =
      this.device === 'pad'
        ? ['Left stick', 'Right stick', 'RT', 'A', 'X / RB', 'Y', 'B', 'R3', 'View', 'Menu']
        : this.device === 'touch'
          ? [
              'Left stick',
              'Swipe right side',
              'Sprint',
              'Jump',
              'Hand',
              'Dagger',
              'Down',
              'Target',
              'Pause, Retry',
              'Pause'
            ]
          : ['W A S D', 'Click / drag', 'Shift', 'Space', 'E', 'Q', 'Ctrl', 'C', 'R', 'Esc'];
    const cmds = [
      'Move',
      'Look around',
      this.device === 'touch' ? 'Toggle sprint' : 'Sprint',
      'Jump or release',
      this.device === 'touch' ? 'Toggle grab' : 'Hold to catch',
      'Climbing dagger',
      this.device === 'touch' ? 'Drop' : 'Crouch or drop',
      'Face the route',
      'Restart checkpoint',
      'Pause'
    ];
    return this.panel(
      'How to play',
      'Field manual',
      `
     <div class="tabs">${button('buttons', 'Controls', !this.helpTab ? 'selected' : '')}${button('tips', 'Course', this.helpTab ? 'selected' : '')}</div>
     ${
       !this.helpTab
         ? `<div class="commands">${cmds.map((cmd, n) => `<div>${cmd}${key(keys[n])}</div>`).join('')}</div>
      <p>${this.device === 'touch' ? 'Tap Sprint and Hand to turn each on or off. Keep Hand lit near a rope.' : 'Hold Grab as you fall near a gold-ringed rope.'} Move forward to climb. Each rope adds 30 seconds.</p>
      <p><strong>Practice</strong> lets you retry freely. <strong>Presentation Day</strong> ends with your first uncaught fall. In <strong>Time Trial</strong>, a retry costs 10 seconds. Race your best finish on this device.</p>`
         : `<div class="field">${tips.map(([t, p]) => `<h4>${t}</h4><p>${p}</p>`).join('')}</div>`
     }
    `
    );
  }

  private credits() {
    return this.panel(
      'Credits',
      'The Gauntlet',
      `<div class="field credits">
      ${crestRule}
      <h4>Inspiration</h4><p>An independent fan game inspired by <i>Fourth Wing</i> by Rebecca Yarros. Unofficial and unaffiliated with the author or publisher.</p>
      <h4>Art &amp; engineering</h4><p>Rider and dragon models adapted from supplied artwork. Original course, animation and score. Rendered with Three.js.</p>
      <h4>Landscape &amp; materials</h4><p>Alpine terrain adapted from swissALTI3D, ©swisstopo. Rock, wood, masonry, iron and vegetation scans from Poly Haven, CC0.</p>
      <h4>Cadets</h4><p>Facial mesh, eyes and skin textures adapted from MakeHuman Community CC0 assets, facial motion targets by Mika Suominen.</p>
      <h4>Orchestra &amp; sound</h4><p>Versilian Studios, VSCO 2 Community Edition. Kenney, Impact Sounds and RPG Audio. CC0. National Park Service, Yellowstone Sound Library.</p>
      <h4>Type</h4><p>Cinzel and Crimson Pro, SIL Open Font License.</p>
      <a href="${import.meta.env.BASE_URL}credits.txt" target="_blank" rel="noreferrer">Licenses &amp; attribution</a></div>`
    );
  }

  private saveNotice() {
    return this.journal.persistent
      ? ''
      : '<p role="status">Local storage is unavailable. Progress and settings will last until you close or reload the game.</p>';
  }

  private stats() {
    return this.panel(
      'Run records',
      'Local statistics',
      this.saveNotice() +
        (['practice', 'presentation', 'trial'] as Mode[])
          .map(mode => {
            const v = this.journal.data.stats[mode];
            return `<div class="field"><h4>${modeNames[mode]}</h4>${this.table([
              ['Best full course', v.best ? clock(v.best.time) : 'No finish'],
              ['Starts', v.attempts],
              ['Finishes', v.finishes],
              ['Falls', v.falls],
              ['Rescues', v.rescues]
            ])}</div>`;
          })
          .join('')
    );
  }

  private table(rows: (string | number)[][]) {
    return `<div class="record">${rows.map(([name, value]) => `<div><span>${name}</span><b>${value}</b></div>`).join('')}</div>`;
  }

  private pause() {
    const r = this.run!;
    return this.panel(
      'Paused',
      modeNames[r.mode],
      `<p class="where">${numerals[r.row]} &nbsp; ${saves[r.checkpoint]?.name} &nbsp; · &nbsp; ${clock(r.total)}</p>
     <div class="menu">${button('resume', 'Resume', 'primary')}
     ${r.mode !== 'presentation' ? button('retry', r.mode === 'trial' ? 'Retry  +10s' : 'Retry checkpoint') : ''}
     ${button('again', 'Restart run')}${button('help', 'How to Play')}${button('settings', 'Settings')}${button('stats', 'Run records')}
     ${button('home', 'Main menu')}</div>`,
      'suspend'
    );
  }

  private inspect() {
    const pair = bondFor(this.entrant);
    return `<div id="orbit" aria-label="Drag to turn, scroll or pinch to zoom"></div>
      <header class="dragon-name"><small>${presets[this.entrant].name}</small>
      <h2 aria-live="polite">${pair[0].name}</h2></header>
      <div class="dragon-controls">
       ${button('back', icon('back') + ' Back')}
       ${pair.length === 2 ? button('partner', icon('turn') + ' <b>Andarna</b>') : ''}
       ${button('distance', icon('eye') + ' <b>Full view</b>')}
       ${button('arrival', icon('replay') + ' Replay arrival')}
      </div>`;
  }

  private updatePortrait() {
    const d = bondFor(this.entrant);
    const second = this.portrait.secondary;
    const title = document.querySelector('.dragon-name h2')!;
    title.textContent = d[second ? 1 : 0]!.name;
    const swap = document.querySelector('[data-act=partner] b');
    if (swap) swap.textContent = d[second ? 0 : 1]!.name;
    document.querySelector('[data-act=distance] b')!.textContent = this.portrait.close ? 'Full view' : 'Close-up';
  }

  private report() {
    const r = this.run!,
      won = this.screen === 'results';
    const info = won ? (this.best ? 'Personal best' : 'Presentation field') : r.fallReason;
    const list = r.splits.flatMap((sec, i) => (sec !== undefined ? [[`Ascent ${numerals[i]}`, clock(sec)]] : []));
    const entries = [
      ['Running time', clock(r.elapsed)],
      ['Penalties', '+' + r.penalties + 's'],
      ['Rope catches', r.recoveries]
    ];
    return `<section class="score"><small>${modeNames[r.mode]}</small>
    <h2>${won ? 'The summit' : 'Run ended'}</h2>${crestRule}
    ${
      won
        ? button(
            'inspect',
            bondLabel(this.entrant) + ' ' + icon('eye'),
            'bond',
            'title="View ' +
              bondLabel(this.entrant) +
              ' up close" aria-label="View ' +
              bondLabel(this.entrant) +
              ' up close"'
          )
        : ''
    }
    <div class="summary"><div class="final-clock">${clock(r.total)}</div><p>${info}</p>
    ${won && this.bonusEarned ? this.roster.reward() : ''}
    ${this.table(entries)}${r.mode === 'trial' ? this.table(list) : ''}</div>
    <div class="options">${button('again', won ? 'Run again' : 'Try again', 'primary')}${button('stats', 'Run records')}${button('home', 'Main menu')}</div>
    </section>`;
  }

  render() {
    const screen = this.screen,
      el = $('screen');
    document.body.dataset.screen = screen;
    $('hud').hidden = screen !== 'play';
    el.hidden = screen === 'play';
    let out = '';
    switch (screen) {
      case 'home':
        out = this.home();
        break;
      case 'practice':
        out = this.practice();
        break;
      case 'paused':
        out = this.pause();
        break;
      case 'settings':
        out = this.settings();
        break;
      case 'help':
        out = this.help();
        break;
      case 'riders':
        out = this.roster.markup(this.selection, !this.journal.canRide(LIAM));
        break;
      case 'credits':
        out = this.credits();
        break;
      case 'stats':
        out = this.stats();
        break;
      case 'results':
      case 'failed':
        out = this.report();
        break;
      case 'bond':
        out = this.inspect();
        break;
      case 'cinema':
        out = button('skip', 'Skip', 'skip');
        break;
    }
    el.innerHTML = out;
    if (screen === 'bond') {
      this.portrait.bind($('orbit'), () => this.updatePortrait());
      this.updatePortrait();
    }
    if (screen === 'riders') this.roster.bind(action => this.act(action));
    const primary =
      el.querySelector('.primary') ??
      el.querySelector('.levels button:not(:disabled)') ??
      el.querySelector('button:not(:disabled)');
    if (primary && screen !== 'settings') primary.classList.add('active');
    el.querySelectorAll<HTMLInputElement>('input').forEach(i => this.range(i));
    this.updateUtilities();
  }
}
