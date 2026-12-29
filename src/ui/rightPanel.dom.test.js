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

describe('panels of the other kinds', () => {
  const names = ['tree', 'filter', 'diff', 'convert'];
  let panel;
  let opened;
  beforeEach(() => {
    opened = [];
    document.body.innerHTML = `
      <nav id="tabs">${names.map((n) => `<button class="tab" data-tab="${n}" data-kinds="json yaml env text"></button>`).join('')}</nav>
      <div id="panels">${names.map((n) => `<div class="tab-panel" data-panel="${n}"></div>`).join('')}</div>`;
    panel = initRightPanel({
      tabsEl: document.getElementById('tabs'),
      panelsEl: document.getElementById('panels'),
      onOpenText: (...args) => opened.push(args),
    });
  });
  const buttons = () => [...document.querySelectorAll('[data-panel="convert"] button')].filter((b) => !b.closest('[hidden]'));
  const click = (label) => buttons().find((b) => b.textContent === label).click();

  it('offers the conversions of the kind and opens the result as its own kind', () => {
    panel.setKind('env');
    panel.renderConvert(() => 'A=1');
    expect(buttons().map((b) => b.textContent)).toEqual(['.env → JSON']);
    click('.env → JSON');
    click('Open in New Tab');
    expect(opened).toEqual([['{\n  "A": "1"\n}', 'json']]);
    panel.setKind('json');
    expect(buttons().map((b) => b.textContent)).toEqual(['JSON → YAML', 'JSON → CSV', 'JSON → .env']);
    expect(document.querySelector('[data-panel="convert"] pre').textContent).toBe('');
  });

  it('leaves the values out of the .env diff while they are hidden', () => {
    const rows = [{ key: 'KEY', kind: 'changed', left: 's3cret', right: 'other' }];
    const text = () => document.querySelector('[data-panel="diff"]').textContent;
    panel.renderEnvDiff(rows, { hidden: true, other: 'b' });
    expect(text()).toContain('KEY');
    expect(text()).not.toContain('s3cret');
    panel.renderEnvDiff(rows, { hidden: false, other: 'b' });
    expect(text()).toContain('s3cret → other');
  });
});
