import { language, resolveLanguage, t, translate, translatePage } from './i18n.js';
import { editorMode, initTheme, onThemeChange, toggleTheme } from './ui/theme.js';
import { initMotion } from './ui/motion.js';
import { createEditor } from './ui/editor.js';
import { createToolbar } from './ui/toolbar.js';
import { createToolStrip } from './ui/toolStrip.js';
import { createStatusBar } from './ui/statusbar.js';
import { createSidebar } from './ui/sidebar.js';
import { createRecentFiles } from './ui/recentFiles.js';
import {
  bulkSummary,
  bulkTitle,
  duplicateName,
  entryName,
  filesUnder,
  findDir,
  folderChoices,
  joinPath,
  nameProblem,
  namesIn,
  parentDir,
  withKeptExtension,
} from './ui/fileActions.js';
import { promptName, confirmAction, askFileChanged } from './ui/fileDialogs.js';
import { createSaver } from './ui/saveDocument.js';
import { createBrandMark } from './ui/brandMark.js';
import { createLoadingOverlay } from './ui/loadingOverlay.js';
import { createBusyWork } from './ui/busyWork.js';
import { createErrorLog, isUnexpected } from './ui/errorLog.js';
import { readBuildInfo } from './ui/buildTag.js';
import { createChangesPanel } from './ui/changesPanel.js';
import { openChangeDiffDialog } from './ui/changeDiffDialog.js';
import { initRightPanel } from './ui/rightPanel.js';
import { initDragAndDrop } from './ui/dragdrop.js';
import { openSettingsDialog, openHelpDialog } from './ui/appDialogs.js';
import { createVaultPanel } from './ui/vaultPanel.js';
import { createEnvironmentIndicator } from './ui/environmentIndicator.js';
import { askBeforeLeaving, installCloseGuard } from './ui/closeGuard.js';
import { createTabStrip, askSaveChanges } from './ui/tabStrip.js';
import { createEditorGroups } from './ui/editorGroups.js';
import { compareMarks } from './ui/compareMarks.js';
import { compareChoices, fileChoices, tabChoices, openComparePicker } from './ui/comparePicker.js';
import { findTab, findTabByPath, isWithin, tabsToClose } from './ui/tabs.js';
import { createTauriDraftStore, createLocalDraftStore } from './ui/drafts.js';
import { collapseToggleState, shouldToggleOnHeaderClick } from './ui/collapsible.js';
import { isModalOpen } from './ui/modal.js';
import { matchShortcut, shouldFireShortcut } from './ui/shortcuts.js';
import { flashEditor } from './ui/feedback.js';
import {
  PLUGINS,
  loadPluginState,
  savePluginState,
  setPluginEnabled,
  isPluginEnabled,
  isPluginAvailable,
  isPluginActive,
} from './ui/plugins.js';
import {
  visibleSidebarTabs,
  resolveSidebarTab,
  sidebarTabLabel,
  moveSidebarTab,
} from './ui/sidebarTabs.js';

import { formatJson } from './tools/format.js';
import { minifyJson } from './tools/minify.js';
import { parseEnv } from './tools/env.js';
import { compareEnv, sortEnv } from './tools/envTools.js';
import { parseJson } from './tools/exactJson.js';
import { formatTables, headingAnchors, taskBoxes, updateContents } from './tools/markdownEdit.js';
import { removeBlankLines, sortLines, trimLineEnds, uniqueLines } from './tools/textLines.js';
import { formatYaml, inspectYaml, yamlValue } from './tools/yamlDocument.js';
import { validateJson } from './tools/validate.js';
import { parseDocument } from './tools/parseDocument.js';
import { repairJson } from './tools/repair.js';
import { sortKeysJson } from './tools/sortKeys.js';
import { processPastedJson } from './tools/pastePipeline.js';
import { escapeString, unescapeString } from './tools/escape.js';
import { utf8ByteLength, formatBytes, computeMinifySaving, computeFormatGrowth } from './tools/jsonUtils.js';
import { mountToastContainer } from './ui/toast.js';
import { mountSplitters } from './ui/splitters.js';
import { isTauriRuntime, deriveDisplayFileName } from './ui/runtime.js';
import { debounce } from './ui/debounce.js';
import { isCopyable, copyText } from './ui/clipboard.js';
import { describePasteSuccess, PASTE_FAILURE_MESSAGE } from './ui/pasteRules.js';
import {
  defaultFileName,
  dialogFilters,
  guessKind,
  ACCEPTED_FILES,
  kindForFile,
  kindFromName,
  saveFilters,
  withKindExtension,
  kindLabel,
  resolveMarkdownView,
} from './ui/docKind.js';
import { renderMarkdown, markdownOutline, markdownStats } from './tools/markdown.js';

const DERIVED_REFRESH_DEBOUNCE_MS = 250;
/** Above this many characters an edit waits longer before re-parsing. */
const LARGE_DOCUMENT_CHARS = 5_000_000;
const LARGE_DOCUMENT_DEBOUNCE_MS = 1000;

/** A pause long enough to re-parse the active document without stalling typing. */
function derivedRefreshDelay() {
  return editor.getState().doc.length > LARGE_DOCUMENT_CHARS ? LARGE_DOCUMENT_DEBOUNCE_MS : DERIVED_REFRESH_DEBOUNCE_MS;
}

initTheme();
initMotion();
translatePage();

const MARKDOWN_VIEW_KEY = 'json-scout.markdownView';
const HIDE_SECRETS_KEY = 'json-scout.hideSecrets';

const state = {
  currentPath: null,
  currentDir: null,
  indent: 2,
  diffMode: false,
  /** Kind of the active document: decides tools, panels and the preview. */
  kind: 'json',
  /** How Markdown documents are shown: source, preview, or both. */
  markdownView: resolveMarkdownView(readSetting(MARKDOWN_VIEW_KEY)),
  /** Whether the values of `.env` documents are covered. */
  secretsHidden: readSetting(HIDE_SECRETS_KEY) === 'true',
};

function readSetting(key) {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeSetting(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Site data blocked: the choice lasts until the app closes.
  }
}

const toast = mountToastContainer(document.getElementById('toast-container'));

const environmentIndicator = createEnvironmentIndicator(document.getElementById('environment-indicator'), {
  ...(isTauriRuntime() ? {
    setWindowTitle: async (title) => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().setTitle(title);
    },
    onTitleError: () => toast.showToast(t('Could not update the window title. Check the vault indicator in the header.'), 'error'),
  } : {}),
});

const statusBar = createStatusBar(document.getElementById('statusbar'));
updateFileName(state.currentPath);

const primaryEditor = createEditor(document.getElementById('editor'), {
  doc: '',
  emptyHint: t('Paste or type here, or drop a file. The tools above change with the type of document.'),
  theme: editorMode(),
  onChange: () => onEditorChange(0),
  onPaste: (text) => { docs.focusGroup(0); return handlePaste(text); },
});
const splitEditor = createEditor(document.getElementById('editor-split'), {
  doc: '',
  emptyHint: t('Paste or type here, or drop a file. The tools above change with the type of document.'),
  theme: editorMode(),
  onChange: () => onEditorChange(1),
  onPaste: (text) => { docs.focusGroup(1); return handlePaste(text); },
});
// Toolbar and other global actions follow the group that owns focus.
const editor = new Proxy({}, { get: (_, key) => (docs.activeGroup() === 1 ? splitEditor : primaryEditor)[key] });

// Diff mode: the compare pane shows another open tab beside the active one.
const secondaryEditor = createEditor(document.getElementById('editor-secondary'), {
  doc: '',
  theme: editorMode(),
  onChange: () => {
    docs.markEdited({ compare: true });
    debouncedRefreshSecondaryPanels();
  },
  onPaste: (text) => handlePaste(text, { compare: true }),
});
onThemeChange(() => {
  for (const one of [primaryEditor, splitEditor, secondaryEditor]) one.setTheme(editorMode());
});

