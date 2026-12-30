import { t } from '../i18n.js';
import {
  INITIAL_TABS,
  newTabId,
  activeTab,
  findTab,
  addUntitled,
  untitledTitle,
  openFileTab,
  activate,
  closeTab,
  updateTab,
  baseName,
  markSaved,
  cycle,
  reorderTab,
  findTabByPath,
  isWithin,
} from './tabs.js';
import { guessKind, kindFromName } from './docKind.js';
import { draftTitle } from './draftTitle.js';

/** Quiet time after the last keystroke before an Untitled draft is written. */
export const DRAFT_DELAY_MS = 500;

/**
 * The open documents: one editor view, one document state per tab (each keeps
 * its own undo history and selection), and Untitled text mirrored to the draft
 * store so it survives closing the app. In Diff mode a second tab is shown in
 * the compare editor, beside the active one.
 *
 * @param {{
 *   editor: { createState: (text: string, kind?: string) => any, getState: () => any,
 *     setState: (state: any) => void, getContent: () => string, setKind: (kind: string) => void },
 *   strip: { render: (state: import('./tabs.js').TabsState) => void },
 *   drafts: import('./drafts.js').DraftStore,
 *   askSave: (tab: import('./tabs.js').Tab) => Promise<'save'|'discard'|'cancel'>,
 *   saveActive: () => Promise<boolean>,
 *   onActiveChange: (tab: import('./tabs.js').Tab) => void,
 *   compareEditor?: { getState: () => any, setState: (state: any) => void, getContent: () => string },
 *   onCompareChange?: (tab: import('./tabs.js').Tab|null) => void,
 *   onTitleChange?: (tab: import('./tabs.js').Tab) => void,
 *   onError?: (message: string) => void,
 *   newId?: () => string,
 *   draftDelayMs?: number,
 * }} deps
 *   `saveActive` saves the active tab (asking for a path when it has none)
 *   and resolves whether it was saved.
 */
