import { crestRule, icon, wingArrow } from '../glyphs';
import { LIAM, presets } from './pose';

// Vite supplies versioned URLs. No portrait is requested before the picker opens.
let art: Record<string, string> | undefined;

function src(i: number, small = false) {
  art ??= import.meta.glob<string>('./portraits/*.webp', { eager: true, query: '?url', import: 'default' });
  const key = presets[i].name.split(' ')[0].toLowerCase();
  return art['./portraits/' + key + (small ? '-small' : '') + '.webp'];
}

// Individual headroom and horizontal alignment preserve the face and hair in a small crop.
const framing = [
  [1.35, -5],
  [1.48, -1],
  [1.43, -1],
  [1.48, 3],
  [1.42, -2],
  [1.48, -3],
  [1.52, -3],
  [1.47, 10],
  [1.5, -13],
  [1.48, 3],
  [1.58, 6]
];
const count = (i: number) => String(i + 1).padStart(2, '0') + ' / ' + presets.length;
const portraitLabel = 'View portrait',
  modelLabel = 'View in 3D';
const modelButton = () => icon('turn') + '<span>' + modelLabel + '</span>';

// Match the portrait on entry. A click brings the eyes closer, then
// shows the full silhouette, then returns to the original framing.
const framingZoom = 0.75;

export class Roster {
  model = false;
  yaw = 0;
  private zoom = 0;
  private targetZoom = 0;

  get focus() {
    return this.model ? 0.18 + 0.82 * this.zoom : 0.63;
  }

  private pointer?: { id: number; x: number; y: number; start: number; lastX: number; lastY: number };
  private pinch?: { other: number; otherX: number; otherY: number; span: number; start: number };
  private request = 0;

  zoomBy(d: number) {
    this.targetZoom = Math.min(1, Math.max(0, this.targetZoom + d));
  }

  toggleZoom() {
    this.targetZoom = this.targetZoom > 0.9 ? 0 : this.targetZoom < 0.5 ? framingZoom : 1;
  }

  frame(dt: number, horizontal: number, vertical: number, still: boolean) {
    if (!this.model) return 0;
    this.yaw += horizontal * dt * 3.15;
    this.zoomBy(-vertical * dt * 1.7);
    this.zoom = still ? this.targetZoom : this.targetZoom + (this.zoom - this.targetZoom) * Math.exp(-10 * dt);
    return this.zoom;
  }

  reward() {
    return `<button class="reward" data-act="reward" aria-label="Liam Mairi unlocked. View rider">
      <i><img src="${src(LIAM, true)}" alt="" draggable="false"></i>
      <span>Liam Mairi unlocked</span>${icon('back')}</button>`;
  }

  markup(index: number, locked: boolean) {
    this.model = false;
    this.zoom = this.targetZoom = this.yaw = 0;
    this.pointer = this.pinch = undefined;
    const tiles = presets
      .map(({ name }, i) => {
        const bonus = i === LIAM && locked;
        const [zoom, offset] = framing[i];
        return `<button type="button" data-act="rider-${i}" aria-label="${name}" title="${name}"
        class="${i === index ? 'current ' : ''}${bonus ? 'sealed' : ''}" aria-pressed="${i === index}" ${bonus ? 'aria-description="Locked. Finish the full course to unlock."' : ''}>
        <i><img src="${src(i, true)}" alt="" style="transform:translateX(${offset}%) scale(${zoom})" draggable="false"></i>
        ${bonus ? icon('lock') : ''}</button>`;
      })
      .join('');
    return `<div id="roster" class="ready">
      <div id="rider-view" aria-hidden="true" data-index="${index}">
        <div id="portrait"><img src="${src(index)}" alt="" draggable="false"></div>
        <div class="turn-help">${icon('turn')}<span>Drag to turn<span class="zoom-hint"> · Tap to zoom</span></span><span>Right stick to turn and zoom</span></div>
      </div>
      <section class="folio picker">
        <header><small>Riders Quadrant</small><h2>Choose rider</h2>${crestRule}</header>
        <div class="rider">
          <div class="pips" role="group" aria-label="Riders">${tiles}</div>
          <div class="inscription" aria-live="polite" aria-atomic="true">
            <div id="rider-count">${count(index)}</div>
            <div class="choose-row">
              <button class="utility" data-act="prev" aria-label="Previous rider">${icon('back')}</button>
              <h3 id="rider-name">${presets[index].name}</h3>
              <button class="utility" data-act="next" aria-label="Next rider">${icon('back')}</button>
            </div>
            <p id="honor" hidden></p>
          </div>
          <button class="primary" data-act="choose">${wingArrow}<span>Select rider</span></button>
          <p id="condition" hidden>${icon('lock')}<span>Finish the full course to unlock</span></p>
        </div>
        <button class="back" data-act="back"><span>${icon('back')} Back</span></button>
      </section>
      <button class="change-view" data-act="model">${modelButton()}</button>
    </div>`;
  }

