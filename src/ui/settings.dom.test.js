// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createSettingsPanel } from './settings.js';

afterEach(() => localStorage.clear());

it('saves the language that was picked and asks for the restart it needs', () => {
  const container = document.createElement('div');
  const onLanguageChange = vi.fn();
  createSettingsPanel(container, undefined, { onLanguageChange });
  const select = [...container.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'es'));
  select.value = 'es';
  select.dispatchEvent(new Event('change'));
  expect(localStorage.getItem('json-scout.language')).toBe('es');
  expect(onLanguageChange).toHaveBeenCalledWith('es');
});
