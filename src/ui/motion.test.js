// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { initMotion, motionReduced } from './motion.js';
import { createSettingsPanel } from './settings.js';

const setSystem = (reduce) => {
  window.matchMedia = () => ({ matches: reduce });
};

afterEach(() => {
  delete window.matchMedia;
  delete document.documentElement.dataset.motion;
  localStorage.clear();
});

it('follows the system until Settings says otherwise, and remembers the choice', () => {
  setSystem(true);
  initMotion();
  expect(motionReduced()).toBe(true);

  const container = document.createElement('div');
  createSettingsPanel(container);
  const select = container.querySelector('[aria-label="Animations"]');
  expect(select.value).toBe('system');
  expect(container.textContent).toContain('turned off');
  select.value = 'always';
  select.dispatchEvent(new Event('change'));
  expect(motionReduced()).toBe(false);

  delete document.documentElement.dataset.motion;
  initMotion();
  expect(motionReduced()).toBe(false);

  select.value = 'system';
  select.dispatchEvent(new Event('change'));
  expect(motionReduced()).toBe(true);
});

it('does not animate less when the system allows animations', () => {
  setSystem(false);
  initMotion();
  expect(motionReduced()).toBe(false);
});

it('lets the preference lift the reduced-motion rule in the stylesheet', () => {
  const css = readFileSync('src/styles/main.css', 'utf8');
  const rule = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)')).split('{')[1];
  for (const selector of rule.split(',')) expect(selector).toContain(":root:not([data-motion='always']) *");
});