  bind(step: (action: 'prev' | 'next') => void) {
    const surface = document.getElementById('rider-view')!;
    const image = surface.querySelector('img')!;
    const request = ++this.request;
    image.onerror = () => this.fallback(image, Number(surface.dataset.index), surface, request);
    if (image.complete && !image.naturalWidth) image.onerror(new Event('error'));
    surface.onwheel = e => {
      if (!this.model || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.zoomBy(-e.deltaY * (e.deltaMode ? 0.09 : 0.0035));
    };
    surface.onpointerdown = e => {
      if (e.button !== 0) return;
      if (!e.isPrimary) {
        const p = this.pointer;
        if (!p || !this.model || this.pinch || e.pointerType !== 'touch') return;
        surface.setPointerCapture(e.pointerId);
        this.pinch = {
          other: e.pointerId,
          otherX: e.clientX,
          otherY: e.clientY,
          span: Math.max(8, Math.hypot(e.clientX - p.lastX, e.clientY - p.lastY)),
          start: this.targetZoom
        };
        return;
      }
      this.pointer = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        start: this.yaw
      };
      surface.setPointerCapture(e.pointerId);
    };
    surface.onpointermove = e => {
      const p = this.pointer;
      if (!this.model || !p) return;
      const pair = this.pinch;
      if (e.pointerId === p.id) {
        p.lastX = e.clientX;
        p.lastY = e.clientY;
      } else if (pair && e.pointerId === pair.other) {
        pair.otherX = e.clientX;
        pair.otherY = e.clientY;
      } else return;
      if (pair) {
        const span = Math.max(8, Math.hypot(pair.otherX - p.lastX, pair.otherY - p.lastY));
        this.zoomBy(pair.start + Math.log(span / pair.span) / 1.52 - this.targetZoom);
        return;
      }
      this.yaw = p.start + ((e.clientX - p.x) * Math.PI * 2) / surface.offsetWidth;
    };
    surface.onpointerup = e => {
      const p = this.pointer;
      if (this.pinch) {
        if (e.pointerId === this.pinch.other || e.pointerId === p?.id) this.pinch = this.pointer = undefined;
        return;
      }
      if (p?.id !== e.pointerId) return;
      this.pointer = undefined;
      if (this.model && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) {
        this.yaw = p.start;
        this.toggleZoom();
      }
      if (!this.model && Math.abs(e.clientX - p.x) > 38) step(e.clientX < p.x ? 'next' : 'prev');
    };
    surface.onlostpointercapture = surface.onpointercancel = e => {
      if (e.pointerId === this.pointer?.id || e.pointerId === this.pinch?.other) this.pointer = this.pinch = undefined;
    };
  }

  private fallback(img: HTMLImageElement, index: number, surface: HTMLElement, request: number) {
    // The thumbnail is also an independent fallback if the large file fails.
    // A late error from an earlier visit must not clear a later portrait.
    if (request !== this.request || !surface.isConnected) return;
    if (img.dataset.fallback) {
      surface.querySelector('#portrait')?.replaceChildren();
      return;
    }
    img.dataset.fallback = 'true';
    img.src = src(index, true);
  }

  show(index: number, locked: boolean) {
    const root = document.getElementById('roster')!;
    const surface = document.getElementById('rider-view')!;
    const portrait = document.getElementById('portrait')!;
    surface.dataset.index = String(index);
    this.yaw = 0;
    this.pointer = this.pinch = undefined;
    root.classList.remove('ready');
    const request = ++this.request;
    const incoming = new Image();
    incoming.alt = '';
    incoming.draggable = false;
    incoming.onerror = () => this.fallback(incoming, index, surface, request);
    incoming.onload = () => {
      if (request !== this.request || !surface.isConnected) return;
      // Keep the old artwork under the new one until the crossfade is done.
      const previous = portrait.lastElementChild;
      portrait.replaceChildren(...(previous ? [previous] : []), incoming);
      incoming.onanimationend = () => previous?.remove();
    };
    incoming.src = src(index);
    root.classList.toggle('locked', locked);
    if (locked && this.model) this.toggle();
    root.querySelector<HTMLButtonElement>('[data-act=model]')!.hidden = locked;
    const confirm = root.querySelector<HTMLButtonElement>('[data-act=choose]')!;
    confirm.disabled = confirm.hidden = locked;
    document.getElementById('condition')!.hidden = !locked;
    const quote = document.getElementById('honor')!;
    quote.hidden = !locked;
    quote.textContent = locked ? "It's been my honor" : '';
    document.getElementById('rider-count')!.textContent = count(index);
    document.getElementById('rider-name')!.textContent = presets[index].name;
    root.querySelectorAll('.pips button').forEach((b, n) => {
      b.classList.toggle('current', n === index);
      b.setAttribute('aria-pressed', String(n === index));
    });
  }

  toggle() {
    const root = document.getElementById('roster')!;
    const b = root.querySelector<HTMLButtonElement>('[data-act=model]')!;
    if (b.hidden) return;
    this.model = !this.model;
    this.yaw = 0;
    this.pointer = this.pinch = undefined;
    this.zoom = this.targetZoom = framingZoom;
    root.classList.toggle('model', this.model);
    b.innerHTML = this.model ? icon('person') + '<span>' + portraitLabel + '</span>' : modelButton();
  }
}
