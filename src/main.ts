import './menu.css';
import './roster.css';
import './hud.css';
import { frontispiece } from './frontispiece';
import { crest } from './emblem';

const loader = document.getElementById('loader')!;
let failed = false;

let hideNotes = () => {};

function fail(message: string) {
  failed = true;
  hideNotes();
  loader.hidden = false;
  loader.classList.remove('done');
  const label = document.getElementById('load-state')!;
  label.textContent = message;
  const button = document.createElement('button');
  button.textContent = 'Try again';
  button.onclick = () => location.reload();
  label.append(button);
}

document.getElementById('seal')!.innerHTML = crest();
const canvas = document.getElementById('vista') as HTMLCanvasElement;
let progress = 0;

function load(value: number, label?: string) {
  if (failed) return;
  progress = Math.max(progress, Math.min(1, value));
  document.getElementById('progress')!.style.width = progress * 100 + '%';
  if (label) document.getElementById('load-state')!.textContent = label;
}

canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  fail('The graphics device stopped responding. Your saved progress is safe.');
});
canvas.addEventListener('webglcontextrestored', () => location.reload());

async function start() {
  if (!document.createElement('canvas').getContext('webgl2')) {
    fail('The Gauntlet needs WebGL 2. Enable hardware acceleration or open the game in a recent browser.');
    return;
  }
  load(0.045);
  const module = import('./app');
  const clearView = frontispiece(loader);
  const notes = [
    'Sprint across the log. A short step against the roll will steady you.',
    'At the wheel, stop on the gold strip and wait for the opening.',
    'A rescue rope can save your run. Each catch costs thirty seconds.',
    'A steady rhythm carries you across the pillars. Jump as your boots touch stone.'
  ];
  const note = document.createElement('div');
  note.className = 'load-note';
  let n = 0;
  let timer = window.setTimeout(function change() {
    note.textContent = notes[n++ % notes.length];
    loader.append(note);
    timer = window.setTimeout(change, 9000);
  }, 4500);
  hideNotes = () => {
    clearTimeout(timer);
    note.remove();
  };
  const { Game } = await module;
  if (failed) return;
  const game = new Game(canvas);
  await game.init(load);
  window.setTimeout(() => {
    hideNotes();
    clearView?.();
  }, 760);
}

start().catch(e => {
  console.error('Could not enter the pass', e);
  fail('The mountain could not load. Check your connection and try again.');
});
