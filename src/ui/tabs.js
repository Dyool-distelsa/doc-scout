import { t } from '../i18n.js';
import { kindForFile, kindFromName } from './docKind.js';

/**
 * Open documents (editor tabs). Pure: every function returns a new state and
 * touches no DOM, so it is unit tested in node.
 *
 * A tab is either a file (`path` set) or an Untitled document (`path` null)
 * whose text lives in a recoverable draft until it is saved somewhere. Its
 * title is taken from the text (see draftTitle.js), or is its `number`.
 *
 * @typedef {{
 *   id: string,
 *   path: string|null,
 *   title: string,
 *   number?: number,
 *   dirty: boolean,
 *   fromVault: boolean,
 *   vaultName?: string,
 *   kind: import('./docKind.js').DocKind,
 * }} Tab
 * @typedef {{ tabs: Tab[], activeId: string|null }} TabsState
 */

/** @type {TabsState} */
export const INITIAL_TABS = { tabs: [], activeId: null };

/**
 * A draft-safe id (`[a-z0-9-]`) that sorts by creation time, so restored
 * drafts come back in the order they were made.
 * @param {number} [now]
 * @param {() => number} [random]
 * @returns {string}
 */
export function newTabId(now = Date.now(), random = Math.random) {
  const time = now.toString(36).padStart(10, '0');
  const suffix = Math.floor(random() * 36 ** 6)
    .toString(36)
    .padStart(6, '0');
  return `${time}-${suffix}`;
}

/** Last segment of a Windows or POSIX path. */
export function baseName(path) {
  return String(path).split(/[\\/]/).pop() || String(path);
}

/** Paths compare without regard to separator style or (Windows) case. */
export function samePath(a, b) {
  return comparable(a) === comparable(b);
}

const comparable = (path) => String(path).replace(/\\/g, '/').toLowerCase();

/** Whether `path` is `parent` or something inside that folder. */
export function isWithin(path, parent) {
  return samePath(path, parent) || comparable(path).startsWith(`${comparable(parent)}/`);
}

/** Lowest number not taken by another Untitled tab. */
export function nextUntitledNumber(tabs) {
  const used = new Set(tabs.filter((t) => t.path === null).map((t) => t.number));
  let n = 1;
  while (used.has(n)) n += 1;
  return n;
}

/** Name of an Untitled tab: `name` when its text gives one. */
export function untitledTitle(number, name = null) {
  return name ?? t('Untitled {0}', number);
}

/** @returns {Tab|null} */
export function activeTab(state) {
  return state.tabs.find((t) => t.id === state.activeId) ?? null;
}

/** @returns {Tab|null} */
export function findTab(state, id) {
  return state.tabs.find((t) => t.id === id) ?? null;
}

/** @returns {Tab|null} */
export function findTabByPath(state, path) {
  return state.tabs.find((t) => t.path !== null && samePath(t.path, path)) ?? null;
}

/**
 * Add an Untitled tab after the active one (or last, with `atEnd`) and make
 * it active unless `activate` is false.
 * @param {TabsState} state
 * @param {string} id
 * @param {{ dirty?: boolean, activate?: boolean, atEnd?: boolean,
 *   kind?: import('./docKind.js').DocKind, name?: string|null }} [options] `name` as in `untitledTitle`
 */
export function addUntitled(state, id, { dirty = false, activate = true, atEnd = false, kind = 'json', name } = {}) {
  const number = nextUntitledNumber(state.tabs);
  const tab = { id, path: null, number, title: untitledTitle(number, name), dirty, fromVault: false, kind };
  return insert(state, tab, activate, atEnd);
}

/**
 * Add a tab for a file, or just activate the one already showing it.
 * @param {TabsState} state
 * @param {string} id used only when a new tab is needed
 * @param {string} path
 * @param {{ fromVault?: boolean, vaultName?: string, contents?: string }} [options]
 *   `contents` tells the kind of a file whose extension does not
 * @returns {{ state: TabsState, tab: Tab, existed: boolean }}
 */
export function openFileTab(state, id, path, { fromVault = false, vaultName, disk, contents = '' } = {}) {
  const existing = findTabByPath(state, path);
  if (existing) {
    return { state: { ...state, activeId: existing.id }, tab: existing, existed: true };
  }
  const tab = { id, path, title: baseName(path), dirty: false, fromVault, kind: kindForFile(path, contents),
    ...(disk ? { disk } : {}),
    ...(fromVault && vaultName ? { vaultName } : {}),
  };
  return { state: insert(state, tab, true), tab, existed: false };
}

function insert(state, tab, activate, atEnd = false) {
  const index = atEnd ? -1 : state.tabs.findIndex((t) => t.id === state.activeId);
  const tabs = [...state.tabs];
  tabs.splice(index === -1 ? tabs.length : index + 1, 0, tab);
  return { tabs, activeId: activate || state.activeId === null ? tab.id : state.activeId };
}

/** Move an existing tab before another one, or to the end with null. */
export function reorderTab(state, id, beforeId = null) {
  const tab = findTab(state, id);
  if (!tab || id === beforeId || (beforeId !== null && !findTab(state, beforeId))) return state;
  const tabs = state.tabs.filter(t => t.id !== id);
  const index = beforeId === null ? tabs.length : tabs.findIndex(t => t.id === beforeId);
  tabs.splice(index, 0, tab);
  return { ...state, tabs };
}

export function activate(state, id) {
  return findTab(state, id) ? { ...state, activeId: id } : state;
}

/**
 * Remove a tab. Closing the active tab activates its right neighbour, or the
 * left one when it was last.
 */
export function closeTab(state, id) {
  const index = state.tabs.findIndex((t) => t.id === id);
  if (index === -1) return state;
  const tabs = state.tabs.filter((t) => t.id !== id);
  if (state.activeId !== id) return { tabs, activeId: state.activeId };
  const next = tabs[index] ?? tabs[index - 1] ?? null;
  return { tabs, activeId: next ? next.id : null };
}

/**
 * Ids a tab-header "close" command applies to, in strip order.
 * @param {TabsState} state
 * @param {string} id the right-clicked tab
 * @param {'this'|'all'|'right'|'left'} which
 * @returns {string[]}
 */
export function tabsToClose(state, id, which) {
  const index = state.tabs.findIndex((t) => t.id === id);
  if (index === -1) return [];
  const all = state.tabs.map((t) => t.id);
  if (which === 'all') return all;
  if (which === 'right') return all.slice(index + 1);
  if (which === 'left') return all.slice(0, index);
  return [id];
}

/** @param {Partial<Tab>} patch */
export function updateTab(state, id, patch) {
  return {
    ...state,
    tabs: state.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  };
}

/**
 * The tab now lives at `path`: it is a clean file tab from here on. Its
 * name decides its kind when it can; otherwise it keeps the one it had. A
 * pulled secret saved elsewhere is an ordinary file, not part of the vault.
 */
export function markSaved(state, id, path) {
  const tab = findTab(state, id);
  const kind = kindFromName(path) ?? tab?.kind ?? 'json';
  const moved = tab?.fromVault && !samePath(tab.path, path);
  return updateTab(state, id, {
    path, title: baseName(path), dirty: false, kind,
    ...(moved ? { fromVault: false, vaultName: undefined } : {}),
  });
}

/** Tab after (`step` 1) or before (`step` -1) the active one, wrapping. */
export function cycle(state, step) {
  if (state.tabs.length === 0) return state;
  const index = state.tabs.findIndex((t) => t.id === state.activeId);
  const next = (index + step + state.tabs.length) % state.tabs.length;
  return { ...state, activeId: state.tabs[next].id };
}
