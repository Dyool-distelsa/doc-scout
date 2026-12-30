// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createTabStrip } from './tabStrip.js';

afterEach(() => vi.unstubAllGlobals());

it('keeps the active tab in sight when the strip gets narrower', () => {
  let resized;
  vi.stubGlobal('ResizeObserver', class { constructor(callback) { resized = callback; } observe() {} });
  const shown = [];
  Element.prototype.scrollIntoView = function () { shown.push(this.dataset.id); };
  const strip = createTabStrip(document.createElement('div'), { onActivate() {}, onClose() {}, onNew() {} });
  strip.render({ tabs: [{ id: 'a', title: 'a' }, { id: 'b', title: 'b' }], activeId: 'b' });
  shown.length = 0;
  resized();
  expect(shown).toEqual(['b']);
  delete Element.prototype.scrollIntoView;
});
