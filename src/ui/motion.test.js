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

it('animates until Settings says to follow the system, and remembers the choice', () => {
  setSystem(true);
  initMotion();
  expect(motionReduced()).toBe(false);

  const container = document.createElement('div');
  createSettingsPanel(container);
  const select = container.querySelector('[aria-label="Animations"]');
  expect(select.value).toBe('always');
  expect(container.textContent).toContain('turned off');
  select.value = 'system';
  select.dispatchEvent(new Event('change'));
  expect(motionReduced()).toBe(true);

  delete document.documentElement.dataset.motion;
  initMotion();
  expect(motionReduced()).toBe(true);

  select.value = 'always';
  select.dispatchEvent(new Event('change'));
  expect(motionReduced()).toBe(false);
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