// Open documents: one tab per file or Untitled draft. Untitled text is kept
// in a recoverable draft (app data folder) until it is saved somewhere.
function makeStrip(index, element) {
  const focus = () => docs.focusGroup(index);
  element.addEventListener('pointerdown', focus);
  return createTabStrip(element, {
    onActivate: (id) =>
      busyWork.run(
        { length: docs.lengthOf(id), name: findTab({ tabs: docs.tabs() }, id)?.title ?? '', step: t('Opening…') },
        () => docs.activate(id)
      ),
    onClose: (id) => docs.requestClose(id),
    onNew: () => { focus(); docs.newUntitled(); },
    onCopy: () => { focus(); copyDocument(); },
    onMove: (id, beforeId) => {
      if (docs.isSplit()) docs.moveTab(id, index, beforeId);
      else docs.reorder(id, beforeId);
    },
    onSplit: index === 0 ? () => docs.split() : undefined,
    onMoveOther: () => { focus(); if (docs.isSplit()) docs.moveTab(docs.active()?.id, 1 - index); },
    onJoin: () => docs.join(),
    onContextMenu: (id, event) => {
      focus();
      const state = { tabs: docs.groupTabs(index), activeId: docs.active()?.id ?? null };
      openComparePicker(
        event.currentTarget,
        tabChoices(state, id),
        (choice) => docs.closeMany(tabsToClose(state, id, choice.kind)),
        { heading: findTab(state, id)?.title ?? t('Tab'), point: { left: event.clientX, top: event.clientY } }
      );
    },
  });
}
const docs = createEditorGroups({
  editors: [primaryEditor, splitEditor],
  strips: [makeStrip(0, document.getElementById('doc-tabs')), makeStrip(1, document.getElementById('doc-tabs-split'))],
  onLayout: (split) => {
    document.getElementById('split-group').hidden = !split;
    applyMarkdownView();
  },
  drafts: isTauriRuntime() ? createTauriDraftStore(tauriInvoke) : createLocalDraftStore(pluginStorage()),
  askSave: (tab) => askSaveChanges(tab.title),
  saveActive: () => saveActiveDocument(),
  onActiveChange: onActiveDocumentChange,
  compareEditor: secondaryEditor,
  onCompareChange: onCompareDocumentChange,
  onTitleChange: (tab) => {
    if (tab.id === docs.active()?.id) updateFileName(null, tab.title);
    if (tab.id === docs.compared()?.id) document.getElementById('compare-pick-label').textContent = tab.title;
  },
  onError: (message) => toast.showToast(message, 'error'),
});

/**
 * Enter, update or leave Diff mode as the compared tab changes.
 * @param {import('./ui/tabs.js').Tab|null} tab
 */
function onCompareDocumentChange(tab) {
  state.diffMode = tab !== null;
  document.getElementById('diff-secondary-container').hidden = !state.diffMode;
  document.querySelector('.editor-pane').dataset.mode = state.diffMode ? 'diff' : 'single';
  document.getElementById('compare-pick-label').textContent = tab?.title ?? '';
  toolStrip.setDiff(state.diffMode);
  applyMarkdownView();
  // A discrete action, not a keystroke burst: reflect it immediately.
  refreshDerivedPanels();
}

/** Ask what to compare the active tab with, below `anchor`. */
function pickCompare(anchor) {
  const active = docs.active();
  const compared = docs.compared();
  openComparePicker(
    anchor,
    compareChoices(docs.tabs(), active?.id ?? null, compared?.id ?? null),
    (choice) => {
      if (choice.kind === 'tab') docs.setCompare(choice.id);
      else if (choice.kind === 'new') docs.newUntitled('', { compare: true });
      else if (choice.kind === 'open') openCompareFile();
      else if (choice.kind === 'close') docs.setCompare(null);
    }
  );
}

async function openCompareFile() {
  if (!isTauriRuntime()) {
    openFileFallback({ compare: true });
    return;
  }
  try {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const selected = await open({
      multiple: false,
      directory: false,
      filters: dialogFilters(state.kind),
    });
    if (!selected) return;
    await loadFileFromDisk(selected, { compare: true });
  } catch (err) {
    toast.showToast(t('Could not open file: {0}', err), 'error');
  }
}

document
  .getElementById('compare-pick')
  .addEventListener('click', (event) => pickCompare(event.currentTarget));
document.getElementById('compare-close').addEventListener('click', () => docs.setCompare(null));

const rightPanel = initRightPanel({
  tabsEl: document.getElementById('right-panel-tabs'),
  panelsEl: document.getElementById('right-panel-panels'),
  hintEl: document.getElementById('panel-hint'),
  onHelp: () => handlers.toolsHelp(),
  onCopyPath: async (path) => {
    try {
      await navigator.clipboard.writeText(path);
      statusBar.setParseTime(0);
    } catch {
      toast.showToast(t('Could not copy to clipboard.'), 'error');
    }
  },
  onNotify: (msg, kind) => toast.showToast(msg, kind),
  onCopyText: async (text) => {
    if (await copyText(text)) toast.showToast(t('Copied.'), 'success');
    else toast.showToast(t('Could not copy to clipboard.'), 'error');
  },
  onOpenText: (text, kind) =>
    busyWork.run({ length: text.length, name: docs.active()?.title ?? '', step: t('Opening…') }, () => {
      docs.newUntitled(text, { kind });
    }),
  runBusy,
});


const vaultPanel = createVaultPanel(document.getElementById('sidebar-vault'), {
  onVaultChanged: (vault) => environmentIndicator.setVault(vault),
  invoke: tauriInvoke,
  // A pull the user asked for always shows the pulled text, even over edits
  // in an open tab (pulling over local edits is confirmed by the panel).
  openFile: (path, origin) => loadFileFromDisk(path, { fromVault: true, replace: true, ...origin }),
  notify: (msg, kind) => toast.showToast(msg, kind),
  isTauri: isTauriRuntime(),
  getUnsavedSecrets: () =>
    docs
      .tabs()
      .filter((tab) => tab.fromVault && tab.dirty)
      .map(({ vaultName, title, path }) => ({ vault: vaultName, title, path })),
  // The pulled files are gone: close the tabs that showed them.
  onCleared: () => {
    for (const tab of docs.tabs().filter((t) => t.fromVault)) docs.forceClose(tab.id);
  },
});

// Closing discards the pulled workspace, so ask first when a secret has
// unpushed edits. Independent of the Vault plugin switch: the files exist either way.
if (isTauriRuntime()) {
  installCloseGuard({
    ...leaving(),
    getWindow: async () => (await import('@tauri-apps/api/window')).getCurrentWindow(),
    notify: (msg, kind) => toast.showToast(msg, kind),
  });
}

/** What has to be looked at before the window goes away. */
function leaving() {
  return {
    invoke: tauriInvoke,
    // Untitled drafts are kept, not lost; only edited files are asked about.
    getUnsavedFiles: () => docs.unsavedFiles(),
    beforeClose: () => docs.flushDrafts(),
  };
}

/**
 * A new language was picked: offer the restart it needs, in that language.
 * @param {import('./i18n.js').LanguagePreference} preference
 */
async function offerRestart(preference) {
  const next = resolveLanguage(preference);
  if (next === language) return;
  const restart = await confirmAction({
    title: translate(next, 'Restart Doc Scout?'),
    message: translate(next, 'The new language needs a restart. Your unsaved drafts come back; the files you have open are closed.'),
    confirmLabel: translate(next, 'Restart now'),
    cancelLabel: translate(next, 'Later'),
  });
  if (!restart) return;
  if (!isTauriRuntime()) {
    window.location.reload();
    return;
  }
  const answer = await askBeforeLeaving({ ...leaving(), verb: t('Restart'), confirmLabel: t('Discard and restart') });
  if (answer === 'keep') return;
  try {
    await tauriInvoke('restart_app');
  } catch (err) {
    toast.showToast(t('Could not restart: {0}', err), 'error');
  }
}
window.addEventListener('beforeunload', () => {
  docs.flushDrafts();
});

const loadingOverlay = createLoadingOverlay();
const busyWork = createBusyWork(loadingOverlay);

