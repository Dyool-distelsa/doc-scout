import { t } from '../i18n.js';
import { envToJson, jsonToEnv } from '../tools/envTools.js';
import { parseJson, stringifyJson } from '../tools/exactJson.js';
import { filterLines } from '../tools/textLines.js';
import { buildTree } from '../tools/tree.js';
import { computeStatsFromValue } from '../tools/stats.js';
import { queryJson } from '../tools/query.js';
import { isMongoQuery, mongoFind } from '../tools/mongoQuery.js';

/** Most query results drawn; a 100 MB document can match millions. */
const MAX_QUERY_RESULTS = 500;

/** Characters drawn of one filtered line. */
const MAX_FILTER_LINE = 1000;

/** Children of one tree node drawn at a time; the rest wait behind a button. */
export const TREE_PAGE_SIZE = 200;

function describeMongoCount(count, returned, shown) {
  const docs = t('{0} document{1} matched', count, count === 1 ? '' : 's');
  if (shown < returned) return t('{0} (showing {1})', docs, shown);
  if (returned < count) return t('{0} ({1} returned)', docs, returned);
  return docs;
}
import { diffJson, describeDiff } from '../tools/diff.js';
import { jsonToYaml, yamlToJson, jsonToCsv } from '../tools/convert.js';
import { formatBytes } from '../tools/jsonUtils.js';
import { el } from './dom.js';
import { createHelpButton } from './toolStrip.js';
import { panelTool } from './toolCatalog.js';
import { debounce } from './debounce.js';
import { MASK } from './vaultPush.js';
import { unifiedDiff, hunkHeader } from './unifiedDiff.js';

/** Most differences drawn; a change in every row of a large document would freeze the panel. */
const MAX_DIFF_ROWS = 1000;

/** The JSON of a `.env` with its values covered. */
const maskJson = (text) => JSON.stringify(JSON.parse(text), (key, value) => (key === '' ? value : MASK), 2);

/**
 * Wire up the right-hand tabbed panel: Tree / Query / Diff / Convert / Stats
 * for JSON, Outline / Diff for Markdown (a tab's `data-kinds` lists the
 * document kinds it applies to; see `setKind`).
 * @param {{ tabsEl: HTMLElement, panelsEl: HTMLElement, onCopyPath: (path: string) => void, onNotify: (msg: string, kind?: string) => void,
 *   onCopyText?: (text: string) => void, onOpenText?: (text: string, kind: string) => void,
 *   hintEl?: HTMLElement, onHelp?: () => void,
 *   runBusy?: (step: string, work: () => void) => void }} refs
 *   `runBusy` runs work that can take long, saying what it is (`step`);
 *   `hintEl` says what the open panel does, next to a "?" that calls `onHelp`;
 *   `onOpenText` shows a converted document in a tab of its own
 */
