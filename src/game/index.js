import { el } from '../ui/dom.js';
import { openModal } from '../ui/modal.js';
import { motionReduced } from '../ui/motion.js';
import './game.css';
import { LAST_LEVEL, restartLevel } from './levels.js';
import { text } from './texts.js';
import { createView } from './view.js';
import { createWorld, HEIGHT, WIDTH } from './world.js';

/**
 * Scout Attack: the window, the keys and the clock around the world. main.js
 * loads this file only when someone plays. The clock runs only during play:
 * paused, over or closed, nothing is scheduled, and closing drops every
 * listener and the canvas.
 */

const RECORD_KEY = 'json-scout.game-record';
/** The first level of the ten the last game reached: where the next one starts. */
const PROGRESS_KEY = 'json-scout.game-progress';
/** A longer frame (a busy computer) slows the game down instead of making it jump. */
const MAX_STEP = 1 / 30;

const KEYS = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  Space: 'fire',
};

function loadRecord() {
  try {
    const stored = Number(localStorage.getItem(RECORD_KEY));
    return Number.isSafeInteger(stored) && stored > 0 ? stored : 0;
  } catch {
    return 0;
  }
}

function saveRecord(record) {
  try {
    localStorage.setItem(RECORD_KEY, String(record));
  } catch {
    // Storage may be unavailable; the record still counts until the game closes.
  }
}

function loadProgress() {
  try {
    const stored = Number(localStorage.getItem(PROGRESS_KEY));
    return Number.isInteger(stored) && stored > 0 && stored <= LAST_LEVEL ? restartLevel(stored) : 0;
  } catch {
    return 0;
  }
}

function saveProgress(level) {
  try {
    localStorage.setItem(PROGRESS_KEY, String(level));
  } catch {
    // Without storage the progress lasts while the game is open.
  }
}

