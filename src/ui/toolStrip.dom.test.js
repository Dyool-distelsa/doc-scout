// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import { DOC_KINDS } from './docKind.js';
import { createHelpPanel } from './helpPanel.js';
import { icon } from './icons.js';
import { COMMON_TOOLS, TOOLS, panelTool } from './toolCatalog.js';
import { createToolStrip } from './toolStrip.js';

let calls;
let strip;
let container;
const handlers = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
const visible = () => [...container.querySelectorAll('.tool-btn')].filter((node) => !node.closest('[hidden]'));

beforeEach(() => {
  calls = [];
  document.body.innerHTML = '<div id="strip"></div>';
  container = document.getElementById('strip');
  strip = createToolStrip(container, handlers);
});
afterEach(() => vi.useRealTimers());

describe('tool catalogue', () => {
  it('explains every panel tab of every kind and has an icon for every tool', () => {
    const page = new DOMParser().parseFromString(html, 'text/html');
    for (const tab of page.querySelectorAll('#right-panel-tabs .tab')) {
      for (const kind of (tab.dataset.kinds ?? 'json').split(' ')) {
        expect(panelTool(kind, tab.dataset.tab), `${kind} ${tab.dataset.tab}`).toBeDefined();
      }
    }
    for (const tool of [...Object.values(TOOLS).flat(), ...COMMON_TOOLS]) {
      expect(icon(tool.icon).firstChild.getAttribute('d'), tool.name).not.toBe('undefined');
      expect(tool.what).toMatch(/\.$/);
    }
  });
});

describe('createToolStrip', () => {
  it('shows only the tools of the kind and runs them', () => {
    strip.setMode('env');
    expect(visible().map((node) => node.textContent)).toEqual(['Hide Values', 'Sort Variables', 'Convert', 'Diff']);
    for (const node of visible()) node.click();
    expect(calls).toEqual([['toggleSecrets'], ['sortKeys'], ['showPanel', 'convert'], ['diffToggle']]);
  });

  it('marks Diff as on for every kind', () => {
    strip.setDiff(true);
    for (const kind of DOC_KINDS) {
      strip.setMode(kind);
      expect(visible().find((node) => node.textContent === 'Diff').getAttribute('aria-pressed')).toBe('true');
    }
  });

  it('explains a tool while the pointer rests on it', () => {
    vi.useFakeTimers();
    strip.setMode('json');
    const repair = visible().find((node) => node.textContent === 'Repair');
    repair.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(1000);
    const card = document.querySelector('[role="tooltip"]');
    expect(card.textContent).toContain('Fixes broken JSON');
    expect(repair.getAttribute('aria-describedby')).toBe(card.id);
    repair.dispatchEvent(new Event('pointerleave'));
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('opens the guide from the "?"', () => {
    container.querySelector('.tool-strip__help').click();
    expect(calls).toEqual([['toolsHelp']]);
  });
});

describe('Help guide', () => {
  it('starts with the tools of the open document, usable from there', () => {
    const onUse = vi.fn();
    createHelpPanel(container, { isTauri: false, notify: vi.fn(), kind: 'yaml', onUse });
    const list = () => container.querySelector('.tool-guide');
    expect(list().textContent).toContain('Evens out the indentation');
    list().querySelector('[aria-label="Use Format"]').click();
    expect(onUse).toHaveBeenCalledWith(TOOLS.yaml[0]);

    [...container.querySelectorAll('.segmented__btn')].find((node) => node.dataset.value === 'env').click();
    expect(list().textContent).toContain('Hide Values');
    // Another kind's tools are only explained.
    expect(list().querySelector('button')).toBeNull();
  });
});
