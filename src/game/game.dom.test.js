// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPluginsMenu } from '../ui/pluginsMenu.js';
import { openModal } from '../ui/modal.js';
import { openGame } from './index.js';
import { TEXTS } from './texts.js';

const drawn = vi.hoisted(() => ({ worlds: [] }));
// jsdom has no canvas: the drawing is checked in the real app.
vi.mock('./view.js', () => ({ createView: () => ({ resize() {}, draw: (world) => drawn.worlds.push(world) }) }));

let frames;
let now;
/** Run the frames that are due, as the browser would. */
function advance(count = 1) {
  for (let i = 0; i < count; i += 1) {
    now += 16;
    const due = [...frames.values()];
    frames.clear();
    due.forEach((callback) => callback(now));
  }
}
const game = () => document.querySelector('.modal--game');
const go = () => document.querySelector('.game__go');
const cover = () => document.querySelector('.game__cover');
const press = (code, type = 'keydown', extra = {}) =>
  document.activeElement.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true, ...extra }));
const world = () => drawn.worlds.at(-1);

beforeEach(() => {
  frames = new Map();
  now = 1000;
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (callback) => (frames.set((id += 1), callback), id));
  vi.stubGlobal('cancelAnimationFrame', (handle) => frames.delete(handle));
  localStorage.clear();
});

afterEach(() => {
  for (const x of document.querySelectorAll('.modal--game .modal__x')) x.click();
  vi.unstubAllGlobals();
});

it('runs its clock only while playing', () => {
  openGame();
  expect(frames.size).toBe(0);
  go().click();
  expect(frames.size).toBe(1);
  advance(3);
  expect(frames.size).toBe(1);
  press('KeyP');
  expect(frames.size).toBe(0);
  go().click();
  expect(frames.size).toBe(1);
});

it('leaves no clock and no listeners when it closes', () => {
  const signals = [];
  const spies = [window, document].map((target) => vi.spyOn(target, 'addEventListener'));
  openGame();
  for (const spy of spies) for (const [type, , options] of spy.mock.calls) if (options?.signal) signals.push([type, options.signal]);
  go().click();
  advance();
  document.querySelector('.modal--game .modal__x').click();
  expect(game()).toBeNull();
  expect(frames.size).toBe(0);
  expect(signals.length).toBeGreaterThan(3);
  expect(signals.every(([, signal]) => signal.aborted)).toBe(true);
  spies.forEach((spy) => spy.mockRestore());
});

it('pauses with the first Escape and closes with the second', () => {
  openGame();
  go().click();
  press('Escape');
  expect(cover().hidden).toBe(false);
  expect(go().textContent).toBe('Resume');
  press('Escape');
  expect(game()).toBeNull();
});

it('does not lose a game to a click outside: it pauses, and closes only with no game going', () => {
  const clickOutside = () => {
    for (const type of ['pointerdown', 'click']) document.querySelector('.modal-backdrop').dispatchEvent(new Event(type, { bubbles: true }));
  };
  openGame();
  go().click();
  clickOutside();
  expect(go().textContent).toBe('Resume');
  clickOutside();
  expect(game()).not.toBeNull();
  document.querySelector('.modal__x').click();
  openGame();
  clickOutside();
  expect(game()).toBeNull();
});

it('pauses when the window or another dialog takes the focus', () => {
  openGame();
  go().click();
  window.dispatchEvent(new Event('blur'));
  expect(frames.size).toBe(0);
  go().click();
  const other = openModal({ title: 'Other' });
  expect(frames.size).toBe(0);
  other.close();
});

it('moves with the keys, keeps a direction held by two of them, and lets go on pause', () => {
  openGame();
  go().click();
  advance(2);
  const start = world().ship.x;
  press('KeyD');
  press('ArrowRight');
  press('KeyD', 'keyup');
  advance(5);
  const moved = world().ship.x;
  expect(moved).toBeGreaterThan(start);
  press('KeyP');
  go().click();
  advance(5);
  expect(world().ship.x).toBe(moved);
});

it('leaves the shortcuts of the system alone', () => {
  openGame();
  go().click();
  const event = new KeyboardEvent('keydown', { code: 'KeyS', key: 's', ctrlKey: true, bubbles: true, cancelable: true });
  document.activeElement.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
});

it('keeps the record, and starts again from zero', () => {
  localStorage.setItem('json-scout.game-record', '100');
  openGame();
  go().click();
  advance();
  Object.assign(world(), { score: 250, lives: 1 });
  world().ship.safe = 0;
  world().enemyShots.push({ x: world().ship.x, y: world().ship.y, vx: 0, vy: 0 });
  advance();
  expect(frames.size).toBe(0);
  expect(localStorage.getItem('json-scout.game-record')).toBe('250');
  expect(document.querySelector('.game__title').textContent).toBe('New record!');
  go().click();
  advance();
  expect(world()).toMatchObject({ score: 0, lives: 3, over: false });
});

it('remembers the ten reached, and lets you start over', () => {
  localStorage.setItem('json-scout.game-progress', '30');
  openGame();
  expect(go().textContent).toBe('Continue at level 30');
  go().click();
  advance();
  expect(world().level).toBe(30);
  document.querySelector('.modal__x').click();

  openGame();
  document.querySelector('.game__over').click();
  advance();
  expect(world().level).toBe(0);
  expect(localStorage.getItem('json-scout.game-progress')).toBe('0');
});

it('saves the progress on entering a new ten, not from a level picked while developing', () => {
  openGame();
  go().click();
  advance();
  world().level = 12;
  advance();
  expect(localStorage.getItem('json-scout.game-progress')).toBe('10');
  document.querySelector('.modal__x').click();

  openGame();
  const picker = document.querySelector('.game__cover input');
  picker.value = '70';
  picker.dispatchEvent(new Event('change'));
  go().click();
  advance();
  expect(localStorage.getItem('json-scout.game-progress')).toBe('10');
});

it('ignores a damaged record', () => {
  localStorage.setItem('json-scout.game-record', '{"x":1}');
  openGame();
  expect(document.querySelector('.game__hud').textContent).toContain('Record 0');
});

it('can start at a chosen level while developing', () => {
  openGame();
  const picker = document.querySelector('.game__cover input');
  picker.value = '130';
  picker.dispatchEvent(new Event('change'));
  go().click();
  advance();
  expect(world().level).toBe(99);
});

it('has every text in both languages', () => {
  expect(Object.keys(TEXTS.es)).toEqual(Object.keys(TEXTS.en));
});

it('opens from the Plugins menu, also with the arrows', () => {
  const onOpen = vi.fn();
  const menu = createPluginsMenu({
    plugins: [{ id: 'vault', label: 'Vault', description: 'd' }],
    isEnabled: () => false,
    isAvailable: () => true,
    onToggle() {},
    extras: [{ id: 'game', label: 'Scout Attack', description: 'g', action: 'Play', onOpen }],
  });
  document.body.append(menu.element);
  menu.element.click();
  const popover = document.getElementById('plugins-popover');
  expect(document.activeElement.getAttribute('role')).toBe('switch');
  press('ArrowDown', 'keydown', { key: 'ArrowDown' });
  expect(document.activeElement.textContent).toBe('Play');
  press('ArrowDown', 'keydown', { key: 'ArrowDown' });
  expect(document.activeElement.getAttribute('role')).toBe('switch');
  press('ArrowUp', 'keydown', { key: 'ArrowUp' });
  document.activeElement.click();
  expect(onOpen).toHaveBeenCalledOnce();
  expect(popover.hidden).toBe(true);
  expect(document.activeElement).toBe(menu.element);
});
