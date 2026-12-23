import { clamp } from './sim/course';
import type { Input } from './sim/game';

export type Device = 'keys' | 'touch' | 'pad';
export const isSmallScreen = () => matchMedia('(pointer:coarse)').matches || innerWidth < 820;
type Direction = 'up' | 'down' | 'left' | 'right';
export type Actions = {
  pause: () => void;
  restart: () => void;
  unlock: () => void;
  menuPad: (command: Direction | 'ok' | 'back', repeat?: boolean) => void;
  onDevice: (device: Device) => void;
  recenter: () => void;
  focusLost: () => void;
};

export class Controls {
  pressed = new Set<string>();
  held = new Set<string>();
  device: Device = matchMedia('(pointer:coarse)').matches ? 'touch' : 'keys';
  active = false;
  delta = { x: 0, y: 0 };
  stick = { x: 0, y: 0 };
  pad = { x: 0, y: 0 };
  padLook = { x: 0, y: 0 };
  padButtons: boolean[] = [];
  prevButtons: boolean[] = [];
  drag?: { id: number; x: number; y: number };
  joyID = -1;
  joyOrigin = { x: 0, y: 0 };
  pointers = new Map<number, string>();
  locked = false;
  private padTime = 0;
  private navDirection?: Direction;
  ignoreDropUntilUp = false;
  stickyGrab = false;
  stickySprint = false;

  private setDevice(d: Device) {
    if (this.device !== d) {
      if (this.device === 'touch') this.reset();
      this.device = d;
      this.actions.onDevice(d);
    }
  }

  reset() {
    this.navDirection = undefined;
    this.held.clear();
    this.pressed.clear();
    this.stick.x = this.stick.y = this.delta.x = this.delta.y = 0;
    this.drag = undefined;
    this.joyID = -1;
    this.pointers.clear();
    this.stickyGrab = this.stickySprint = false;
    document.querySelectorAll('.touch.on').forEach(b => {
      b.classList.remove('on');
      b.removeAttribute('aria-pressed');
    });
    const s = document.getElementById('stick');
    s?.classList.remove('on');
    s?.removeAttribute('style');
    document.getElementById('nub')?.removeAttribute('style');
  }

