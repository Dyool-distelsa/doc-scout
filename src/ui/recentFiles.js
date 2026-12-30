import { samePath } from './tabs.js';

/** How many files the list keeps. */
export const MAX_RECENT_FILES = 12;
const STORAGE_KEY = 'json-scout.recent-files';

/**
 * The files opened or saved last, newest first. Only their paths are kept, on
 * this computer.
 * @param {Storage|null} storage
 * @param {(paths: string[]) => void} onChange
 */
export function createRecentFiles(storage, onChange) {
  let paths = read(storage);

  function set(next) {
    paths = next.slice(0, MAX_RECENT_FILES);
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(paths));
    } catch {
      // A convenience only: the list still works until the app closes.
    }
    onChange(paths);
  }

  onChange(paths);
  return {
    /** @param {string} path */
    add: (path) => set([path, ...paths.filter((known) => !samePath(known, path))]),
    /** @param {string} path */
    remove: (path) => set(paths.filter((known) => !samePath(known, path))),
    clear: () => set([]),
    /** @param {(path: string) => string} rename a file or folder was renamed */
    rename: (rename) => set(paths.map(rename)),
  };
}

function read(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(saved)
      ? saved.filter((path) => typeof path === 'string' && path !== '').slice(0, MAX_RECENT_FILES)
      : [];
  } catch {
    return [];
  }
}