/** @param {{ restoreFocus?: HTMLElement }} [options] */
export function openGame({ restoreFocus } = {}) {
  const listeners = new AbortController();
  const { signal } = listeners;
  let mode = 'ready';
  let progress = loadProgress();
  let world = createWorld({ startLevel: progress });
  /** A game started at a level picked while developing: it saves no progress. */
  let trial = false;
  let record = loadRecord();
  let frame = 0;
  let last = 0;
  const held = new Set();
  const input = { left: false, right: false, up: false, down: false, fire: false, aim: null };

  const modal = openModal({
    title: 'Scout Attack',
    restoreFocus,
    dismissible: true,
    // During play the first Escape pauses, so one slip does not lose the game.
    escapeCloses: () => {
      if (mode !== 'playing') return true;
      pause();
      return false;
    },
    // A click that slips out while aiming pauses; one more never costs the game.
    outsideCloses: () => {
      pause();
      return mode !== 'paused';
    },
    onClose: () => {
      stopClock();
      listeners.abort();
    },
  });
  modal.dialog.classList.add('modal--game');

  const hud = el('div', 'game__hud');
  const counter = (label) => {
    const value = el('b', undefined, '0');
    const node = el('span', undefined, `${label} `);
    node.append(value);
    hud.append(node);
    return (next) => {
      const shown = String(next);
      if (value.textContent !== shown) value.textContent = shown;
    };
  };
  const showScore = counter(text('score'));
  const showLevel = counter(text('level'));
  const showLives = counter(text('lives'));
  const showRecord = counter(text('best'));
  modal.header.append(hud);

  const stage = el('div', 'game__stage');
  const canvas = el('canvas', 'game__canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Scout Attack');
  const cover = el('div', 'game__cover');
  const title = el('h3', 'game__title');
  const note = el('p', 'game__note');
  const go = el('button', 'game__go');
  go.type = 'button';
  const over = el('button', 'game__over', text('restart'));
  over.type = 'button';
  over.hidden = true;
  cover.append(title, note, go, over);
  stage.append(canvas, cover);
  modal.body.append(stage);

  modal.footer.append(el('span', 'game__keys', text('keys')));

  const view = createView(canvas, { calm: motionReduced() });

  function showCounters() {
    showScore(world.score);
    showLevel(world.level);
    showLives(`${world.lives}/${world.slots}`);
    showRecord(record);
  }

  function keepProgress(level) {
    if (trial || level === progress) return;
    progress = level;
    saveProgress(level);
  }

  function stopClock() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }

  function tick(now) {
    const dt = last ? Math.min(MAX_STEP, (now - last) / 1000) : 0;
    last = now;
    world.step(dt, input);
    view.draw(world, dt);
    showCounters();
    keepProgress(restartLevel(world.level));
    if (world.over) finish();
    else frame = requestAnimationFrame(tick);
  }

  function releaseAll() {
    held.clear();
    for (const name of ['left', 'right', 'up', 'down', 'fire']) input[name] = false;
  }

  // Only under `npm run dev`: start at any level to try it. The app is built without it.
  let picker = null;
  if (import.meta.env.DEV) {
    picker = el('input');
    Object.assign(picker, { type: 'number', min: 0, max: LAST_LEVEL, value: progress });
    const label = el('label', 'game__note', `${text('level')} (dev) `);
    label.append(picker);
    cover.append(label);
    picker.addEventListener('change', () => {
      const startLevel = Math.min(LAST_LEVEL, Math.max(0, Math.trunc(Number(picker.value)) || 0));
      picker.value = startLevel;
      world = createWorld({ startLevel });
      trial = true;
      over.hidden = true;
      mode = 'ready';
      go.textContent = text('play');
      view.draw(world, 0);
      showCounters();
    }, { signal });
  }

  /** `again`: also offer to leave the progress behind and start at level 0. */
  function showCover(heading, detail, action, again = false) {
    over.hidden = !again;
    title.textContent = heading;
    note.textContent = detail;
    go.textContent = action;
    cover.hidden = false;
    go.focus();
  }

  function play() {
    if (mode === 'playing') return;
    if (mode === 'over') world = createWorld({ startLevel: world.won ? 0 : restartLevel(world.level) });
    mode = 'playing';
    releaseAll();
    // Before hiding the button, or Space would keep pressing it.
    modal.focus();
    cover.hidden = true;
    frame = requestAnimationFrame(tick);
  }

  function startOver() {
    trial = false;
    keepProgress(0);
    world = createWorld();
    mode = 'ready';
    play();
  }

  function pause() {
    if (mode !== 'playing') return;
    mode = 'paused';
    stopClock();
    releaseAll();
    showCover(text('paused'), text('how'), text('resume'));
  }

  function finish() {
    mode = 'over';
    stopClock();
    releaseAll();
    const beaten = world.score > record;
    if (beaten) {
      record = world.score;
      saveRecord(record);
      showCounters();
    }
    const from = world.won ? 0 : restartLevel(world.level);
    if (world.won) keepProgress(0);
    const heading = world.won ? 'victory' : beaten ? 'record' : 'over';
    showCover(text(heading), text('result', world.score, world.level), from > 0 ? text('from', from) : text('again'), from > 0);
  }

  /** Several keys can hold the same direction: it ends when the last one goes up. */
  function setHeld(source, name, down) {
    if (down) held.add(source);
    else held.delete(source);
    input[name] = down || [...held].some((one) => (KEYS[one] ?? 'fire') === name);
  }

  function aimAt(event) {
    const box = canvas.getBoundingClientRect();
    input.aim ??= { x: 0, y: 0 };
    input.aim.x = ((event.clientX - box.left) * WIDTH) / box.width;
    input.aim.y = ((event.clientY - box.top) * HEIGHT) / box.height;
  }

  go.addEventListener('click', play, { signal });
  over.addEventListener('click', startOver, { signal });
  window.addEventListener('keydown', (event) => {
    if (mode !== 'playing' || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.code === 'KeyP') {
      event.preventDefault();
      pause();
    } else if (KEYS[event.code] && !(event.code === 'Space' && event.target.closest?.('button'))) {
      event.preventDefault();
      setHeld(event.code, KEYS[event.code], true);
    }
  }, { signal });
  window.addEventListener('keyup', (event) => {
    if (KEYS[event.code]) setHeld(event.code, KEYS[event.code], false);
  }, { signal });
  canvas.addEventListener('pointermove', aimAt, { signal, passive: true });
  canvas.addEventListener('pointerleave', () => { input.aim = null; }, { signal });
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    aimAt(event);
    setHeld('pointer', 'fire', true);
  }, { signal });
  window.addEventListener('pointerup', () => setHeld('pointer', 'fire', false), { signal });
  window.addEventListener('blur', pause, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }, { signal });
  // Another dialog opened on top, such as the question before closing the app.
  modal.dialog.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !modal.dialog.contains(event.relatedTarget)) pause();
  }, { signal });
  window.addEventListener('resize', () => {
    view.resize();
    if (mode !== 'playing') view.draw(world, 0);
  }, { signal });

  view.resize();
  view.draw(world, 0);
  showCounters();
  showCover(text('start'), text('how'), progress > 0 ? text('from', progress) : text('play'), progress > 0);
}