/** Run work on the active document, under the loading animation if it is large. */
function runBusy(step, work) {
  return busyWork.run({ length: editor.getState().doc.length, name: docs.active()?.title ?? '', step }, work);
}

/**
 * Right-click menu of a file or folder in the Files tree (`target` is 'file'
 * or 'dir'), or of an entry in the Changes list (`target` is the change).
 */
function openFileMenu(path, event, target = 'file') {
  const point = { left: event.clientX, top: event.clientY };
  if (target === 'dir') {
    openComparePicker(event.currentTarget, folderChoices(), (choice) => runFolderAction(choice.kind, path), {
      heading: entryName(path),
      point,
    });
    return;
  }
  const change = typeof target === 'object' ? target : null;
  openComparePicker(
    event.currentTarget,
    fileChoices(path, docs.active()?.path ?? null, { changeKind: change?.kind }),
    (choice) => {
      if (choice.kind === 'changes') showChange(change);
      else if (choice.kind === 'open') loadFileFromDisk(path);
      else if (choice.kind === 'compare') loadFileFromDisk(path, { compare: true });
      else if (choice.kind === 'duplicate') duplicateFile(path);
      else if (choice.kind === 'rename') renameEntry(path, 'file');
    },
    { heading: entryName(path), point }
  );
}

/** Names already used next to `path` (in the scanned tree). */
function siblingNames(dir) {
  const node = fileTree && findDir(fileTree.root, dir);
  return node ? namesIn(node) : [];
}

/** Rescan the opened folder after a change on disk. */
async function refreshFolder() {
  if (state.currentDir) await loadDirectory(state.currentDir, { reveal: false });
}

async function duplicateFile(path) {
  const dir = parentDir(path);
  const target = joinPath(dir, duplicateName(entryName(path), siblingNames(dir)));
  try {
    await tauriInvoke('duplicate_file', { from: path, to: target });
    await refreshFolder();
    toast.showToast(t('Created {0}', entryName(target)), 'success');
  } catch (err) {
    toast.showToast(t('Could not duplicate {0}: {1}', entryName(path), err), 'error');
  }
}

async function renameEntry(path, kind) {
  const dir = parentDir(path);
  const current = entryName(path);
  const taken = siblingNames(dir);
  const name = await promptName({
    title: kind === 'dir' ? t('Rename folder') : t('Rename file'),
    label: t('New name'),
    initial: current,
    confirmLabel: t('Rename'),
    selectStem: kind === 'file',
    validate: (value) => nameProblem(kind === 'file' && value ? withKeptExtension(value, current) : value, taken, current),
  });
  if (name === null) return;
  const finalName = kind === 'file' ? withKeptExtension(name, current) : name;
  if (finalName === current) return;
  const target = joinPath(dir, finalName);
  try {
    await saver.exclusive(async () => {
      await tauriInvoke('rename_path', { from: path, to: target });
      docs.retarget(path, target);
    });
    recentFiles.rename((known) => (isWithin(known, path) ? target + known.slice(path.length) : known));
    if (kind === 'dir') sidebar.renameExpanded(path, target);
    await refreshFolder();
  } catch (err) {
    toast.showToast(t('Could not rename {0}: {1}', current, err), 'error');
  }
}

/** @param {import('./ui/docKind.js').DocKind} kind */
async function newFile(dir, kind = state.kind) {
  const taken = siblingNames(dir);
  const withExtension = (value) => withKindExtension(value, kind);
  const name = await promptName({
    title: t('New {0} file', kindLabel(kind)),
    label: t('File name in {0}', entryName(dir)),
    initial: defaultFileName(kind),
    confirmLabel: t('Create'),
    selectStem: true,
    validate: (value) => nameProblem(value && withExtension(value), taken),
  });
  if (name === null) return;
  const target = joinPath(dir, withExtension(name));
  try {
    const title = entryName(target).replace(/\.(md|markdown)$/i, '');
    const contents = { json: '{}\n', markdown: `# ${title}\n` }[kind] ?? '';
    await tauriInvoke('create_json_file', { path: target, contents });
    await refreshFolder();
    await loadFileFromDisk(target);
  } catch (err) {
    toast.showToast(t('Could not create {0}: {1}', entryName(target), err), 'error');
  }
}

/** Format, minify or sort the keys of every JSON file under `dir`. */
async function transformFolder(dir, op) {
  const node = fileTree && findDir(fileTree.root, dir);
  const all = node ? filesUnder(node).filter((p) => kindFromName(p) === 'json') : [];
  // A file with unsaved edits in a tab is left alone: saving would undo it.
  const unsaved = new Set(docs.unsavedFiles());
  const paths = all.filter((p) => !unsaved.has(p));
  if (all.length === 0) {
    toast.showToast(t('No JSON files in this folder'), 'info');
    return;
  }
  const confirmed = await confirmAction({
    title: bulkTitle(op, all.length, entryName(dir)),
    message: t('Each file is rewritten in place, subfolders included. Files that are not valid JSON are left as they are.'),
    confirmLabel: t('Apply'),
  });
  if (!confirmed) return;
  try {
    const report = await tauriInvoke('transform_json_files', { paths, op });
    const failed = new Set(report.failed.map((f) => f.path));
    const open = new Set(docs.tabs().map((t) => t.path));
    for (const path of paths) {
      if (open.has(path) && !failed.has(path)) {
        const { text, disk } = await tauriInvoke('open_document', { path });
        docs.reloadClean(path, text, disk);
      }
    }
    await refreshFolder();
    const summary = bulkSummary(op, report, all.length - paths.length);
    toast.showToast(summary, report.failed.length ? 'info' : 'success');
  } catch (err) {
    toast.showToast(t('Could not update {0}: {1}', entryName(dir), err), 'error');
  }
}

function runFolderAction(kind, dir) {
  if (kind === 'new-file') newFile(dir);
  else if (kind === 'new-markdown') newFile(dir, 'markdown');
  else if (kind === 'rename') renameEntry(dir, 'dir');
  else transformFolder(dir, kind);
}

/** The opened folder's last scan, for the Files panel actions. */
let fileTree = null;

/**
 * Show what changed in a file of the Changes list since the last commit:
 * the committed text against the one on disk, with every value visible.
 * @param {import('./ui/changesPanel.js').Change} change
 */
async function showChange(change) {
  const dir = state.currentDir;
  try {
    const [baseText, workingText] = await Promise.all([
      change.head ? tauriInvoke('git_head_text', { dir, head: change.head }) : '',
      change.kind === 'deleted' ? '' : tauriInvoke('read_json_file', { path: change.path }),
    ]);
    openChangeDiffDialog({ change, baseText, workingText, onOpen: () => loadFileFromDisk(change.path) });
  } catch (err) {
    toast.showToast(t('Could not show the changes of {0}: {1}', change.relative, err), 'error');
  }
}

const sidebar = createSidebar(document.getElementById('sidebar-list'), (path) => loadFileFromDisk(path), openFileMenu, () => handlers.openFolder(), {
  onRemove: (path) => recentFiles.remove(path),
  onClear: () => recentFiles.clear(),
});
const recentFiles = createRecentFiles(pluginStorage(), (paths) => sidebar.setRecent(paths));

/** A pulled secret is a temporary file: it is not remembered. */
function rememberFile(path) {
  const tab = findTabByPath({ tabs: docs.tabs() }, path);
  if (tab && !tab.fromVault) recentFiles.add(tab.path);
}

// Git changes of the opened folder, under the Files tree (desktop app only).
const changesPanel = createChangesPanel(document.getElementById('sidebar-changes'), {
  load: (dir) => (isTauriRuntime() ? tauriInvoke('git_changed_json', { path: dir }) : Promise.resolve(null)),
  onShow: showChange,
  onContextMenu: (change, event) => openFileMenu(change.path, event, change),
});

async function tauriInvoke(command, args) {
  const { invoke } = await import('@tauri-apps/api/core');
  try {
    return await invoke(command, args);
  } catch (err) {
    // The vault has its own diagnostic report, made to leave secrets out.
    if (command !== 'log_error' && !command.startsWith('vault_')) errorLog.record(command, err);
    throw err;
  }
}