  enable(active: boolean) {
    this.reset();
    this.active = active;
    this.ignoreDropUntilUp = !!this.padButtons[1];
    if (!active && document.pointerLockElement) document.exitPointerLock();
  }

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly actions: Actions
  ) {
    window.addEventListener('blur', () => {
      this.reset();
      if (this.active) this.actions.focusLost();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.reset();
        if (this.active) this.actions.focusLost();
      }
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      if (this.active && !locked && this.locked) this.actions.pause();
      this.locked = locked;
      if (locked) this.drag = undefined;
    });
    document.addEventListener('keydown', e => {
      if (e.metaKey || e.altKey || e.code === 'Tab') return;
      if (e.repeat) return;
      this.actions.unlock();
      this.setDevice('keys');
      if (e.defaultPrevented) return;
      if (e.code === 'Escape' || (e.code === 'KeyP' && this.active)) {
        e.preventDefault();
        this.actions.pause();
        return;
      }
      if (!this.active) return;
      e.preventDefault();
      if (e.code === 'KeyR') {
        this.actions.restart();
        return;
      }
      if (e.code === 'KeyC') {
        this.actions.recenter();
        return;
      }
      this.down(e.code);
    });
    document.addEventListener('keyup', e => this.up(e.code));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener(
      'pointerdown',
      e => {
        this.actions.unlock();
        this.setDevice(e.pointerType === 'touch' ? 'touch' : 'keys');
      },
      true
    );
    canvas.addEventListener('pointerdown', e => {
      if (!this.active || e.button > 2) return;
      e.preventDefault();
      if (e.pointerType !== 'touch' && e.button === 0 && canvas.requestPointerLock && !document.pointerLockElement) {
        try {
          const promise = canvas.requestPointerLock();
          promise?.catch(() => {});
        } catch {}
      }
      if (this.locked) return;
      if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.42) {
        this.joyID = e.pointerId;
        this.joyOrigin = { x: e.clientX, y: e.clientY };
        const stick = document.getElementById('stick')!;
        stick.style.left = e.clientX + 'px';
        stick.style.top = e.clientY + 'px';
        stick.classList.add('on');
      } else this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      if (!document.pointerLockElement) {
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // The asynchronous pointer lock request may have committed on this event.
          if (e.pointerType === 'touch') this.reset();
        }
      }
    });
    document.addEventListener('mousemove', e => {
      if (!this.active || !this.locked) return;
      this.delta.x += e.movementX;
      this.delta.y += e.movementY;
    });
    canvas.addEventListener('pointermove', e => {
      if (!this.active || this.locked) return;
      if (this.joyID === e.pointerId) {
        const dx = e.clientX - this.joyOrigin.x,
          dy = e.clientY - this.joyOrigin.y;
        const max = Math.min(innerWidth * 0.068, 48),
          mag = Math.hypot(dx, dy);
        const f = clamp((mag - 5) / (max - 5)) / Math.max(1, mag);
        this.stick.x = Math.abs(dx) < Math.abs(dy) * 0.125 ? 0 : dx * f;
        this.stick.y = Math.abs(dy) < Math.abs(dx) * 0.125 ? 0 : -dy * f;
        document.getElementById('nub')!.style.transform =
          'translate(' + this.stick.x * max + 'px,' + -this.stick.y * max + 'px)';
      } else if (this.drag?.id === e.pointerId) {
        const ratio = e.pointerType === 'touch' ? 1.87 : 1.08;
        this.delta.x += (e.clientX - this.drag.x) * ratio;
        this.delta.y += (e.clientY - this.drag.y) * ratio;
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
      }
    });
    const endPointer = (e: PointerEvent) => {
      if (this.drag?.id === e.pointerId) this.drag = undefined;
      if (this.joyID === e.pointerId) {
        this.stick = { x: 0, y: 0 };
        this.joyID = -1;
        const s = document.getElementById('stick')!;
        s.classList.remove('on');
        s.removeAttribute('style');
        document.getElementById('nub')!.removeAttribute('style');
      }
      const code = this.pointers.get(e.pointerId);
      if (code) {
        this.up(code);
        this.pointers.delete(e.pointerId);
        document.querySelector('[data-code="' + code + '"]')?.classList.remove('on');
      }
    };
    for (const event of ['pointerup', 'pointercancel'] as const) document.addEventListener(event, endPointer);
    document.querySelectorAll<HTMLElement>('.touch[data-code]').forEach(el =>
      el.addEventListener('pointerdown', e => {
        if (!this.active) return;
        e.preventDefault();
        e.stopPropagation();
        this.setDevice('touch');
        const code = el.dataset.code!;
        if (code === 'Escape') {
          this.actions.pause();
          return;
        }
        if (code === 'KeyC') {
          this.actions.recenter();
          return;
        }
        if (code === 'KeyR') {
          this.actions.restart();
          return;
        }
        if (code === 'ShiftLeft' || code === 'KeyE') {
          const on = code === 'KeyE' ? (this.stickyGrab = !this.stickyGrab) : (this.stickySprint = !this.stickySprint);
          el.classList.toggle('on', on);
          el.setAttribute('aria-pressed', String(on));
          return;
        }
        this.pointers.set(e.pointerId, code);
        el.setPointerCapture(e.pointerId);
        this.down(code);
        el.classList.add('on');
      })
    );
  }

  private down(code: string) {
    if (!this.held.has(code)) this.pressed.add(code);
    this.held.add(code);
  }

  private up(code: string) {
    this.held.delete(code);
  }

  poll(dt: number) {
    if (!navigator.getGamepads) return;
    const pad = Array.from(navigator.getGamepads()).find(p => p?.connected);
    if (!pad) {
      this.pad.x = this.pad.y = this.padLook.x = this.padLook.y = 0;
      this.navDirection = undefined;
      this.prevButtons = [];
      this.padButtons = [];
      return;
    }
    const axis = (k: number) => {
      const n = pad.axes[k] || 0;
      return Math.sign(n) * clamp((Math.abs(n) - 0.14) / 0.8);
    };
    this.pad.x = axis(0);
    this.pad.y = -axis(1);
    this.padLook.x = axis(2);
    this.padLook.y = axis(3);
    this.prevButtons = this.padButtons;
    this.padButtons = pad.buttons.map(b => b.pressed || b.value > 0.48);
    if (!this.padButtons[1]) this.ignoreDropUntilUp = false;
    const press = (n: number) => this.padButtons[n] && !this.prevButtons[n];
    if (!this.padButtons.some(Boolean) && !(this.pad.x || this.pad.y || this.padLook.x || this.padLook.y)) {
      this.navDirection = undefined;
      return;
    }
    this.setDevice('pad');
    if (!this.active) {
      this.padTime -= dt;
      const direction: Direction | undefined =
        this.pad.y > 0.58 || this.padButtons[12]
          ? 'up'
          : this.pad.y < -0.58 || this.padButtons[13]
            ? 'down'
            : this.pad.x > 0.58 || this.padButtons[15]
              ? 'right'
              : this.pad.x < -0.58 || this.padButtons[14]
                ? 'left'
                : undefined;
      if (!direction) this.navDirection = undefined;
      if (this.padLook.y) document.querySelector('.pages,.score')?.scrollBy(0, this.padLook.y * dt * 600);
      if (press(0) || press(9)) this.actions.menuPad('ok');
      else if (press(1) || press(8)) this.actions.menuPad('back');
      else if (direction && (direction !== this.navDirection || this.padTime <= 0)) {
        const repeat = direction === this.navDirection;
        this.navDirection = direction;
        this.padTime = repeat ? 0.16 : 0.45;
        this.actions.menuPad(direction, repeat);
      }
      return;
    }
    if (press(9)) this.actions.pause();
    if (press(8)) this.actions.restart();
    if (press(11)) this.actions.recenter();
    if (press(0)) this.pressed.add('Space');
    if (press(3)) this.pressed.add('KeyQ');
  }

  look(dt: number) {
    const delta = { x: this.delta.x + this.padLook.x * dt * 950, y: this.delta.y + this.padLook.y * dt * 840 };
    this.delta = { x: 0, y: 0 };
    return delta;
  }

  get sprintHeld() {
    return !!(
      this.stickySprint ||
      this.held.has('ShiftLeft') ||
      this.held.has('ShiftRight') ||
      this.padButtons[7] ||
      this.padButtons[10]
    );
  }

  movement(yaw: number): Input {
    const h = (a: string) => (this.held.has(a) ? 1 : 0);
    const jump = this.pressed.has('Space'),
      dagger = this.pressed.has('KeyQ') || !!h('KeyQ') || this.padButtons[3];
    const b = this.padButtons;
    const grab = !!(this.stickyGrab || h('KeyE') || this.pressed.has('KeyE') || b[2] || b[5]);
    const right = clamp(h('KeyD') + h('ArrowRight') - h('KeyA') - h('ArrowLeft') + this.pad.x + this.stick.x, -1, 1);
    const forward = clamp(h('KeyW') + h('ArrowUp') - h('KeyS') - h('ArrowDown') + this.pad.y + this.stick.y, -1, 1);
    this.pressed.clear();
    return {
      forward,
      right,
      yaw,
      jump,
      grab,
      dagger: !!dagger,
      sprint: this.sprintHeld,
      drop: !!(h('ControlLeft') || h('ControlRight') || (b[1] && !this.ignoreDropUntilUp))
    };
  }
}
