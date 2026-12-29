/**
 * Pure helpers behind the Files panel's right-click actions (duplicate,
 * rename, new file, bulk format/minify/sort). The DOM and disk glue lives
 * in main.js; these are unit tested.
 */

import { t } from '../i18n.js';
import { kindFromName, withKindExtension } from './docKind.js';

/** Extensions kept when a file is copied or renamed. */
const KNOWN_EXTENSION = /\.(json|md|markdown|yaml|yml|env|txt|log)$/i;

/** Characters Windows refuses in a file or folder name. */
const INVALID_NAME = /[\\/:*?"<>|]/;

/**
 * What right-clicking a folder in the Files panel offers.
 * @returns {Array<{ kind: string, label: string } | { kind: 'separator' }>}
 */
export function folderChoices() {
  return [
    { kind: 'new-file', label: t('New file…') },
    { kind: 'new-markdown', label: t('New Markdown file…') },
    { kind: 'rename', label: t('Rename…') },
    { kind: 'separator' },
    { kind: 'format', label: t('Format all JSON files') },
    { kind: 'minify', label: t('Minify all JSON files') },
    { kind: 'sort', label: t('Sort keys in all JSON files') },
  ];
}

/** The folder holding `path`, keeping its own separator style. */
export function parentDir(path) {
  const index = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return index === -1 ? '' : path.slice(0, index);
}

/** `name` joined onto `dir` with the separator `dir` already uses. */
export function joinPath(dir, name) {
  const sep = dir.includes('\\') ? '\\' : '/';
  return dir.endsWith(sep) ? dir + name : `${dir}${sep}${name}`;
}

/** The last segment of `path`. */
export function entryName(path) {
  return path.slice(parentDir(path).length).replace(/^[\\/]/, '');
}

/**
 * A free name for a copy of `name`: "a copy.json", then "a copy 2.json", ...
 * @param {string} name
 * @param {string[]} taken names already in the folder (compared case-insensitively)
 */
export function duplicateName(name, taken) {
  const lower = new Set(taken.map((n) => n.toLowerCase()));
  // `.env` and `.env.local` are all extension: the copy goes at the end.
  const ext = /^\.env/i.test(name) ? '' : KNOWN_EXTENSION.exec(name)?.[0] ?? '';
  const dot = name.length - ext.length;
  const stem = name.slice(0, dot);
  for (let n = 1; ; n += 1) {
    const candidate = /^\.env/i.test(name)
      ? `${name}.copy${n === 1 ? '' : n}`
      : `${stem} copy${n === 1 ? '' : ` ${n}`}${ext}`;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * The name a renamed file ends up with: a known extension typed by the user is
 * kept, otherwise the file keeps the extension it had.
 * @param {string} name typed name
 * @param {string} current the file's present name
 */
export function withKeptExtension(name, current) {
  if (KNOWN_EXTENSION.test(name) || kindFromName(name)) return name;
  const extension = KNOWN_EXTENSION.exec(current)?.[0];
  return extension ? name + extension.toLowerCase() : withKindExtension(name, kindFromName(current) ?? 'json');
}

/**
 * Why `name` cannot be used for an entry in a folder, or null when it can.
 * @param {string} name already trimmed
 * @param {string[]} taken other names in that folder (case-insensitive)
 * @param {string} [current] the entry's present name, which is always allowed
 *   back (a case-only change included)
 */
export function nameProblem(name, taken, current) {
  if (!name) return t('Enter a name.');
  if (INVALID_NAME.test(name)) return t('A name cannot contain \\ / : * ? " < > |');
  if (name === '.' || name === '..' || /[. ]$/.test(name)) return t('A name cannot end with a dot or a space.');
  const lower = name.toLowerCase();
  if (current !== undefined && lower === current.toLowerCase()) return null;
  if (taken.some((n) => n.toLowerCase() === lower)) return t('"{0}" already exists here.', name);
  return null;
}

/**
 * The folder at `path` in the tree, or null.
 * @param {import('./sidebar.js').TreeDir} dir
 * @param {string} path
 */
export function findDir(dir, path) {
  if (dir.path === path) return dir;
  for (const child of dir.dirs) {
    const found = findDir(child, path);
    if (found) return found;
  }
  return null;
}

/**
 * Every listed file under `dir`, at any depth.
 * @param {import('./sidebar.js').TreeDir} dir
 * @returns {string[]}
 */
export function filesUnder(dir) {
  return [...dir.files.map((f) => f.path), ...dir.dirs.flatMap(filesUnder)];
}

/**
 * The names already used in `dir` (its subfolders and listed files). Files
 * the app does not open are not in the tree; the disk still refuses those.
 * @param {import('./sidebar.js').TreeDir} dir
 */
export function namesIn(dir) {
  return [...dir.dirs.map((d) => d.name), ...dir.files.map((f) => f.name)];
}

const OP_WORDS = {
  format: [t('Format'), '{0} formatted'],
  minify: [t('Minify'), '{0} minified'],
  sort: ['Sort keys in', '{0} sorted'],
};

/** Title of the confirmation for a bulk operation. */
export function bulkTitle(op, count, folder) {
  return t('{0} {1} JSON file{2} in {3}?', OP_WORDS[op][0], count, count === 1 ? '' : 's', folder);
}

/**
 * One-line summary of a `transform_json_files` report.
 * @param {string} op
 * @param {{ changed: number, unchanged: number, failed: Array<{ path: string }> }} report
 * @param {number} skipped files left out because they have unsaved edits
 */
export function bulkSummary(op, report, skipped = 0) {
  const parts = [t(OP_WORDS[op][1], report.changed)];
  if (report.unchanged) parts.push(t('{0} already done', report.unchanged));
  if (report.failed.length) parts.push(t('{0} not valid JSON', report.failed.length));
  if (skipped) parts.push(t('{0} skipped (unsaved edits)', skipped));
  return parts.join(', ');
}