const errorLog = createErrorLog({
  write: async (entry) => {
    if (isTauriRuntime()) await tauriInvoke('log_error', { entry });
  },
  describe: () => {
    const { version, commit } = readBuildInfo();
    return `v${version} ${commit} | ${state.kind}, ${editor.getState().doc.length} characters`;
  },
});
errorLog.watch(window);

/** Show an error of a tool; a fault of the app also goes to the log. */
function reportToolError(err, tool) {
  const message = err.message ?? String(err);
  if (!isUnexpected(err)) {
    toast.showToast(message, 'error');
    return;
  }
  errorLog.record(tool, err);
  toast.showToast(t('Something failed inside the app: {0}. The details are in the error log (Help → About).', message), 'error');
}

async function showLog() {
  try {
    if (!(await tauriInvoke('show_log'))) toast.showToast(t('The log is empty: nothing has failed.'), 'info');
  } catch (err) {
    toast.showToast(t('Could not open the log: {0}', err), 'error');
  }
}

/**
 * Reflect the currently open file (or lack thereof) in the window
 * title and the status bar, so the user always knows what Save will
 * write to.
 * @param {string|null} path
 */
function updateFileName(path, untitledTitle = t('Untitled')) {
  const name = path ? deriveDisplayFileName(path) : untitledTitle;
  environmentIndicator.setDocumentTitle(path ? `${name} — Doc Scout` : `Doc Scout — ${untitledTitle}`);
  statusBar.setFileName(name);
}

function runTiming(fn) {
  const start = performance.now();
  const result = fn();
  const elapsed = performance.now() - start;
  return { result, elapsed };
}

/** In Diff mode, colour what differs in both documents; outside it, nothing. */
function refreshCompareMarks(text) {
  const marks = state.diffMode
    ? compareMarks(text, secondaryEditor.getContent(), state.kind === secondaryEditor.getKind() ? state.kind : 'text')
    : { left: [], right: [] };
  const active = docs.activeGroup() === 1 ? splitEditor : primaryEditor;
  for (const one of [primaryEditor, splitEditor]) one.setCompareMarks(one === active ? marks.left : []);
  secondaryEditor.setCompareMarks(marks.right);
}

/**
 * Re-render the derived (tree/stats/query/convert/diff) panels for the
 * current editor content.
 * @param {{ valid: true, value: * } | { valid: false, error: object }} [parseResult]
 *   Reuse an already-computed parse result (from `computeDerivedState`)
 *   instead of parsing `text` again. When omitted, this parses once on
 *   its own — still a single parse for tree+stats, just not shared with
 *   the status bar's validity check.
 */
function refreshDerivedPanels(parseResult) {
  const text = editor.getContent();
  refreshCompareMarks(text);
  if (state.kind === 'markdown') {
    refreshMarkdownPanels(text);
    return;
  }
  if (state.kind !== 'json') {
    refreshTextPanels(text);
    return;
  }
  const resolvedParse = parseResult ?? parseDocument(text);
  rightPanel.renderTree(text, resolvedParse);
  rightPanel.renderStats(text, resolvedParse);
  renderValueTools();
  if (state.diffMode && secondaryEditor) rightPanel.renderDiff(text, secondaryEditor.getContent());
  else rightPanel.clearTextDiff();
}

/**
 * The expensive part of reacting to an edit: parse the document once,
 * update validity/byte size/parse time in the status bar, and refresh
 * the derived panels from that single parse. Debounced (see
 * `debouncedComputeDerivedState` below) so a burst of keystrokes on a
 * large document parses once per pause rather than once per keystroke.
 */
function computeDerivedState() {
  const text = editor.getContent();
  if (state.kind === 'markdown') {
    statusBar.setSummary(countLabel('Markdown', markdownStats(text).words, 'word'));
    statusBar.setByteSize(utf8ByteLength(text));
    const { elapsed } = runTiming(() => refreshMarkdownPanels(text));
    statusBar.setParseTime(elapsed);
    refreshCompareMarks(text);
    return;
  }
  if (state.kind !== 'json') {
    statusBar.setByteSize(utf8ByteLength(text));
    const { elapsed } = runTiming(() => refreshTextPanels(text));
    statusBar.setParseTime(elapsed);
    refreshCompareMarks(text);
    refreshTextStatus(text);
    return;
  }
  const { result: parseResult, elapsed } = runTiming(() => parseDocument(text));
  // Nothing written yet is not a mistake.
  if (text.trim() === '') statusBar.setSummary(t('JSON · empty'));
  else statusBar.setValid(parseResult.valid, parseResult.valid ? '' : parseResult.error.message);
  statusBar.setByteSize(utf8ByteLength(text));
  statusBar.setParseTime(elapsed);
  refreshDerivedPanels(parseResult);
}

// --- YAML, .env and plain text documents -----------------------------------
/** "Markdown · 3 words" */
function countLabel(label, count, noun) {
  return t('{0} · {1} {2}{3}', label, count, noun, count === 1 ? '' : 's');
}

/** Move the cursor there and show it in the status bar. */
function goToPosition(line, column) {
  editor.goToLineColumn(line, column);
  const cursor = editor.getCursorPosition();
  statusBar.setCursor(cursor.line, cursor.column);
}

/** Query and Convert, which read the document when they are used. */
function renderValueTools() {
  const getText = () => editor.getContent();
  rightPanel.renderQuery(getText, (text) => (state.kind === 'yaml' ? yamlValue(text) : parseJson(text)));
  rightPanel.renderConvert(getText);
}

/** YAML for the Tree, which reads `value` only once it is on screen. */
function yamlParseResult(text) {
  const { error, checked } = inspectYaml(text);
  if (error) return { valid: false, error };
  if (!checked) return { valid: false, error: { message: t('the document is too large') } };
  return {
    valid: true,
    get value() {
      return yamlValue(text);
    },
  };
}

/** Outline and the other panels of the kind and, in Diff mode, the diff. */
function refreshTextPanels(text) {
  if (state.kind === 'yaml') {
    rightPanel.renderOutline(inspectYaml(text).outline, goToHeading, t('No keys yet.'));
    rightPanel.renderTree(text, yamlParseResult(text));
    renderValueTools();
  } else if (state.kind === 'env') {
    const variables = parseEnv(text).entries.map(({ key, line }) => ({ level: 1, text: key, line }));
    rightPanel.renderOutline(variables, goToHeading, t('No variables yet. Lines such as NAME=value show up here.'));
    renderValueTools();
  } else {
    rightPanel.renderFilter(() => editor.getContent(), (line) => goToPosition(line, 1));
  }
  refreshTextDiff(text);
}

function refreshTextDiff(text) {
  if (!state.diffMode) rightPanel.clearTextDiff();
  else if (state.kind === 'env' && secondaryEditor.getKind() === 'env') {
    rightPanel.renderEnvDiff(compareEnv(text, secondaryEditor.getContent()), {
      hidden: state.secretsHidden,
      other: docs.compared()?.title ?? t('the other file'),
    });
  } else rightPanel.renderTextDiff(text, secondaryEditor.getContent());
}

function refreshTextStatus(text) {
  if (state.kind === 'yaml') {
    const { error, checked } = inspectYaml(text);
    if (checked) statusBar.setValid(!error, error?.message);
    else statusBar.setSummary(t('YAML · too large to check'));
  } else if (state.kind === 'env') {
    const { entries, problems } = parseEnv(text);
    const error = problems.find((problem) => problem.severity === 'error');
    if (error) statusBar.setValid(false, t('line {0}: {1}', error.line, error.message));
    else statusBar.setSummary(countLabel(kindLabel('env'), entries.length, 'variable'));
  } else {
    statusBar.setSummary(countLabel(t('Text'), markdownStats(text).words, 'word'));
  }
}

// --- Markdown documents ----------------------------------------------------
const editorBody = document.querySelector('.editor-pane__body');
const markdownPreview = document.getElementById('md-preview');

/** Whether the rendered preview is on screen (Markdown, Split/Preview, not in Diff). */
function previewShown() {
  return state.kind === 'markdown' && !state.diffMode && !docs.isSplit() && state.markdownView !== 'raw';
}