export function createDocuments({
  editor,
  strip,
  drafts,
  askSave,
  saveActive,
  onActiveChange,
  compareEditor,
  onCompareChange = () => {},
  onTitleChange = () => {},
  onError,
  newId = () => newTabId(),
  draftDelayMs = DRAFT_DELAY_MS,
  keepEmpty = false,
}) {
  let state = INITIAL_TABS;
  /** Document states of the tabs that are not shown. */
  const stashed = new Map();
  const pendingDrafts = new Set();
  /** Drafts whose last write failed: their text is only in the editor. */
  const failedDrafts = new Set();
  let draftTimer = null;
  let draftErrorShown = false;
  /** Tab shown in the compare editor (Diff mode), or null. */
  let compareId = null;

  function render() {
    strip.render(state, compareId);
  }

  function textOf(id) {
    if (id === state.activeId) return editor.getContent();
    if (id === compareId) return compareEditor.getContent();
    return stashed.get(id)?.doc.toString() ?? '';
  }

  /** Characters in a tab, without building its text. */
  function lengthOf(id) {
    if (id === state.activeId) return editor.getState().doc.length;
    if (id === compareId) return compareEditor.getState().doc.length;
    return stashed.get(id)?.doc.length ?? 0;
  }

  /**
   * Show `id` in the compare editor (null leaves Diff mode). The tab that was
   * there goes back to the stash; the active tab cannot be compared with itself.
   */
  function setCompare(id) {
    if (id === compareId) return;
    if (compareId !== null && findTab(state, compareId)) {
      stashed.set(compareId, compareEditor.getState());
    }
    compareId = null;
    if (id !== null && id !== state.activeId && stashed.has(id)) {
      compareEditor.setState(stashed.get(id));
      stashed.delete(id);
      compareId = id;
    }
    render();
    onCompareChange(compareId === null ? null : findTab(state, compareId));
  }

  /** Show `id` in the editor, stashing what was shown unless it is gone. */
  function show(id) {
    const previous = state.activeId;
    const tab = findTab(state, id);
    if (!tab) return;
    const named = kindFromName(tab.path);
    if (previous !== id && named) state = updateTab(state, id, { kind: named });
    if (id === compareId && previous !== null) {
      // The compared tab becomes the active one: the two panes swap.
      const shown = editor.getState();
      editor.setState(compareEditor.getState());
      compareEditor.setState(shown);
      compareId = previous;
      state = activate(state, id);
      render();
      onActiveChange(activeTab(state));
      onCompareChange(findTab(state, compareId));
      return;
    }
    if (previous === id && !stashed.has(id)) {
      render();
      return;
    }
    if (previous !== null && previous !== id && findTab(state, previous)) {
      stashed.set(previous, editor.getState());
    }
    state = activate(state, id);
    const next = stashed.get(id);
    if (next) {
      stashed.delete(id);
      editor.setState(next);
    }
    render();
    onActiveChange(activeTab(state));
  }

  function isPristineUntitled(tab) {
    return tab && tab.path === null && !tab.dirty && textOf(tab.id) === '';
  }

  /** Remove a tab without asking. Keeps at least one tab open. */
  function drop(id, { forget = true } = {}) {
    const tab = findTab(state, id);
    if (!tab) return;
    if (tab.path === null && forget) forgetDraft(id);
    const wasActive = state.activeId === id;
    if (id === compareId) {
      compareId = null;
      onCompareChange(null);
    }
    state = closeTab(state, id);
    stashed.delete(id);
    if (state.tabs.length === 0) {
      if (keepEmpty) {
        render();
        onActiveChange(null);
      } else newUntitled();
      return;
    }
    if (wasActive && state.activeId === compareId) {
      // The next tab is the compared one: it moves to the main editor.
      editor.setState(compareEditor.getState());
      compareId = null;
      render();
      onActiveChange(activeTab(state));
      onCompareChange(null);
      return;
    }
    if (wasActive) show(state.activeId);
    else render();
  }

  /** Name an Untitled tab after its text. */
  function retitle(id, text = textOf(id)) {
    const tab = findTab(state, id);
    if (!tab || tab.path !== null) return;
    const title = untitledTitle(tab.number, draftTitle(text, tab.kind));
    if (title === tab.title) return;
    state = updateTab(state, id, { title });
    render();
    onTitleChange(findTab(state, id));
  }

  function forgetDraft(id) {
    pendingDrafts.delete(id);
    failedDrafts.delete(id);
    drafts.remove(id).catch(() => {});
  }

  function scheduleDraft(id) {
    pendingDrafts.add(id);
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      flushDrafts();
    }, draftDelayMs);
  }

  /** Write every pending Untitled draft now. An empty one is deleted instead. */
  async function flushDrafts() {
    clearTimeout(draftTimer);
    draftTimer = null;
    const ids = [...pendingDrafts];
    pendingDrafts.clear();
    await Promise.all(
      ids.map(async (id) => {
        const tab = findTab(state, id);
        if (!tab || tab.path !== null) return;
        const text = textOf(id);
        retitle(id, text);
        try {
          if (text === '') await drafts.remove(id);
          else await drafts.save(id, text);
          failedDrafts.delete(id);
          draftErrorShown = false;
        } catch (err) {
          // Tried again with the next edit, and when the app closes.
          pendingDrafts.add(id);
          failedDrafts.add(id);
          if (!draftErrorShown) {
            draftErrorShown = true;
            onError?.(t('Could not keep a recoverable copy of {0}: {1}', tab.title, err));
          }
        }
      })
    );
  }

  /**
   * Open a new Untitled tab, or with `compare` show it in the compare editor
   * and keep the active tab. Empty tabs inherit the active kind; nonempty
   * text is detected unless a kind is given.
   * @param {string} [text]
   * @param {{ compare?: boolean, kind?: import('./docKind.js').DocKind }} [options]
   */
  function newUntitled(text = '', { compare = false, kind = text === '' ? activeTab(state)?.kind ?? 'json' : guessKind(text) } = {}) {
    const id = newId();
    const name = draftTitle(text, kind);
    if (compare) {
      state = addUntitled(state, id, { dirty: text !== '', activate: false, kind, name });
      stashed.set(id, editor.createState(text, kind));
      setCompare(id);
      if (text !== '') scheduleDraft(id);
      return id;
    }
    const current = state.activeId;
    if (current !== null) stashed.set(current, editor.getState());
    state = addUntitled(state, id, { dirty: text !== '', kind, name });
    editor.setState(editor.createState(text, kind));
    render();
    onActiveChange(activeTab(state));
    if (text !== '') scheduleDraft(id);
    return id;
  }

  /**
   * Show a file's contents in its own tab (reusing the tab already showing that
   * path). A reused tab gets the new contents unless it has unsaved edits;
   * `replace` forces it (a vault pull the user already confirmed). A pristine
   * empty Untitled tab that was active is closed, as Notepad does.
   * @param {string} path
   * @param {string} contents
   * With `compare` the file is shown in the compare editor instead, beside the
   * active tab; it resolves false when that file is the active tab itself.
   * @param {{ fromVault?: boolean, vaultName?: string, replace?: boolean, compare?: boolean,
   *   disk?: import('./saveDocument.js').Disk }} [options] `disk` describes the file `contents` came from
   * @returns {boolean}
   */
  function openFile(path, contents, { fromVault = false, vaultName, replace = false, compare = false, disk } = {}) {
    const before = activeTab(state);
    const opened = openFileTab(state, newId(), path, { fromVault, vaultName, disk, contents });
    const { tab, existed } = opened;
    const { kind } = tab;
    if (compare) {
      if (tab.id === state.activeId) return false;
      if (!existed) {
        state = { ...opened.state, activeId: state.activeId };
        stashed.set(tab.id, editor.createState(contents, kind));
      } else if (!tab.dirty || replace) {
        if (tab.id === compareId) compareEditor.setState(editor.createState(contents, kind));
        else stashed.set(tab.id, editor.createState(contents, kind));
        state = updateTab(state, tab.id, { dirty: false, disk, fromVault: tab.fromVault || fromVault,
          ...(fromVault && vaultName ? { vaultName } : {}),
        });
      }
      if (tab.id === compareId) {
        render();
        onCompareChange(findTab(state, compareId));
      } else {
        setCompare(tab.id);
      }
      return true;
    }
    if (existed) {
      if (!tab.dirty || replace) {
        if (state.activeId === tab.id) {
          editor.setState(editor.createState(contents, kind));
        } else if (tab.id === compareId) {
          compareEditor.setState(editor.createState(contents, kind));
        } else {
          stashed.set(tab.id, editor.createState(contents, kind));
        }
        state = updateTab(state, tab.id, { dirty: false, disk, fromVault: tab.fromVault || fromVault,
          ...(fromVault && vaultName ? { vaultName } : {}),
        });
      }
      if (state.activeId === tab.id) {
        render();
        onActiveChange(activeTab(state));
      } else {
        show(tab.id);
      }
      return true;
    }
    if (before) stashed.set(before.id, editor.getState());
    state = opened.state;
    editor.setState(editor.createState(contents, kind));
    if (isPristineUntitled(before)) {
      // Its state is the empty doc just stashed; no draft exists for it.
      state = closeTab(state, before.id);
      state = activate(state, tab.id);
      stashed.delete(before.id);
    }
    render();
    onActiveChange(activeTab(state));
    return true;
  }

  /** The active document (or, with `compare`, the compared one) was edited. */
  function markEdited({ compare = false } = {}) {
    const tab = compare ? findTab(state, compareId) : activeTab(state);
    if (!tab) return;
    if (!tab.dirty) {
      state = updateTab(state, tab.id, { dirty: true });
      render();
    }
    if (tab.path === null) scheduleDraft(tab.id);
  }

  /**
   * Close a tab, asking first when unsaved work would be lost.
   * @returns {Promise<boolean>} whether it was closed
   */
  async function requestClose(id = state.activeId) {
    const tab = findTab(state, id);
    if (!tab) return false;
    retitle(id);
    const loses = tab.dirty && (tab.path !== null || textOf(id) !== '');
    if (loses) {
      const choice = await askSave(findTab(state, id));
      if (!findTab(state, id)) return false;
      if (choice === 'cancel') return false;
      if (choice === 'save') {
        show(id);
        if (!(await saveActive())) return false;
        // Edited again while it was being saved: those edits are not on disk.
        if (findTab(state, id)?.dirty) return false;
      }
    }
    drop(id);
    return true;
  }

  /**
   * Close several tabs one by one, asking about each with unsaved work.
   * Cancelling one stops there and keeps it and the rest open.
   * @param {string[]} ids
   * @returns {Promise<boolean>} whether every tab was closed
   */
  async function closeMany(ids) {
    for (const id of ids) {
      if (!(await requestClose(id))) return false;
    }
    return true;
  }

  /**
   * Restore the drafts of the last run as Untitled tabs. A pristine empty tab
   * opened meanwhile gives way to them.
   */
  async function restore() {
    let saved = [];
    try {
      saved = await drafts.list();
    } catch (err) {
      onError?.(t('Could not restore unsaved documents: {0}', err));
      return;
    }
    const usable = saved.filter((d) => typeof d?.id === 'string' && typeof d.contents === 'string');
    if (usable.length === 0) return;
    const placeholder = activeTab(state);
    const replacePlaceholder = state.tabs.length === 1 && isPristineUntitled(placeholder);
    if (state.activeId !== null) stashed.set(state.activeId, editor.getState());
    for (const draft of usable) {
      if (findTab(state, draft.id)) continue;
      const kind = guessKind(draft.contents);
      state = addUntitled(state, draft.id, { dirty: true, activate: false, atEnd: true, kind,
        name: draftTitle(draft.contents, kind) });
      stashed.set(draft.id, editor.createState(draft.contents, kind));
    }
    if (replacePlaceholder) {
      state = closeTab(state, placeholder.id);
      stashed.delete(placeholder.id);
      // Re-number from 1 now that the placeholder is gone.
      const restored = state.tabs.map((tab, i) => ({ ...tab, number: i + 1,
        title: tab.title === untitledTitle(tab.number) ? untitledTitle(i + 1) : tab.title }));
      state = { tabs: restored, activeId: null };
      show(restored[0].id);
      return;
    }
    // Keep showing what was shown.
    const current = state.activeId;
    stashed.delete(current);
    render();
  }

  /** Replace the contents of a tab with those of its file on disk. */
  function reload(id, contents, disk) {
    const tab = findTab(state, id);
    if (!tab) return;
    const next = editor.createState(contents, tab.kind);
    if (id === state.activeId) editor.setState(next);
    else if (id === compareId) compareEditor.setState(next);
    else stashed.set(id, next);
    state = updateTab(state, id, { dirty: false, disk });
    render();
    if (id === state.activeId) onActiveChange(activeTab(state));
    else if (id === compareId) onCompareChange(findTab(state, id));
  }

  return {
    newUntitled,
    textOf,
    reload,
    openFile,
    reorder(id, beforeId = null) {
      state = reorderTab(state, id, beforeId);
      render();
    },
    /** Transfer a whole document state, without deleting its recoverable draft. */
    take(id) {
      const tab = findTab(state, id);
      if (!tab) return null;
      const documentState = id === state.activeId ? editor.getState()
        : id === compareId ? compareEditor.getState() : stashed.get(id);
      pendingDrafts.delete(id);
      failedDrafts.delete(id);
      drop(id, { forget: false });
      return { tab, documentState };
    },
    /** Adopt a transferred document, preserving selection, history and metadata. */
    adopt({ tab, documentState }, beforeId = null) {
      if (findTab(state, tab.id)) return;
      state = { ...state, tabs: [...state.tabs, tab] };
      state = reorderTab(state, tab.id, beforeId);
      stashed.set(tab.id, documentState);
      show(tab.id);
      if (tab.path === null && tab.dirty) scheduleDraft(tab.id);
    },
    markEdited,
    lengthOf,
    requestClose,
    closeMany,
    restore,
    flushDrafts,
    /** Close without asking (the file is gone). */
    forceClose: drop,
    setCompare,
    /** The tab shown in the compare editor, or null outside Diff mode. */
    compared: () => (compareId === null ? null : findTab(state, compareId)),
    activate: (id) => {
      if (findTab(state, id)) show(id);
    },
    cycle: (step) => {
      const next = cycle(state, step);
      if (next.activeId !== state.activeId) show(next.activeId);
    },
    /**
     * A tab (the active one unless `id` names another) was saved to `path`.
     * `text` is what was written: the tab stays unsaved if it was edited since.
     * @param {string} path
     * @param {{ id?: string, text?: string, disk?: import('./saveDocument.js').Disk }} [saved]
     */
    markSaved(path, { id = state.activeId, text, disk } = {}) {
      const tab = findTab(state, id);
      if (!tab) return;
      if (tab.path === null) forgetDraft(id);
      state = markSaved(state, id, path);
      state = updateTab(state, id, { disk, dirty: text !== undefined && textOf(id) !== text });
      render();
      if (id === state.activeId) onActiveChange(activeTab(state));
      else if (id === compareId) onCompareChange(findTab(state, id));
    },
    /**
     * A file or folder was renamed on disk: tabs of `from` (or of files
     * inside it) follow it to `to`.
     */
    retarget(from, to) {
      const moved = (path) => path !== null && isWithin(path, from);
      if (!state.tabs.some((t) => moved(t.path))) return;
      for (const tab of state.tabs.filter((t) => moved(t.path))) {
        const path = to + tab.path.slice(from.length);
        state = updateTab(state, tab.id, { path, title: baseName(path),
          kind: kindFromName(path) ?? tab.kind });
      }
      render();
      onActiveChange(activeTab(state));
    },
    /** `path` changed on disk: a clean tab of it shows `contents`, without being activated. */
    reloadClean(path, contents, disk) {
      const tab = findTabByPath(state, path);
      if (tab && !tab.dirty) reload(tab.id, contents, disk);
    },
    /**
     * Show the active document as another kind. Its text,
     * undo history and selection stay as they are. With `compare`, the
     * compared document instead.
     * @param {import('./docKind.js').DocKind} kind
     */
    setActiveKind(kind, { compare = false } = {}) {
      const tab = compare ? findTab(state, compareId) : activeTab(state);
      if (!tab || tab.kind === kind) return;
      state = updateTab(state, tab.id, { kind });
      (compare ? compareEditor : editor).setKind(kind);
      retitle(tab.id);
      render();
      if (compare) onCompareChange(findTab(state, compareId));
      else onActiveChange(activeTab(state));
    },
    active: () => activeTab(state),
    tabs: () => state.tabs,
    /** Documents whose edits would be lost: files, and drafts that could not be kept. */
    unsavedFiles: () =>
      state.tabs
        .filter((t) => (t.path === null ? failedDrafts.has(t.id) : t.dirty))
        .map((t) => t.path ?? t.title),
  };
}
