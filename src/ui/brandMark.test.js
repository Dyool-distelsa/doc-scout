// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createBrandMark } from './brandMark.js';
import { createTabStrip } from './tabStrip.js';

it('draws the same shapes and colours as the app icon', () => {
  const icon = readFileSync('src-tauri/icons/icon.svg', 'utf8');
  const [tile, ...shapes] = createBrandMark('x').querySelectorAll('path');
  expect(icon).toContain(`fill="${tile.getAttribute('fill')}"`);
  expect(shapes).toHaveLength(4);
  for (const shape of shapes) {
    expect(icon).toContain(`d="${shape.getAttribute('d')}" fill="${shape.getAttribute('fill')}"`);
  }
});

it('animates only the tabs that were just opened', () => {
  const container = document.createElement('div');
  const strip = createTabStrip(container, { onActivate() {}, onClose() {}, onNew() {} });
  const tab = (id) => ({ id, title: id, path: null, dirty: false });
  const fresh = () => [...container.querySelectorAll('.doc-tab--new')].map((node) => node.dataset.id);
  strip.render({ tabs: [tab('a')], activeId: 'a' });
  expect(fresh()).toEqual([]);
  strip.render({ tabs: [tab('a'), tab('b')], activeId: 'b' });
  expect(fresh()).toEqual(['b']);
  strip.render({ tabs: [tab('a'), tab('b')], activeId: 'a' });
  expect(fresh()).toEqual([]);
});