/** Show the source, the preview or both, as the active document and view ask. */
function applyMarkdownView() {
  const shown = previewShown();
  if (shown) editorBody.dataset.mdView = state.markdownView;
  else delete editorBody.dataset.mdView;
  markdownPreview.hidden = !shown;
}

/** Outline, preview and (in Diff mode) the line diff of a Markdown document. */
function refreshMarkdownPanels(text) {
  rightPanel.renderOutline(markdownOutline(text), goToHeading);
  if (previewShown()) drawPreview(text);
  refreshTextDiff(text);
}

function drawPreview(text) {
  markdownPreview.innerHTML = renderMarkdown(text);
  const boxes = previewBoxes();
  // Without one source line per box there is no telling which one to change.
  if (boxes.length !== taskBoxes(text).length) return;
  for (const box of boxes) box.disabled = false;
}

const previewBoxes = () => [...markdownPreview.querySelectorAll('li input[type="checkbox"]')];

// Ticking a task in the preview ticks it in the document.
markdownPreview.addEventListener('change', (event) => {
  const boxes = previewBoxes();
  const index = boxes.indexOf(event.target);
  const tasks = taskBoxes(editor.getContent());
  if (index === -1 || tasks.length !== boxes.length) return;
  const { offset, done } = tasks[index];
  editor.view.dispatch({ changes: { from: offset, to: offset + 1, insert: done ? ' ' : 'x' } });
});

/** Scroll the preview to the heading a `#link` names. */
function goToAnchor(href) {
  let anchor = href.slice(1);
  try {
    anchor = decodeURIComponent(anchor);
  } catch {
    // Not encoded: use it as written.
  }
  const index = headingAnchors(markdownOutline(editor.getContent())).indexOf(anchor.toLowerCase());
  markdownPreview.querySelectorAll('h1, h2, h3, h4, h5, h6')[index]?.scrollIntoView({ block: 'start' });
}

/** An Outline entry was picked: reveal that heading where the user is reading. */
function goToHeading(line, index) {
  if (state.markdownView === 'preview' && previewShown()) {
    markdownPreview.querySelectorAll('h1, h2, h3, h4, h5, h6')[index]?.scrollIntoView({ block: 'start' });
    return;
  }
  goToPosition(line, 1);
}

