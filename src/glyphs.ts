import { crest } from './emblem';

export const etched = {
  sound: '<path d="M4 10h5l6-5v18l-6-5H4zM19 9q5 5 0 10M22 5q10 9 0 18"/>',
  muted: '<path d="M4 10h5l6-5v18l-6-5H4zM20 11l6 6m0-6-6 6"/>',
  expand: '<path d="M4 11V4h7M17 4h7v7M24 17v7h-7M11 24H4v-7"/>',
  shrink: '<path d="M11 4v7H4M24 11h-7V4M17 24v-7h7M4 17h7v7"/>',
  stats: '<path d="M5 24v-9l4-3v12M12 24V7l3-4 2 4v17M20 24V12l4 3v9M2 24h25"/>',
  person: '<path d="M9 12Q6 3 14 3Q22 3 19 12L17 16Q25 18 26 24H2Q3 18 11 16ZM11 16l3 5 3-5"/>',
  pause: '<path d="M10 6v16m8-16v16" stroke-width="3"/>',
  replay: '<path d="M6 15a9 9 0 1 1 3 6M2 10l4 5 5-5"/>',
  jump: '<path d="M14 23V4M6 12l8-8 8 8M4 23h4m12 0h4" stroke-width="2.3"/>',
  drop: '<path d="M14 4v19M6 15l8 8 8-8M4 4h4m12 0h4"/>',
  grab: '<path d="M6 15V9q0-3 3-2V5q1-3 4-1q2-4 4 0v1q3-1 4 2l1 9-4 8H9l-6-9q0-3 3 0l3 3M9 6v7m4-9v8m4-7v7"/>',
  dagger: '<path d="m6 20-4 5 1 1 5-4M7 18 19 5l7-3-3 7-13 12M3 17l8 8M9 19 22 6"/>',
  sprint:
    '<circle cx="20" cy="4" r="2"/><path d="m6 11 6-4 6 2 2 6 5 1M17 9l-6 7 6 3 1 6m-7-9-3 6-6 1" stroke-width="2.2"/>',
  aim: '<circle cx="14" cy="14" r="8"/><path d="M14 1v8m0 10v8M1 14h8m10 0h8"/>',
  lock: '<path d="M7 12h14v12H7zM10 12V8a4 4 0 1 1 8 0v4M14 16v4"/>',
  back: '<path d="M11 5 2 14l9 9M2 14h24"/>',
  check: '<path d="m5 14 6 6L24 6"/>',
  eye: '<path d="M2 14Q14-1 26 14Q14 29 2 14ZM9 10a6 6 0 1 0 10 0M14 10l1.3 4-1.3 4-1.3-4Z"/>',
  turn: '<path d="M22 9q-8-8-16 0M4 12q-3 9 10 9 8 0 11-6m-4-6 3 1-1-4M16 17l-4 4 4 4"/>'
};
export type Glyph = keyof typeof etched;
export const icon = (name: Glyph) =>
  `<svg aria-hidden="true" class="icon" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.55">${etched[name]}</svg>`;
export const bladeArt = `<svg aria-hidden="true" class="foil" viewBox="0 0 148 16" fill="currentColor">
<path d="M0 8 111 7 131 8 111 9Z M87 5 111 5.5 123 7Z M86 11 111 10.5 123 9Z M131 8 139 4 147 8 139 12Z"/>
<path d="M97 5 111 2Q120 1 128 7M97 11 111 14Q120 15 128 9" stroke="currentColor" opacity=".83" stroke-width=".65" fill="none"/></svg>`;
export const crestRule = `<div class="crest-rule"><i></i>${crest()}<i></i></div>`;
export const wordmark = `<h1 aria-label="The Gauntlet"><div class="title-over">${bladeArt}<span>The</span>${bladeArt}</div>
 <div class="title-main" data-title="GAUNTLET">GAUNTLET</div>${crestRule}</h1>`;
export const wingArrow = `<svg aria-hidden="true" class="marker" viewBox="0 0 45 22" fill="currentColor"><path d="m2 11 16-1 7-5 13 6-13 6-7-5zm18 0 5 3 9-3-9-3z" fill-rule="evenodd"/><path d="m22 1 8 1 14 9-14 9-8 1 17-10Z"/></svg>`;
