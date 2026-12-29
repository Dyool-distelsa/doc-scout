import { t } from '../i18n.js';
import { button, el } from './dom.js';
import { DOC_KINDS, MARKDOWN_VIEWS, kindLabel } from './docKind.js';
import { icon } from './icons.js';
import { detectMac, formatShortcut } from './shortcuts.js';
import { TOOLS } from './toolCatalog.js';
import { attachTooltip } from './tooltip.js';

const VIEW_LABELS = { raw: t('Raw'), split: t('Split'), preview: t('Preview') };
const VIEW_TITLES = {
  raw: t('Markdown source only'),
  split: t('Source and preview side by side'),
  preview: t('Rendered preview only'),
};

/**
 * A row of toggle buttons where exactly one is pressed.
 * @param {string} label accessible name of the group
 * @param {{ value: string, label: string, title?: string }[]} options
 * @param {(value: string) => void} onPick
 */
export function createSegmented(label, options, onPick) {
  const element = el('div', 'segmented');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', label);
  const buttons = options.map((option) => {
    const node = button(option.label, 'segmented__btn', () => onPick(option.value));
    if (option.title) node.title = option.title;
    node.dataset.value = option.value;
    node.setAttribute('aria-pressed', 'false');
    element.appendChild(node);
    return node;
  });
  return {
    element,
    set(value) {
      for (const node of buttons) node.setAttribute('aria-pressed', String(node.dataset.value === value));
    },
  };
}

/** A round "?" that opens an explanation. */
export function createHelpButton(label, onClick) {
  const node = button('', 'help-btn', onClick);
  node.appendChild(icon('help'));
  node.setAttribute('aria-label', label);
  return node;
}

/**
 * The bar with the tools of the active document: its type, one button per tool
 * of that type (see toolCatalog.js) and a "?" that explains them all.
 * @param {HTMLElement} container
 * @param {Record<string, Function>} handlers actions by name, plus
 *   `modeChange(kind)`, `markdownViewChange(view)`, `indentChange(indent)`,
 *   `showPanel(tab)` and `toolsHelp()`
 */
export function createToolStrip(container, handlers) {
  container.replaceChildren();
  const isMac = detectMac();

  const modeSelect = el('select', 'tool-strip__type');
  modeSelect.setAttribute('aria-label', t('Document mode'));
  for (const kind of DOC_KINDS) modeSelect.add(new Option(kindLabel(kind), kind));
  modeSelect.addEventListener('change', () => handlers.modeChange?.(modeSelect.value));
  attachTooltip(modeSelect, () => ({
    name: t('Document type'),
    what: t('Decides which tools you see here and on the right.'),
    how: t('Doc Scout picks it from the file; change it if it got it wrong.'),
  }));
  container.appendChild(modeSelect);

  const viewSwitch = createSegmented(
    t('Markdown view'),
    MARKDOWN_VIEWS.map((view) => ({ value: view, label: VIEW_LABELS[view], title: VIEW_TITLES[view] })),
    (view) => handlers.markdownViewChange?.(view)
  );

  const indentSelect = el('select');
  indentSelect.title = t('Indentation used by Format');
  indentSelect.setAttribute('aria-label', t('Indent'));
  for (const [value, label] of [['2', t('2 spaces')], ['4', t('4 spaces')], ['tab', t('Tab')]]) {
    indentSelect.add(new Option(label, value));
  }
  indentSelect.addEventListener('change', () => {
    handlers.indentChange?.(indentSelect.value === 'tab' ? 'tab' : Number(indentSelect.value));
  });

  /** One set of buttons per kind; only the active one shows. */
  const sets = {};
  for (const kind of DOC_KINDS) {
    const set = el('div', 'tool-strip__tools');
    if (kind === 'markdown') set.appendChild(viewSwitch.element);
    let lastGroup = null;
    for (const tool of TOOLS[kind]) {
      if (!tool.group) continue;
      if (lastGroup !== null && tool.group !== lastGroup) set.appendChild(el('span', 'tool-strip__divider'));
      lastGroup = tool.group;
      const node = button('', 'tool-btn', () => (tool.action ? handlers[tool.action]?.() : handlers.showPanel?.(tool.tab)));
      node.setAttribute('aria-label', tool.name);
      node.append(icon(tool.icon), el('span', undefined, tool.name));
      if (tool.action) node.dataset.action = tool.action;
      else node.dataset.panel = tool.tab;
      attachTooltip(node, () => ({ ...tool, shortcut: formatShortcut(tool.action, isMac) }));
      set.appendChild(node);
    }
    if (kind === 'json') set.append(el('span', 'tool-strip__divider'), indentSelect);
    container.appendChild(set);
    sets[kind] = set;
  }

  const help = createHelpButton(t('What does each tool do?'), () => handlers.toolsHelp?.());
  help.classList.add('tool-strip__help');
  help.appendChild(el('span', undefined, t('What does each tool do?')));
  container.appendChild(help);

  /**
   * Make room when the tools do not fit, as little as needed: first the text
   * of "?" goes, then the icons, and last the names (the tooltips stay).
   */
  function fit() {
    for (let level = 0; level <= 3; level += 1) {
      container.dataset.compact = String(level);
      if (container.scrollWidth <= container.clientWidth) return;
    }
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(container);

  const setPressed = (action, pressed) => {
    for (const node of container.querySelectorAll(`[data-action="${action}"]`)) {
      node.setAttribute('aria-pressed', String(pressed));
    }
  };

  return {
    /** Show the tools of `kind`. @param {import('./docKind.js').DocKind} kind */
    setMode(kind) {
      modeSelect.value = kind;
      for (const [name, set] of Object.entries(sets)) set.hidden = name !== kind;
      fit();
    },
    /** @param {boolean} on whether a document is being compared */
    setDiff: (on) => setPressed('diffToggle', on),
    /** @param {boolean} hidden whether `.env` values are covered */
    setSecretsHidden: (hidden) => setPressed('toggleSecrets', hidden),
    /** @param {import('./docKind.js').MarkdownView} view */
    setMarkdownView: (view) => viewSwitch.set(view),
  };
}