// Links in the preview must not navigate the app window: web links open in
// the browser, `#links` scroll to their heading and relative files are ignored.
const followPreviewLink = async (event) => {
  const link = event.target.closest?.('a[href]');
  if (!link) return;
  event.preventDefault();
  const href = link.getAttribute('href');
  if (href.startsWith('#')) goToAnchor(href);
  if (!/^https?:\/\//i.test(href)) return;
  try {
    if (isTauriRuntime()) {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(href);
    } else {
      window.open(href, '_blank', 'noopener');
    }
  } catch {
    // The opener is only allowed the app's own repository: hand the link over instead.
    if (await copyText(href)) toast.showToast(t('Link copied: {0}', href), 'info');
    else toast.showToast(t('Could not open {0}', href), 'error');
  }
};
markdownPreview.addEventListener('click', followPreviewLink);
// The middle button would open a window of the app.
markdownPreview.addEventListener('auxclick', (event) => {
  if (event.button === 1) followPreviewLink(event);
});

// Split view: the preview follows the source as it scrolls.
primaryEditor.view.scrollDOM.addEventListener('scroll', () => {
  if (state.markdownView !== 'split' || !previewShown()) return;
  const source = editor.view.scrollDOM;
  const range = source.scrollHeight - source.clientHeight;
  const ratio = range > 0 ? source.scrollTop / range : 0;
  markdownPreview.scrollTop = ratio * (markdownPreview.scrollHeight - markdownPreview.clientHeight);
});

/** @param {import('./ui/docKind.js').MarkdownView} view */
function setMarkdownView(view) {
  state.markdownView = resolveMarkdownView(view);
  writeSetting(MARKDOWN_VIEW_KEY, state.markdownView);
  toolStrip.setMarkdownView(state.markdownView);
  applyMarkdownView();
  if (previewShown()) drawPreview(editor.getContent());
}

const debouncedComputeDerivedState = debounce(computeDerivedState, derivedRefreshDelay);
const debouncedRefreshSecondaryPanels = debounce(
  () => refreshDerivedPanels(),
  DERIVED_REFRESH_DEBOUNCE_MS
);

/**
 * Called by the editor only for a paste that would replace the whole
 * document. Returns the processed text (validate, repair, sort, format
 * with the current indent) or null to keep the default paste, so the
 * user's pasted text is never lost.
 * @param {string} text
 * @returns {string | null}
 */
function handlePaste(text, { compare = false } = {}) {
  // Pasting a whole document of another kind into an Untitled JSON tab: switch
  // the tab to that kind rather than reporting it as broken JSON.
  const target = compare ? docs.compared() : docs.active();
  const kind = guessKind(text);
  if (target?.path === null && kind !== 'json') {
    docs.setActiveKind(kind, { compare });
    return null;
  }
  const result = processPastedJson(text, { indent: state.indent });
  if (!result.ok) {
    toast.showToast(PASTE_FAILURE_MESSAGE, 'error');
    return null;
  }
  toast.showToast(describePasteSuccess(result.steps), 'success');
  return result.text;
}

/** The tab the side panels are about. */
let shownTabId;

/**
 * Another document is shown (or the shown one was renamed by a save):
 * follow it in the title, status bar, sidebar and derived panels.
 * @param {import('./ui/tabs.js').Tab|null} tab
 */
function onActiveDocumentChange(tab) {
  state.currentPath = tab?.path ?? null;
  state.kind = tab?.kind ?? 'json';
  editor.setKind(state.kind);
  toolStrip.setMode(state.kind);
  rightPanel.setKind(state.kind);
  if (tab?.id !== shownTabId) rightPanel.resetResults();
  shownTabId = tab?.id;
  applyMarkdownView();
  updateFileName(state.currentPath, tab?.title);
  sidebar.setActive(state.currentPath);
  changesPanel.setActive(state.currentPath);
  const cursor = editor.getCursorPosition();
  statusBar.setCursor(cursor.line, cursor.column);
  computeDerivedState();
}

function onEditorChange(group) {
  docs.markEdited({ group });
  if (docs.activeGroup() !== group) return;
  // Cursor tracking is cheap and users notice lag here immediately, so
  // it stays outside the debounce — only the expensive validate/stats/
  // tree/parse-time work below is throttled.
  const cursor = editor.getCursorPosition();
  statusBar.setCursor(cursor.line, cursor.column);
  debouncedComputeDerivedState();
}

for (const [index, id] of ['editor', 'editor-split'].entries()) {
  const container = document.getElementById(id);
  container.addEventListener('focusin', () => docs.focusGroup(index));
  container.addEventListener('pointerdown', () => docs.focusGroup(index));
  container.addEventListener('keyup', () => {
    const cursor = editor.getCursorPosition();
    statusBar.setCursor(cursor.line, cursor.column);
  });
  container.addEventListener('click', () => {
    const cursor = editor.getCursorPosition();
    statusBar.setCursor(cursor.line, cursor.column);
  });
}

/**
 * Run `fn`; on success, clear any stale error toast left over from a
 * previous failed attempt, on failure show a new error toast.
 *
 * NOT used by `validate` below. BUG CONTEXT: `validate`'s callback already
 * shows its own success/error toast and never throws (both branches return
 * normally). If it went through this helper, the `dismissToastsByVariant`
 * call would run immediately after `fn()` in the same synchronous tick,
 * wiping the toast `fn()` had just shown before a frame was ever painted
 * — Validate would look like it did nothing. `validate` uses `runTool()`
 * instead, which never auto-clears; the handler owns its own feedback.
 */
function withToastOnError(fn) {
  try {
    fn();
    toast.dismissToastsByVariant('error');
  } catch (err) {
    reportToolError(err, runningTool);
  }
}

/**
 * Run `fn`, only surfacing a toast if it throws. For handlers that already
 * produce their own success/error feedback (see withToastOnError's comment
 * above for why `validate` must not go through the auto-clearing helper).
 */
function runTool(fn) {
  try {
    fn();
  } catch (err) {
    reportToolError(err, runningTool);
  }
}

// `editor.setContent(...)` triggers CodeMirror's docChanged listener
// synchronously (inside `dispatch`), which schedules the debounced
// derived-state refresh. These are discrete, deliberate actions (not a
// burst of keystrokes), so the user expects to see fresh valid/byte
// size/tree/stats state immediately rather than racing the 250ms timer.
function setEditorContentAndFlush(text) {
  editor.setContent(text);
  debouncedComputeDerivedState.flush();
}

// Success-only confirmation: a brief accent glow on the primary editor.
function flashPrimaryEditor() {
  flashEditor(document.getElementById(docs.activeGroup() === 1 ? 'editor-split' : 'editor'));
}

/**
 * Turn a `computeMinifySaving` result into the Minify success toast text.
 * Purely presentational (wording only) — the arithmetic it reads from
 * lives in `computeMinifySaving`, unit-tested in jsonUtils.test.js.
 * @param {ReturnType<typeof computeMinifySaving>} saving
 * @returns {string}
 */
function describeMinifySaving(saving) {
  if (saving.beforeBytes === 0) {
    return t('Minified: nothing to save (empty document).');
  }
  if (!saving.shrank) {
    return t('Minified: already as small as it gets ({0}).', formatBytes(saving.beforeBytes));
  }
  return t('Minified: {0} → {1} ({2}% smaller)', formatBytes(saving.beforeBytes), formatBytes(saving.afterBytes), saving.savedPercent.toFixed(1));
}

/**
 * Turn a `computeFormatGrowth` result into the Format success toast text.
 * Mirrors `describeMinifySaving` for the opposite (growing) direction.
 * Purely presentational — the arithmetic it reads from lives in
 * `computeFormatGrowth`, unit-tested in jsonUtils.test.js.
 * @param {ReturnType<typeof computeFormatGrowth>} growth
 * @returns {string}
 */
function describeFormatGrowth(growth) {
  if (growth.beforeBytes === 0) {
    return t('Formatted: nothing to format (empty document).');
  }
  if (!growth.grew) {
    return t('Formatted: already at {0} (no size change).', formatBytes(growth.beforeBytes));
  }
  return t('Formatted: {0} → {1} ({2}% larger)', formatBytes(growth.beforeBytes), formatBytes(growth.afterBytes), growth.grownPercent.toFixed(1));
}

/** Toolbar and shortcut actions that only make sense on some kinds of document. */
const ACTION_KINDS = {
  format: ['json', 'yaml', 'markdown'],
  minify: ['json'],
  validate: ['json'],
  repair: ['json'],
  sortKeys: ['json', 'env'],
  escape: ['json'],
  unescape: ['json'],
};

/**
 * Replace the document by what `change` makes of it, saying so when that is
 * nothing new. An error is shown and leaves the document as it was.
 */
function rewriteDocument(change, unchanged) {
  withToastOnError(() => {
    const before = editor.getContent();
    const after = change(before);
    if (after === before) {
      toast.showToast(unchanged, 'info');
      return;
    }
    setEditorContentAndFlush(after);
    flashPrimaryEditor();
  });
}

/** Run a line tool over the selected lines, or all of them, and say what it removed. */
function changeLines(change) {
  const lines = () => editor.getState().doc.lines;
  const before = editor.getContent();
  const count = lines();
  editor.changeLines(change);
  if (editor.getContent() === before) {
    toast.showToast(t('Nothing to change.'), 'info');
    return;
  }
  debouncedComputeDerivedState.flush();
  flashPrimaryEditor();
  const removed = count - lines();
  if (removed > 0) toast.showToast(t(removed === 1 ? '{0} line removed.' : '{0} lines removed.', removed), 'success');
}

function applySecretsHidden() {
  for (const each of [primaryEditor, splitEditor, secondaryEditor]) each.setSecretsHidden(state.secretsHidden);
  toolStrip.setSecretsHidden(state.secretsHidden);
  rightPanel.setSecretsHidden(state.secretsHidden);
}

const handlers = {
  format: () => {
    if (state.kind === 'yaml') {
      rewriteDocument(formatYaml, t('Already formatted.'));
      return;
    }
    if (state.kind === 'markdown') {
      rewriteDocument((text) => formatTables(text).text, t('There are no tables to line up.'));
      return;
    }
    withToastOnError(() => {
      const beforeBytes = utf8ByteLength(editor.getContent());
      const formatted = formatJson(editor.getContent(), { indent: state.indent });
      setEditorContentAndFlush(formatted);
      flashPrimaryEditor();
      const afterBytes = utf8ByteLength(formatted);
      const growth = computeFormatGrowth(beforeBytes, afterBytes);
      toast.showToast(describeFormatGrowth(growth), 'success');
    });
  },
  minify: () =>
    withToastOnError(() => {
      const beforeBytes = utf8ByteLength(editor.getContent());
      const minified = minifyJson(editor.getContent());
      setEditorContentAndFlush(minified);
      flashPrimaryEditor();
      const afterBytes = utf8ByteLength(minified);
      const saving = computeMinifySaving(beforeBytes, afterBytes);
      toast.showToast(describeMinifySaving(saving), 'success');
    }),
  validate: () =>
    runTool(() => {
      const result = validateJson(editor.getContent());
      if (result.valid) {
        toast.showToast(t('Valid JSON'), 'success');
      } else {
        const { line, column, message } = result.error;
        toast.showToast(t('Line {0}, Col {1}: {2}', line, column, message), 'error');
        goToPosition(line, column);
      }
    }),
  repair: () => rewriteDocument(repairJson, t('There is nothing to repair.')),
  contents: () => rewriteDocument(updateContents, t('The contents are up to date.')),
  toggleSecrets: () => {
    state.secretsHidden = !state.secretsHidden;
    writeSetting(HIDE_SECRETS_KEY, String(state.secretsHidden));
    applySecretsHidden();
    if (state.kind === 'env') refreshTextDiff(editor.getContent());
  },
  sortLines: () => changeLines(sortLines),
  uniqueLines: () => changeLines(uniqueLines),
  removeBlankLines: () => changeLines(removeBlankLines),
  trimLineEnds: () => changeLines(trimLineEnds),
  sortKeys: () => {
    if (state.kind === 'env') {
      rewriteDocument(sortEnv, t('Already sorted.'));
      return;
    }
    withToastOnError(() => {
      setEditorContentAndFlush(formatJson(sortKeysJson(editor.getContent()), { indent: state.indent }));
      flashPrimaryEditor();
    });
  },
  escape: () =>
    withToastOnError(() => {
      setEditorContentAndFlush(escapeString(editor.getContent()));
      flashPrimaryEditor();
    }),
  unescape: () =>
    withToastOnError(() => {
      setEditorContentAndFlush(unescapeString(editor.getContent()));
      flashPrimaryEditor();
    }),
  // Diff asks what to compare with; pressed again, it leaves Diff mode.
  diffToggle: () => {
    if (docs.compared()) {
      docs.setCompare(null);
      return;
    }
    const anchor =
      document.querySelector('[data-action="diffToggle"]') ?? document.getElementById('doc-tabs');
    pickCompare(anchor);
  },
  indentChange: (value) => {
    state.indent = value;
  },
  themeToggle: () => toggleTheme(),
  save: () => saveActiveDocument(),
  open: () => (isTauriRuntime() ? openFileNative() : openFileFallback()),
  openFolder: () => {
    if (isTauriRuntime()) openFolderNative();
    else toast.showToast(t('Opening a folder needs the desktop app.'), 'info');
  },
  saveAs: () => saveActiveDocument({ askPath: true }),
  settings: () => openSettingsDialog((msg, kind) => toast.showToast(msg, kind), { onLanguageChange: offerRestart }),
  help: () =>
    openHelpDialog({
      isTauri: isTauriRuntime(),
      notify: (msg, kind) => toast.showToast(msg, kind),
      kind: state.kind,
      onShowLog: isTauriRuntime() ? showLog : undefined,
      onUse: (tool) => (tool.action ? handlers[tool.action]() : handlers.showPanel(tool.tab)),
    }),
  toolsHelp: () => handlers.help(),
  showPanel: (tab) => {
    rightPanelCollapse.setCollapsed(false);
    rightPanel.showTab(tab);
  },
  new: () => docs.newUntitled(),
  closeTab: () => docs.requestClose(),
  nextTab: () => docs.cycle(1),
  prevTab: () => docs.cycle(-1),
  modeChange: (kind) => docs.setActiveKind(kind),
  markdownViewChange: (view) => setMarkdownView(view),
};

/** The last tool that ran, for the error log. */
let runningTool = 'tool';

/** What each tool that goes over the whole document says while it runs. */
const BUSY_STEPS = {
  format: t('Formatting…'),
  minify: t('Minifying…'),
  validate: t('Checking…'),
  repair: t('Repairing…'),
  sortKeys: t('Sorting…'),
  escape: t('Converting…'),
  unescape: t('Converting…'),
  contents: t('Updating…'),
  sortLines: t('Sorting…'),
  uniqueLines: t('Updating…'),
  removeBlankLines: t('Updating…'),
  trimLineEnds: t('Updating…'),
};
for (const [action, step] of Object.entries(BUSY_STEPS)) {
  const run = handlers[action];
  handlers[action] = () =>
    runBusy(step, () => {
      runningTool = action;
      run();
    });
}

for (const [action, kinds] of Object.entries(ACTION_KINDS)) {
  const run = handlers[action];
  handlers[action] = (...args) => {
    if (!kinds.includes(state.kind)) {
      toast.showToast(t('This tool works on {0} documents.', kinds.map(kindLabel).join(t(' and '))), 'info');
      return;
    }
    run(...args);
  };
}

const saver = createSaver({
  docs,
  invoke: tauriInvoke,
  askPath: async (tab) => {
    const { save } = await import('@tauri-apps/plugin-dialog');
    return save({
      defaultPath: tab.path ?? defaultFileName(tab.kind),
      filters: saveFilters(tab.kind),
    });
  },
  askConflict: askFileChanged,
  notify: (msg, kind) => toast.showToast(msg, kind),
  onSaved: (tab) => {
    if (tab?.path) rememberFile(tab.path);
    vaultPanel.refreshLocalStates();
    changesPanel.refresh();
  },
});

/**
 * Save the active document: in place when it is a file, otherwise (or with
 * `askPath`) through the native Save As dialog. An Untitled document that is
 * saved stops being a draft.
 * @param {{ askPath?: boolean }} [options]
 * @returns {Promise<boolean>} whether it was saved
 */
async function saveActiveDocument(options) {
  if (isTauriRuntime()) return saver.save(options);
  // Degraded browser-only fallback (e.g. `vite dev` opened in a plain
  // tab): there is no real save target, so make a downloaded copy and
  // say so explicitly rather than silently pretending this saved.
  downloadAsFile(editor.getContent(), defaultFileName(state.kind));
  toast.showToast(t('Tauri unavailable — downloaded a copy instead of saving in place.'), 'info');
  return false;
}

/**
 * Open a native file picker and load the
 * selection through the existing `loadFileFromDisk` path. Silently
 * does nothing if the user cancels the dialog.
 */
async function openFileNative() {
  try {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const selected = await open({
      multiple: false,
      directory: false,
      filters: dialogFilters(state.kind),
    });
    if (!selected) return;
    await loadFileFromDisk(selected);
  } catch (err) {
    toast.showToast(t('Could not open file: {0}', err), 'error');
  }
}

/**
 * Pick a folder with the native dialog and show its files as a tree in
 * the Files panel. Does nothing if the user cancels.
 */
async function openFolderNative() {
  try {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const selected = await open({ multiple: false, directory: true });
    if (!selected) return;
    await loadDirectory(selected);
  } catch (err) {
    toast.showToast(t('Could not open folder: {0}', err), 'error');
  }
}

function downloadAsFile(text, filename) {
  const blob = new Blob([text], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Browser-only fallback for Open when Tauri is unavailable. There is
 * no way to get a real file system path from a plain `<input type=file>`,
 * so this can never be a real save target — `state.currentPath` stays
 * null.
 */
function openFileFallback({ compare = false } = {}) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = ACCEPTED_FILES;
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      docs.newUntitled(text, { compare, kind: kindForFile(file.name, text) });
      toast.dismissToastsByVariant('error');
    };
    reader.readAsText(file);
  });
  input.click();
}

