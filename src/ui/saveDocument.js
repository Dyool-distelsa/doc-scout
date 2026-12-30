import { t } from '../i18n.js';
import { samePath } from './tabs.js';

/**
 * Saving a tab to disk. Kept apart from `main.js` so its rules can be tested:
 * which tab is saved, what happens when the file changed on disk, and in what
 * order overlapping saves run.
 *
 * @typedef {{ stamp: string, eol: 'lf'|'crlf', bom: boolean, lossy: boolean }} Disk
 *   A file as it was last read or written (see `src-tauri/src/document.rs`).
 */

/**
 * @param {{
 *   docs: { active: () => any, tabs: () => any[], textOf: (id: string) => string,
 *     markSaved: (path: string, saved: { id: string, text: string, disk: Disk }) => void,
 *     reload: (id: string, contents: string, disk: Disk) => void },
 *   invoke: (command: string, args?: object) => Promise<any>,
 *   askPath: (tab: any) => Promise<string|null>,
 *   askConflict: (title: string) => Promise<'overwrite'|'reload'|'cancel'>,
 *   notify: (message: string, kind: 'success'|'error'|'info') => void,
 *   onSaved: (tab?: import('./tabs.js').Tab) => void,
 * }} deps
 * @returns {{ save: (options?: { askPath?: boolean }) => Promise<boolean>,
 *   exclusive: <T>(work: () => Promise<T>) => Promise<T> }} `save` saves the tab
 *   active at the time of the call and resolves whether it was saved;
 *   `exclusive` runs other work on files (a rename) while no save is running
 */
export function createSaver({ docs, invoke, askPath, askConflict, notify, onSaved }) {
  // One save at a time: a second Ctrl+S must expect the version the first one
  // wrote, not mistake it for a change made by another program.
  let queue = Promise.resolve();

  /** A closed tab has no text left: writing it would empty the file. */
  const isOpen = (id) => docs.tabs().some((t) => t.id === id);

  function refuseLossy(tab) {
    notify(t('{0} is not UTF-8 text, so saving over it would damage it. Use Save As to write a UTF-8 copy.', tab.title), 'error');
    return false;
  }

  async function write(tab, path, expected) {
    if (!isOpen(tab.id)) return false;
    // Taken right before writing, so edits made while a dialog was open or
    // another save was running are included.
    const text = docs.textOf(tab.id);
    const format = tab.disk ? { eol: tab.disk.eol, bom: tab.disk.bom } : null;
    const disk = await invoke('save_document', { path, contents: text, format, expected });
    if (disk) docs.markSaved(path, { id: tab.id, text, disk });
    return Boolean(disk);
  }

  async function run(id, choosePath) {
    const tab = docs.tabs().find((t) => t.id === id);
    if (!tab) return false;
    try {
      if (choosePath || !tab.path) {
        const path = await askPath(tab);
        // The native dialog already asked about replacing an existing file.
        if (!path) return false;
        if (tab.disk?.lossy && samePath(path, tab.path)) return refuseLossy(tab);
        if (!(await write(tab, path, null))) return false;
      } else {
        if (tab.disk?.lossy) return refuseLossy(tab);
        if (!(await write(tab, tab.path, tab.disk?.stamp ?? null))) {
          if (!isOpen(id)) return false;
          const choice = await askConflict(tab.title);
          if (choice === 'reload') {
            const { text, disk } = await invoke('open_document', { path: tab.path });
            docs.reload(id, text, disk);
          }
          if (choice !== 'overwrite' || !(await write(tab, tab.path, null))) return false;
        }
      }
    } catch (err) {
      notify(t('Save failed: {0}', err), 'error');
      return false;
    }
    notify(t('Saved.'), 'success');
    onSaved(docs.tabs().find((t) => t.id === id));
    return true;
  }

  function exclusive(work) {
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
  }

  return {
    exclusive,
    save({ askPath: choosePath = false } = {}) {
      const id = docs.active()?.id;
      return exclusive(() => run(id, choosePath));
    },
  };
}
