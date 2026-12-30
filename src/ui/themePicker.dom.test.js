// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { currentTheme, editorMode, initTheme, onThemeChange, toggleTheme } from './theme.js';
import { createThemePicker } from './themePicker.js';

let container;
let stop;
let notify;
const root = document.documentElement;
const sheet = () => document.getElementById('theme-style').textContent;
const button = (label) => [...container.querySelectorAll('button')].find((node) => node.textContent === label);
const card = (id) => container.querySelector(`[data-theme="${id}"]`);
const color = (name) => container.querySelector(`[data-color="${name}"]`);
function set(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

beforeEach(() => {
  localStorage.clear();
  initTheme();
  container = document.createElement('div');
  document.body.append(container);
  notify = vi.fn();
  stop = createThemePicker(container, notify);
});
afterEach(() => {
  stop();
  container.remove();
});

it('starts as it always was: Scout at night, with nothing written over it', () => {
  expect(root.getAttribute('data-theme')).toBe('dark');
  expect(sheet()).toBe(':root[data-theme] {}');
  expect(card('scout').getAttribute('aria-pressed')).toBe('true');
});

it('applies a theme, keeps it for the next start and leaves focus on its card', () => {
  card('ocean').focus();
  card('ocean').click();
  expect(sheet()).toContain('--color-bg:#1a2738');
  expect(document.activeElement).toBe(card('ocean'));
  button('Day').click();
  expect(root.getAttribute('data-theme')).toBe('light');
  expect(sheet()).toContain('--color-bg:#f0f6fc');
  initTheme();
  expect(currentTheme().id).toBe('ocean');
  expect(root.getAttribute('data-theme')).toBe('light');
});

it('creates a theme from the current one, each change shown and saved at once', () => {
  card('forest').click();
  button('Create a theme from this one').click();
  expect(document.activeElement).toBe(container.querySelector('.theme-editor__name'));
  const bg = color('bg');
  expect(bg.value).toBe('#1e2b25');
  set(bg, '#112233');
  expect(color('bg')).toBe(bg); // not drawn again: the colour window stays open
  set(container.querySelector('.theme-editor__name'), 'Noche azul');
  const [opacity, corners] = container.querySelectorAll('[type=range]');
  set(opacity, '80');
  set(corners, '12');
  expect(sheet()).toContain('--color-bg:#112233');
  expect(sheet()).toContain('--dialog-opacity:80%');
  expect(sheet()).toContain('--radius-lg:12px');
  initTheme();
  expect(currentTheme()).toMatchObject({ name: 'Noche azul', opacity: 80, corners: 12, dark: { bg: '#112233' }, light: { bg: '#f2f7f0' } });
});

it('edits the day and the night apart', () => {
  button('Create a theme from this one').click();
  set(color('accent'), '#ff0000');
  button('Day').click();
  expect(color('accent').value).toBe('#5e6ad2');
  set(color('accent'), '#00aa00');
  expect(currentTheme()).toMatchObject({ dark: { accent: '#ff0000' }, light: { accent: '#00aa00' } });
});

it('goes back to the cards, edits again, and deletes only on the second click', () => {
  button('Create a theme from this one').click();
  set(container.querySelector('.theme-editor__name'), 'Mío');
  button('Done').click();
  const { id } = currentTheme();
  expect(card(id).textContent).toBe('Mío');
  button('Edit Mío').click();
  button('Delete theme').click();
  expect(currentTheme().id).toBe(id);
  button('Click again to delete it').click();
  expect(currentTheme().id).toBe('scout');
  expect(card(id)).toBeNull();
  expect(localStorage.getItem('json-scout.custom-themes')).toBe('[]');
});

it('starts the editor from the real background, whatever the theme calls it', () => {
  button('Create a theme from this one').click();
  expect(editorMode()).toBe('dark');
  set(color('bg'), '#fafafa');
  expect(root.getAttribute('data-theme')).toBe('dark');
  expect(editorMode()).toBe('light');
});

it('says when it cannot be saved, and still applies', () => {
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
  card('plum').click();
  spy.mockRestore();
  expect(notify).toHaveBeenCalledOnce();
  expect(sheet()).toContain('--color-bg:#2a2135');
});

it('falls back to Scout when the saved theme is gone', () => {
  localStorage.setItem('json-scout.theme-name', 'custom-gone');
  initTheme();
  expect(currentTheme().id).toBe('scout');
});

it('follows the shortcut while open, and nothing after it stops', () => {
  const listener = vi.fn();
  const off = onThemeChange(listener);
  toggleTheme();
  expect(button('Day').getAttribute('aria-pressed')).toBe('true');
  expect(listener).toHaveBeenCalledOnce();
  off();
  stop();
  const before = container.innerHTML;
  toggleTheme();
  expect(container.innerHTML).toBe(before);
  expect(listener).toHaveBeenCalledOnce();
});