/**
 * Open a file in its own tab (or the tab already showing it).
 * @param {string} path
 * @param {{ fromVault?: boolean, vaultName?: string, replace?: boolean, compare?: boolean }} [options]
 *   see `docs.openFile`
 * @returns {Promise<boolean>} whether the file was opened (a failure has
 *   already surfaced its own error toast).
 */
async function loadFileFromDisk(path, options = {}) {
  loadingOverlay.show(deriveDisplayFileName(path));
  try {
    const { text: contents, disk } = await tauriInvoke('open_document', { path });
    await loadingOverlay.step(t('Parsing {0}…', formatBytes(utf8ByteLength(contents))));
    if (!docs.openFile(path, contents, { ...options, disk })) {
      toast.showToast(t('That file is the active tab; pick another one to compare with.'), 'info');
      return false;
    }
    rememberFile(path);
    toast.dismissToastsByVariant('error');
    if (disk.lossy) {
      toast.showToast(t('{0} is not UTF-8 text; some characters could not be read.', deriveDisplayFileName(path)), 'info');
    }
    return true;
  } catch (err) {
    toast.showToast(t('Could not open {0}: {1}', path, err), 'error');
    return false;
  } finally {
    loadingOverlay.hide();
  }
}

async function loadDirectory(dirPath, { reveal = true } = {}) {
  try {
    const tree = await tauriInvoke('scan_dir_tree', { path: dirPath });
    state.currentDir = dirPath;
    fileTree = tree;
    sidebar.setTree(tree);
    if (!reveal) {
      changesPanel.refresh();
      return;
    }
    changesPanel.setFolder(dirPath);
    showSidebarTab('files');
    sidebarCollapse.setCollapsed(false);
    toast.dismissToastsByVariant('error');
  } catch (err) {
    toast.showToast(t('Could not scan folder {0}: {1}', dirPath, err), 'error');
  }
}

/** Copy the whole active document. */
async function copyDocument() {
  const text = editor.getContent();
  if (!isCopyable(text)) {
    toast.showToast(t('Nothing to copy'), 'info');
    return;
  }
  if (await copyText(text)) {
    toast.showToast(t('Copied to clipboard'), 'success');
  } else {
    toast.showToast(t('Could not copy to clipboard.'), 'error');
  }
}

// --- Plugins and the left sidebar tabs (Files | Vault) ---------------------
const pluginEnv = { isTauri: isTauriRuntime() };

function pluginStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // Even reading the property can throw when site data is blocked.
    return null;
  }
}

let pluginState = loadPluginState(pluginStorage());
const isActive = (id) => isPluginActive(pluginState, id, pluginEnv);

const toolStrip = createToolStrip(document.getElementById('tool-strip'), handlers);
createToolbar(document.getElementById('toolbar'), handlers, {
  plugins: {
    plugins: PLUGINS,
    isEnabled: (id) => isPluginEnabled(pluginState, id),
    isAvailable: (id) => isPluginAvailable(id, pluginEnv),
    onToggle: onPluginToggle,
    extras: [
      {
        id: 'game',
        label: 'Scout Attack',
        description: t('A small arcade game: the logo against broken JSON.'),
        action: t('Play'),
        onOpen: playGame,
      },
    ],
  },
});
toolStrip.setMode(state.kind);
toolStrip.setMarkdownView(state.markdownView);
applySecretsHidden();

