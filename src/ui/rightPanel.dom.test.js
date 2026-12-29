// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { initRightPanel, TREE_PAGE_SIZE } from './rightPanel.js';

const rows = () => document.querySelectorAll('.tree-node__row').length;
const tab = (name) => document.querySelector(`[data-tab="${name}"]`);

function render(panel, value) {
  panel.renderTree(JSON.stringify(value), { valid: true, value });
}

describe('tree panel', () => {
  let panel;
  beforeEach(() => {
    document.body.innerHTML = `
      <nav id="tabs"><button class="tab active" data-tab="tree"></button><button class="tab" data-tab="stats"></button></nav>
      <div id="panels"><div class="tab-panel active" data-panel="tree"></div><div class="tab-panel" data-panel="stats"></div></div>`;
    panel = initRightPanel({ tabsEl: document.getElementById('tabs'), panelsEl: document.getElementById('panels') });
  });

  it('draws a long list one page at a time, down to the last item', () => {
    const total = TREE_PAGE_SIZE * 2 + 3;
    render(panel, Array.from({ length: total }, (_, i) => i));
    expect(rows()).toBe(TREE_PAGE_SIZE + 1);
    const more = () => document.querySelector('.tree-node__more');
    expect(more().textContent).toContain(String(TREE_PAGE_SIZE + 3));
    more().click();
    more().click();
    expect(rows()).toBe(total + 1);
    expect(more()).toBeNull();
    const keys = [...document.querySelectorAll('.tree-node__key')].map((k) => k.textContent);
    expect(keys.slice(1)).toEqual(Array.from({ length: total }, (_, i) => String(i)));
  });

  it('shows a short document whole', () => {
    render(panel, { a: 1, b: [1, 2] });
    expect(rows()).toBe(3);
    expect(document.querySelector('.tree-node__more')).toBeNull();
  });

  it('waits until the Tree tab is shown, then draws the latest document', () => {
    tab('stats').click();
    render(panel, { old: 1 });
    render(panel, { a: 1, b: 2 });
    expect(rows()).toBe(0);
    tab('tree').click();
    expect(rows()).toBe(3);
  });
});

describe('panel tabs per document kind', () => {
  it('comes back to the tab picked for a kind after a kind that lacks it', () => {
    document.body.innerHTML = `
      <nav id="tabs"><button class="tab active" data-tab="tree"></button><button class="tab" data-tab="diff" data-kinds="json text"></button></nav>
      <div id="panels"><div class="tab-panel active" data-panel="tree"></div><div class="tab-panel" data-panel="diff"></div></div>`;
    const panel = initRightPanel({ tabsEl: document.getElementById('tabs'), panelsEl: document.getElementById('panels') });
    panel.setKind('text');
    expect(tab('diff').classList.contains('active')).toBe(true);
    panel.setKind('json');
    expect(tab('tree').classList.contains('active')).toBe(true);
  });
});