export function initRightPanel({ tabsEl, panelsEl, onCopyPath, onNotify, onCopyText, onOpenText, hintEl, onHelp, runBusy = (step, work) => work() }) {
  const tabs = [...tabsEl.querySelectorAll('.tab')];
  const panels = {};
  for (const panel of panelsEl.querySelectorAll('.tab-panel')) {
    panels[panel.dataset.panel] = panel;
  }

  // A single absolutely-positioned pill slides under the active tab instead
  // of the background snapping between tabs. It is placed without a
  // transition the first time (so it does not sweep in from the left), and
  // re-placed on resize since tab widths are fluid.
  /** Stats input that arrived while the Stats tab was hidden. */
  let pendingStats = null;
  /** The same for the Tree tab. */
  let pendingTree = null;

  const indicator = document.createElement('span');
  indicator.className = 'tab-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  tabsEl.appendChild(indicator);

  function placeIndicator() {
    const active = tabs.find((t) => t.classList.contains('active'));
    // A collapsed panel is display:none, so there is nothing to measure yet.
    if (!active || active.offsetWidth === 0) return;
    indicator.style.width = `${active.offsetWidth}px`;
    indicator.style.transform = `translateX(${active.offsetLeft}px)`;
    if (!indicator.classList.contains('tab-indicator--ready')) {
      void indicator.offsetWidth;
      indicator.classList.add('tab-indicator--ready');
    }
  }

  /** Say what the open panel is for. */
  function drawHint(tab) {
    const tool = panelTool(currentKind, tab.dataset.tab);
    if (!hintEl) return;
    hintEl.replaceChildren();
    if (!tool) return;
    const text = el('p', undefined, tool.what);
    if (tool.how) text.append(' ', el('span', 'panel-hint__how', tool.how));
    hintEl.append(text, createHelpButton(t('What does each tool do?'), () => onHelp?.()));
  }

  function selectTab(tab) {
    drawHint(tab);
    tabs.forEach((t) => t.classList.remove('active'));
    Object.values(panels).forEach((p) => p.classList.remove('active'));
    tab.classList.add('active');
    panels[tab.dataset.tab]?.classList.add('active');
    if (tab.dataset.tab === 'stats' && pendingStats) {
      const [text, parseResult] = pendingStats;
      pendingStats = null;
      renderStats(text, parseResult);
    }
    if (tab.dataset.tab === 'tree' && pendingTree) renderTree(...pendingTree);
    placeIndicator();
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => selectTab(tab));
  });

  /** Tab picked last for each document kind, restored when it comes back. */
  const lastTabByKind = {};
  let currentKind = 'json';

  /**
   * Show only the tabs that apply to `kind`, keeping (or restoring) the tab
   * the user had picked for it.
   * @param {import('./docKind.js').DocKind} kind
   */
  function setKind(kind) {
    if (kind === currentKind) return;
    const active = tabs.find((t) => t.classList.contains('active'));
    if (active) lastTabByKind[currentKind] = active.dataset.tab;
    currentKind = kind;
    // Input of the previous document; the caller renders the new one next.
    pendingStats = null;
    pendingTree = null;
    resetResults();
    const applies = (t) => (t.dataset.kinds ?? 'json').split(' ').includes(kind);
    for (const tab of tabs) tab.hidden = !applies(tab);
    const preferred = tabs.find((t) => t.dataset.tab === lastTabByKind[kind] && applies(t));
    const next = preferred ?? (active && applies(active) ? active : tabs.find(applies));
    if (next) selectTab(next);
  }

  /** Another document is shown: results of the previous one must not pass for its own. */
  function resetResults() {
    resetQuery();
    resetConvert();
  }

  /** Open the panel `name`, ready to type in when it has a field. */
  function showTab(name) {
    const tab = tabs.find((t) => t.dataset.tab === name && !t.hidden);
    if (!tab) return;
    selectTab(tab);
    panels[name].querySelector('input, textarea')?.focus();
  }

  drawHint(tabs.find((t) => t.classList.contains('active')) ?? tabs[0]);
  placeIndicator();
  if (typeof ResizeObserver !== 'undefined') {
    // Also fires when the panel goes from collapsed (display:none) to visible.
    new ResizeObserver(placeIndicator).observe(tabsEl);
  }

  /** Draw one page of `children` from `start`, then a button for the rest. */
  function appendChildPage(container, children, start) {
    const end = Math.min(start + TREE_PAGE_SIZE, children.length);
    for (let i = start; i < end; i += 1) container.appendChild(renderTreeNode(children[i]));
    if (end === children.length) return;
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'tree-node__more';
    more.textContent = t('Show more ({0} left)', children.length - end);
    more.addEventListener('click', () => {
      more.remove();
      appendChildPage(container, children, end);
    });
    container.appendChild(more);
  }

  /**
   * Render one tree row. Object/array nodes only materialize their own
   * children's DOM the first time they are expanded (and hide, rather
   * than destroy, on collapse) — this is what keeps a large document
   * from freezing the UI: `buildTree` already defers building the
   * underlying node graph per level, and this defers the DOM to match.
   * `isRoot` renders the top level pre-expanded so the immediate shape
   * of the document is visible right away, matching prior behavior;
   * everything below that materializes on demand.
   */
  function renderTreeNode(node, isRoot = false) {
    const wrapper = document.createElement('div');
    wrapper.className = 'tree-node';

    const row = document.createElement('div');
    row.className = 'tree-node__row';

    const isContainer = node.type === 'object' || node.type === 'array';
    const childCount = isContainer ? node.childCount : 0;

    const toggle = document.createElement('span');
    toggle.className = 'tree-node__toggle';
    // A single glyph that rotates via CSS on expand/collapse (see
    // .tree-node__toggle--expanded), rather than swapping between two
    // different characters — that's what lets the rotation animate.
    toggle.textContent = childCount > 0 ? '▸' : '';

    const keyEl = document.createElement('span');
    keyEl.className = 'tree-node__key';
    keyEl.textContent = node.key;

    const typeEl = document.createElement('span');
    typeEl.className = 'tree-node__type';
    typeEl.textContent = node.type;

    row.appendChild(toggle);
    row.appendChild(keyEl);
    row.appendChild(typeEl);

    // `gridWrap` is the always-present (but empty until first expand)
    // animation wrapper; `childrenContainer` is the actual child DOM,
    // still built lazily on first expand only — this split is what keeps
    // the CSS grid-rows expand/collapse animation from requiring the
    // children to exist (or be measured) up front.
    let gridWrap = null;
    let childrenContainer = null;
    let expanded = false;

    function ensureGridWrap() {
      if (gridWrap) return;
      gridWrap = document.createElement('div');
      gridWrap.className = 'tree-node__children-grid';
      wrapper.appendChild(gridWrap);
    }

    function buildChildrenDom() {
      childrenContainer = document.createElement('div');
      childrenContainer.className = 'tree-node__children';
      appendChildPage(childrenContainer, node.children, 0);
      ensureGridWrap();
      gridWrap.appendChild(childrenContainer);
    }

    function setExpanded(next) {
      const isFirstExpand = next && !childrenContainer;
      if (isFirstExpand) buildChildrenDom();
      expanded = next;
      ensureGridWrap();
      if (isFirstExpand) {
        // The grid wrapper was only just attached above: force a reflow so
        // its collapsed (0fr) state is committed before switching to
        // expanded, otherwise both changes land in the same frame and the
        // browser has nothing to transition from.
        void gridWrap.offsetHeight;
      }
      gridWrap.classList.toggle('tree-node__children-grid--expanded', expanded);
      toggle.classList.toggle('tree-node__toggle--expanded', expanded);
    }

    if (!isContainer) {
      const valueEl = document.createElement('span');
      valueEl.className = 'tree-node__value';
      valueEl.textContent = stringifyJson(node.value);
      row.appendChild(valueEl);
    } else if (childCount > 0) {
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        setExpanded(!expanded);
      });
    }

    row.title = t('Click to copy path: {0}', node.path);
    row.addEventListener('click', (e) => {
      if (isContainer) return; // handled above (toggle); leaves copy on click too
      e.stopPropagation();
      onCopyPath?.(node.path);
    });
    if (isContainer) {
      keyEl.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        onCopyPath?.(node.path);
      });
    }

    wrapper.appendChild(row);
    if (isRoot && childCount > 0) setExpanded(true);
    return wrapper;
  }

  /**
   * @param {string} text
   * @param {{ valid: true, value: * } | { valid: false, error: { message: string } }} [parseResult]
   *   Already-parsed document, shared with validation/stats for this
   *   refresh cycle so the tree does not re-parse `text` on its own.
   */
  function renderTree(text, parseResult) {
    const panel = panels.tree;
    panel.innerHTML = '';
    if (!panel.classList.contains('active')) {
      pendingTree = [text, parseResult];
      return;
    }
    pendingTree = null;
    if (!text || text.trim() === '') {
      panel.textContent = t('Nothing to show yet.');
      return;
    }
    if (!parseResult || !parseResult.valid) {
      const message = parseResult?.error?.message ?? t('Invalid JSON');
      panel.textContent = t('Cannot build tree: {0}', message);
      return;
    }
    try {
      const tree = buildTree(parseResult.value);
      panel.appendChild(renderTreeNode(tree, true));
    } catch (err) {
      panel.textContent = t('Cannot build tree: {0}', err.message);
    }
  }

  /**
   * @param {string} text
   * @param {{ valid: true, value: * } | { valid: false, error: { message: string } }} [parseResult]
   *   Already-parsed document, shared with validation/tree for this
   *   refresh cycle so stats do not re-parse `text` on their own.
   */
  function renderStats(text, parseResult) {
    const panel = panels.stats;
    // Walking every value of a large document is wasted while Stats is not
    // the tab shown: remember the input and render on the next visit.
    if (!panel.classList.contains('active')) {
      pendingStats = [text, parseResult];
      return;
    }
    pendingStats = null;
    // Animate the entrance only when stats were not already on screen; a
    // rebuild during typing must not replay the animation.
    const alreadyShowingStats = panel.querySelector('.stats-grid') !== null;
    panel.classList.toggle('stats--entering', !alreadyShowingStats);
    panel.innerHTML = '';
    if (!text || text.trim() === '') {
      panel.textContent = t('Nothing to show yet.');
      return;
    }
    if (!parseResult || !parseResult.valid) {
      const message = parseResult?.error?.message ?? t('Invalid JSON');
      panel.textContent = t('Cannot compute stats: {0}', message);
      return;
    }
    try {
      const stats = computeStatsFromValue(parseResult.value, text);
      const grid = document.createElement('div');
      grid.className = 'stats-grid';
      const tiles = [
        [t('Byte size'), formatBytes(stats.byteSize)],
        [t('Lines'), stats.lineCount],
        [t('Max depth'), stats.maxDepth],
        [t('Total keys'), stats.totalKeys],
        [t('Arrays'), stats.arrayCount],
      ];
      tiles.forEach(([label, value], index) => {
        const tile = document.createElement('div');
        tile.className = 'stats-tile';
        // Drives the CSS entrance stagger (animation-delay).
        tile.style.setProperty('--i', String(index));
        const labelEl = document.createElement('span');
        labelEl.className = 'stats-tile__label';
        labelEl.textContent = label;
        const valueEl = document.createElement('span');
        valueEl.className = 'stats-tile__value';
        valueEl.textContent = String(value);
        tile.appendChild(labelEl);
        tile.appendChild(valueEl);
        grid.appendChild(tile);
      });
      panel.appendChild(grid);

      const histogram = document.createElement('div');
      histogram.className = 'stats-histogram';

      const histTitle = document.createElement('div');
      histTitle.className = 'stats-histogram__title';
      histTitle.textContent = t('Type histogram');
      histogram.appendChild(histTitle);

      const list = document.createElement('div');
      list.className = 'stats-histogram__list';
      const counts = Object.values(stats.typeHistogram);
      const maxCount = Math.max(1, ...counts);
      Object.entries(stats.typeHistogram).forEach(([type, count], index) => {
        const row = document.createElement('div');
        row.className = 'stats-histogram__row';
        row.style.setProperty('--i', String(index));
        if (count === 0) row.classList.add('stats-histogram__row--zero');

        const labelEl = document.createElement('span');
        labelEl.className = 'stats-histogram__label';
        labelEl.textContent = type;

        const barTrack = document.createElement('div');
        barTrack.className = 'stats-histogram__bar-track';
        const bar = document.createElement('div');
        bar.className = 'stats-histogram__bar';
        const percent = count > 0 ? (count / maxCount) * 100 : 0;
        bar.style.setProperty('--bar-percent', `${percent}%`);
        barTrack.appendChild(bar);

        const countEl = document.createElement('span');
        countEl.className = 'stats-histogram__count';
        countEl.textContent = String(count);

        row.appendChild(labelEl);
        row.appendChild(barTrack);
        row.appendChild(countEl);
        list.appendChild(row);
      });
      histogram.appendChild(list);
      panel.appendChild(histogram);
    } catch (err) {
      panel.textContent = t('Cannot compute stats: {0}', err.message);
    }
  }

  let queryPanelBuilt = false;
  /** Clears the result, not the query. */
  let resetQuery = () => {};
  /** @param {() => string} getText @param {(text: string) => *} [parse] reads the document's kind */
  function renderQuery(getText, parse = parseJson) {
    const panel = panels.query;
    if (!queryPanelBuilt) {
      panel.innerHTML = '';
      const input = document.createElement('textarea');
      input.className = 'query-input';
      input.rows = 3;
      input.spellcheck = false;
      input.placeholder =
        t('{ age: { $gt: 30 }, "address.city": /lima/i }, { name: 1 }\n.sort({ age: -1 }).limit(20)\n\nor JSONPath: $..author');
      const summary = document.createElement('div');
      summary.className = 'query-summary';
      const results = document.createElement('div');
      results.className = 'query-results';
      const run = () => {
        const expr = input.value.trim();
        summary.textContent = '';
        if (!expr) {
          results.textContent = '';
          return;
        }
        try {
          const parsed = parse(getText());
          if (isMongoQuery(expr)) {
            const { results: docs, count } = mongoFind(parsed, expr);
            const shown = docs.slice(0, MAX_QUERY_RESULTS);
            summary.textContent = describeMongoCount(count, docs.length, shown.length);
            results.textContent = shown.map((d) => `// ${d.path}\n${stringifyJson(d.value, 2)}`).join('\n\n');
          } else {
            const matches = queryJson(parsed, expr);
            const shown = matches.slice(0, MAX_QUERY_RESULTS);
            summary.textContent =
              shown.length < matches.length ? t('{0} matches (showing {1})', matches.length, shown.length) : t('{0} matches', matches.length);
            results.textContent = stringifyJson(
              shown.map((m) => ({ path: m.path, value: m.value })),
              2
            );
          }
        } catch (err) {
          results.textContent = t('Error: {0}', err.message);
        }
      };
      input.addEventListener('keydown', (e) => {
        // Enter runs; Shift+Enter adds a line for a longer query.
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          runBusy(t('Searching…'), run);
        }
      });
      panel.appendChild(input);
      panel.appendChild(summary);
      panel.appendChild(results);
      queryPanelBuilt = true;
      resetQuery = () => {
        summary.textContent = '';
        results.textContent = '';
      };
    }
  }

  let convertPanelBuilt = false;
  let secretsHidden = false;
  /** Draws the result again. */
  let drawConvert = () => {};
  /** Clears the result and shows the conversions of the current kind. */
  let resetConvert = () => {};
  function renderConvert(getText) {
    const panel = panels.convert;
    if (convertPanelBuilt) return;
    panel.innerHTML = '';

    const buttons = document.createElement('div');
    buttons.style.display = 'flex';
    buttons.style.gap = '6px';
    buttons.style.marginBottom = '8px';
    buttons.style.flexWrap = 'wrap';

    const output = document.createElement('pre');
    output.className = 'query-results';
    output.style.whiteSpace = 'pre-wrap';

    // What to do with the last result; hidden until there is one.
    let result = null;
    const resultActions = document.createElement('div');
    resultActions.className = 'convert-actions';
    for (const [label, run] of [
      [t('Open in New Tab'), () => onOpenText?.(result.text, result.kind)],
      [t('Copy'), () => onCopyText?.(result.text)],
    ]) {
      const btn = document.createElement('button');
      btn.className = 'tool-btn';
      btn.textContent = label;
      btn.addEventListener('click', run);
      resultActions.appendChild(btn);
    }
    drawConvert = () => {
      const masked = secretsHidden && result?.source === 'env';
      output.textContent = masked ? maskJson(result.text) : (result?.text ?? '');
      resultActions.hidden = !result;
    };
    const show = (next) => {
      result = next;
      drawConvert();
    };

    /** Source kind, label, conversion and the kind of the result. */
    const actions = [
      ['json', 'JSON → YAML', jsonToYaml, 'yaml'],
      ['json', 'JSON → CSV', jsonToCsv, 'text'],
      ['json', 'JSON → .env', jsonToEnv, 'env'],
      ['yaml', 'YAML → JSON', yamlToJson, 'json'],
      ['env', '.env → JSON', envToJson, 'json'],
    ];

    for (const [source, label, convert, kind] of actions) {
      const btn = document.createElement('button');
      btn.className = 'tool-btn';
      btn.textContent = label;
      btn.dataset.source = source;
      const run = () => {
        try {
          show({ text: convert(getText()), kind, source });
        } catch (err) {
          onNotify?.(t('Conversion failed: {0}', err.message), 'error');
        }
      };
      btn.addEventListener('click', () => runBusy(t('Converting…'), run));
      buttons.appendChild(btn);
    }

    panel.append(buttons, resultActions, output);
    convertPanelBuilt = true;
    resetConvert = () => {
      show(null);
      for (const btn of buttons.children) btn.hidden = btn.dataset.source !== currentKind;
    };
    resetConvert();
  }

  /** Whether the values that came from a `.env` are shown. */
  function setSecretsHidden(hidden) {
    secretsHidden = hidden;
    drawConvert();
  }

  let filterInput = null;
  /** Reads the current text; replaced on every refresh. */
  let filterSource = { getText: () => '', onPick: () => {} };
  /**
   * Lines of a text or log that match what is typed; picking one goes there.
   * @param {() => string} getText
   * @param {(line: number) => void} onPick
   */
  function renderFilter(getText, onPick) {
    filterSource = { getText, onPick };
    const panel = panels.filter;
    if (filterInput) {
      filterInput.run();
      return;
    }
    const input = document.createElement('input');
    input.type = 'search';
    input.className = 'query-input';
    input.spellcheck = false;
    input.placeholder = 'error   /time(d )?out/i   !debug';
    input.title = t('Text, a /regular expression/, or ! first for the lines without it');
    input.setAttribute('aria-label', t('Filter lines'));
    const summary = document.createElement('div');
    summary.className = 'query-summary';
    const list = document.createElement('div');
    list.className = 'filter-lines';
    const run = () => {
      list.replaceChildren();
      summary.textContent = '';
      if (input.value === '') return;
      try {
        const { total, lines } = filterLines(filterSource.getText(), input.value, MAX_QUERY_RESULTS);
        const count = t(total === 1 ? '{0} line' : '{0} lines', total);
        summary.textContent = lines.length < total ? t('{0} (showing {1})', count, lines.length) : count;
        for (const { line, text } of lines) {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = 'filter-line';
          const number = document.createElement('span');
          number.className = 'filter-line__number';
          number.textContent = String(line);
          row.append(number, text.slice(0, MAX_FILTER_LINE));
          row.addEventListener('click', () => filterSource.onPick(line));
          list.appendChild(row);
        }
      } catch (err) {
        summary.textContent = t('Error: {0}', err.message);
      }
    };
    input.addEventListener('input', debounce(run, 150));
    panel.append(input, summary, list);
    filterInput = { run };
  }

  /**
   * What differs between two `.env` files, by variable.
   * @param {ReturnType<typeof import('../tools/envTools.js').compareEnv>} rows
   * @param {{ hidden: boolean, other: string }} options `hidden` leaves the values out;
   *   `other` is the name of the compared document
   */
  function renderEnvDiff(rows, { hidden, other }) {
    const panel = panels.diff;
    panel.replaceChildren();
    if (rows.length === 0) {
      panel.textContent = t('Same variables and values.');
      return;
    }
    const titles = { added: t('Missing here, set in {0}', other), removed: t('Not in {0}', other), changed: t('Different value') };
    for (const [kind, title] of Object.entries(titles)) {
      const group = rows.filter((row) => row.kind === kind);
      if (group.length === 0) continue;
      const heading = document.createElement('div');
      heading.className = 'text-diff__summary';
      heading.textContent = `${title} (${group.length})`;
      const list = document.createElement('div');
      list.className = 'diff-list';
      for (const row of group) {
        const entry = document.createElement('div');
        entry.className = `diff-entry diff-entry--${kind === 'changed' ? 'modified' : kind}`;
        const name = document.createElement('span');
        name.className = 'diff-entry__path';
        name.textContent = row.key;
        entry.appendChild(name);
        if (!hidden) {
          const values = document.createElement('span');
          values.textContent = kind === 'changed' ? `${row.left} → ${row.right}` : (row.left ?? row.right);
          entry.appendChild(values);
        }
        list.appendChild(entry);
      }
      panel.append(heading, list);
    }
  }

  function renderDiff(leftText, rightText) {
    const panel = panels.diff;
    panel.innerHTML = '';
    try {
      const left = parseJson(leftText || 'null');
      const right = parseJson(rightText || 'null');
      const delta = diffJson(left, right);
      const changes = describeDiff(delta);
      if (changes.length === 0) {
        panel.textContent = t('No differences.');
        return;
      }
      const list = document.createElement('div');
      list.className = 'diff-list';
      for (const change of changes.slice(0, MAX_DIFF_ROWS)) {
        const entry = document.createElement('div');
        const entryKind =
          change.kind === 'modified' ? 'modified' :
          change.kind === 'added' ? 'added' :
          change.kind === 'moved' ? 'moved' :
          'removed';
        entry.className = `diff-entry diff-entry--${entryKind}`;
        const pathEl = document.createElement('span');
        pathEl.className = 'diff-entry__path';
        pathEl.textContent = change.path;
        const bodyEl = document.createElement('span');
        if (change.kind === 'added') {
          bodyEl.textContent = `+ ${stringifyJson(change.newValue)}`;
        } else if (change.kind === 'removed') {
          bodyEl.textContent = `- ${stringifyJson(change.oldValue)}`;
        } else if (change.kind === 'moved') {
          bodyEl.textContent = t('moved to index {0}', change.toIndex);
        } else {
          bodyEl.textContent = `${stringifyJson(change.oldValue)} → ${stringifyJson(change.newValue)}`;
        }
        entry.appendChild(pathEl);
        entry.appendChild(bodyEl);
        list.appendChild(entry);
      }
      panel.appendChild(list);
      if (changes.length > MAX_DIFF_ROWS) panel.appendChild(el('p', undefined, t('{0} more not shown.', changes.length - MAX_DIFF_ROWS)));
    } catch (err) {
      panel.textContent = t('Cannot compute diff: {0}', err.message);
    }
  }

  /**
   * Line diff of two texts (Markdown compare), as unified hunks.
   * @param {string} leftText
   * @param {string} rightText
   */
  /** Nothing to compare with: say how instead of keeping the last diff. */
  function clearTextDiff() {
    panels.diff.textContent = t('Nothing to compare yet. Click Diff in the bar above and pick the other document.');
  }

  function renderTextDiff(leftText, rightText) {
    const panel = panels.diff;
    panel.innerHTML = '';
    const { hunks, added, removed } = unifiedDiff(leftText, rightText);
    if (hunks.length === 0) {
      panel.textContent = t('No differences.');
      return;
    }
    const summary = document.createElement('div');
    summary.className = 'text-diff__summary';
    summary.textContent = t('+{0} −{1} lines', added, removed);
    panel.appendChild(summary);
    const pre = document.createElement('pre');
    pre.className = 'text-diff';
    for (const hunk of hunks) {
      const header = document.createElement('div');
      header.className = 'text-diff__hunk';
      header.textContent = hunkHeader(hunk);
      pre.appendChild(header);
      for (const line of hunk.lines) {
        const row = document.createElement('div');
        row.className = `text-diff__line text-diff__line--${line.type === '+' ? 'added' : line.type === '-' ? 'removed' : 'same'}`;
        row.textContent = `${line.type} ${line.text}`;
        pre.appendChild(row);
      }
    }
    panel.appendChild(pre);
  }

  /**
   * The headings of a Markdown document; picking one moves the editor there.
   * @param {{ level: number, text: string, line: number }[]} headings
   * @param {(line: number, index: number) => void} onPick
   */
  function renderOutline(headings, onPick, emptyText = t('No headings yet. Lines starting with # show up here.')) {
    const panel = panels.outline;
    if (!panel) return;
    panel.innerHTML = '';
    if (headings.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'outline__empty';
      empty.textContent = emptyText;
      panel.appendChild(empty);
      return;
    }
    const list = document.createElement('ul');
    list.className = 'outline';
    for (const heading of headings) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `outline__item outline__item--h${heading.level}`;
      button.style.setProperty('--outline-level', String(heading.level - 1));
      button.textContent = heading.text;
      button.title = t('Line {0}', heading.line);
      button.addEventListener('click', () => onPick(heading.line, headings.indexOf(heading)));
      item.appendChild(button);
      list.appendChild(item);
    }
    panel.appendChild(list);
  }

  return { renderTree, renderStats, renderQuery, renderConvert, renderDiff, renderTextDiff, renderEnvDiff, clearTextDiff, renderOutline, renderFilter, setKind, showTab, resetResults, setSecretsHidden };
}