/**
 * Wire a collapsible side panel. A collapsed panel is a slim rail: clicking
 * anywhere on it expands it; while expanded only its collapse button toggles.
 * `getLabel` names the panel for the tooltip and aria-label, so a panel whose
 * content changes (the sidebar tabs) stays described correctly.
 * @param {string} panelId
 * @param {string} buttonId
 * @param {() => string} getLabel
 * @param {() => void} [onToggle] Called after the panel collapses or expands.
 * @returns {{ sync: () => void, setCollapsed: (collapsed: boolean) => void }}
 */
function wireCollapse(panelId, buttonId, getLabel, onToggle = () => {}) {
  const panel = document.getElementById(panelId);
  const button = document.getElementById(buttonId);
  const header = button.parentElement;
  function sync() {
    const label = getLabel();
    const toggleState = collapseToggleState(panel.classList.contains('collapsed'), label);
    button.title = toggleState.title;
    button.setAttribute('aria-label', t('Toggle {0} panel', label));
    button.setAttribute('aria-expanded', toggleState.ariaExpanded);
  }
  // A collapsed panel is a slim rail: clicking anywhere on it expands it.
  function toggle() {
    panel.classList.toggle('collapsed');
    sync();
    onToggle();
  }
  header.addEventListener('click', (event) => {
    const collapsed = panel.classList.contains('collapsed');
    if (shouldToggleOnHeaderClick(collapsed, event.target.closest('button') === button)) toggle();
  });
  return {
    sync,
    toggle,
    setCollapsed(collapsed) {
      panel.classList.toggle('collapsed', collapsed);
      sync();
      onToggle();
    },
  };
}

// Resizable side panels. The splitters publish the widths as CSS custom
// properties and need to hear about collapse changes (a collapsed panel is a
// rail with nothing to resize), so they are mounted before the collapse wiring.
const splitters = mountSplitters({
  workspace: document.querySelector('.workspace'),
  sidebar: document.getElementById('sidebar'),
  rightPanel: document.getElementById('right-panel'),
  sidebarSplitter: document.getElementById('sidebar-splitter'),
  rightSplitter: document.getElementById('right-splitter'),
  storage: pluginStorage(),
});

const sidebarCollapse = wireCollapse('sidebar', 'sidebar-collapse', () => sidebarTabLabel(sidebarTab), splitters.sync);
const rightPanelCollapse = wireCollapse('right-panel', 'right-panel-collapse', () => t('Tools'), splitters.sync);
const toggleSidebar = sidebarCollapse.toggle;
const toggleRightPanel = rightPanelCollapse.toggle;

const sidebarTabsEl = document.getElementById('sidebar-tabs');
const sidebarTabButtons = {
  files: document.getElementById('sidebar-tab-files'),
  vault: document.getElementById('sidebar-tab-vault'),
};
const sidebarPanels = {
  files: document.getElementById('sidebar-list'),
  vault: document.getElementById('sidebar-vault'),
};
const sidebarRailLabel = document.getElementById('sidebar-rail-label');
let sidebarTab = 'files';

/**
 * Show one sidebar tab (falling back to Files when it is not available) and
 * keep the tab strip, the panels, the collapse button and the rail caption in
 * step. The vault panel is only active while its tab is shown, so it issues
 * no calls while hidden.
 * @param {string} requested
 * @param {{ focus?: boolean }} [options]
 */
function showSidebarTab(requested, { focus = false } = {}) {
  const visible = visibleSidebarTabs(isActive);
  sidebarTab = resolveSidebarTab(requested, visible);
  for (const [id, tabButton] of Object.entries(sidebarTabButtons)) {
    const shown = visible.includes(id);
    const selected = id === sidebarTab;
    tabButton.hidden = !shown;
    tabButton.classList.toggle('active', selected);
    tabButton.setAttribute('aria-selected', String(selected));
    tabButton.tabIndex = selected ? 0 : -1;
    sidebarPanels[id].hidden = !(shown && selected);
    if (id === 'files') changesPanel.setVisible(shown && selected);
  }
  // With a single tab the strip reads as a plain title.
  sidebarTabsEl.dataset.count = String(visible.length);
  sidebarRailLabel.textContent = sidebarTabLabel(sidebarTab);
  splitters.setSidebarLabel(sidebarTabLabel(sidebarTab));
  sidebarCollapse.sync();
  if (sidebarTab === 'vault') vaultPanel.activate();
  else vaultPanel.deactivate();
  if (focus) sidebarTabButtons[sidebarTab].focus();
}

for (const [id, tabButton] of Object.entries(sidebarTabButtons)) {
  tabButton.addEventListener('click', () => showSidebarTab(id));
}
sidebarTabsEl.addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  showSidebarTab(moveSidebarTab(sidebarTab, visibleSidebarTabs(isActive), event.key), { focus: true });
});

/** The game is not part of the app until someone plays: its files load here. */
async function playGame() {
  const restoreFocus = document.activeElement;
  try {
    const { openGame } = await import('./game/index.js');
    if (!isModalOpen()) openGame({ restoreFocus });
  } catch (err) {
    toast.showToast(t('Could not open the game: {0}', err), 'error');
  }
}

/** A plugin switch changed in the Plugins menu. */
function onPluginToggle(id, on) {
  pluginState = setPluginEnabled(pluginState, id, on);
  if (!savePluginState(pluginStorage(), pluginState)) {
    toast.showToast(t('This setting could not be saved and will reset on restart.'), 'info');
  }
  if (id !== 'vault') return;
  if (on) {
    // Make the panel visible: the user just asked for it.
    sidebarCollapse.setCollapsed(false);
    showSidebarTab('vault');
  } else {
    showSidebarTab('files');
  }
}

showSidebarTab('files');

// A pulled file can be edited and saved outside the app too; coming back to the
// window re-reads which secrets have local edits (the panel skips it while hidden).
window.addEventListener('focus', () => {
  vaultPanel.refreshLocalStates();
  changesPanel.refresh();
});

const dropzoneOverlay = document.createElement('div');
dropzoneOverlay.className = 'dropzone-overlay';
const dropzoneCard = document.createElement('div');
dropzoneCard.className = 'dropzone-overlay__card';
dropzoneCard.append(createBrandMark('dropzone-overlay__logo'), t('Drop a file to open it'));
dropzoneOverlay.appendChild(dropzoneCard);
document.body.appendChild(dropzoneOverlay);

initDragAndDrop(dropzoneOverlay, (path, contents, name) => {
  if (path) {
    loadFileFromDisk(path);
  } else if (contents !== null) {
    docs.newUntitled(contents, name ? { kind: kindForFile(name, contents) } : {});
    toast.dismissToastsByVariant('error');
  }
});

// Keyboard shortcuts
const shortcutActions = {
  ...handlers,
  toggleSidebar,
  toggleRightPanel,
};
window.addEventListener('keydown', (e) => {
  // CodeMirror handles its own keys (Mod+F search, undo/redo, fold, ...) first
  // and marks them handled; never run an app shortcut on top of those.
  if (e.defaultPrevented) return;
  const action = matchShortcut(e);
  if (!action || !shortcutActions[action]) return;
  // Swallow the browser default even on auto-repeat, but only run once.
  e.preventDefault();
  if (shouldFireShortcut(e) && !busyWork.isBusy() && !isModalOpen()) shortcutActions[action]();
});

// Startup payload: CLI-launched file/dir, or a second-instance re-invoke.
async function handleStartupPayload(payload) {
  if (!payload || payload.kind === 'none') return;
  if (payload.kind === 'file') {
    await loadFileFromDisk(payload.path);
  } else if (payload.kind === 'dir') {
    await loadDirectory(payload.path);
  }
}

docs.newUntitled();

(async () => {
  // Bring back the Untitled documents of the last run before any file from
  // the command line opens, so they keep their order.
  await docs.restore();
  try {
    const { listen } = await import('@tauri-apps/api/event');
    await listen('startup-payload', (event) => handleStartupPayload(event.payload));
    // Everything asked for until now; from here on it comes as events.
    const asked = await tauriInvoke('take_startup_payloads').catch(() => []);
    for (const payload of asked ?? []) await handleStartupPayload(payload);
  } catch {
    // Not running inside Tauri (e.g. `vite dev` preview in a browser).
  }
})();

refreshDerivedPanels();
