/**
 * Document kinds: what a tab holds decides the editor language, the toolbar
 * tools and the side panels. Pure, so it is unit tested in node.
 *
 * @typedef {'json'|'markdown'|'yaml'|'env'|'text'} DocKind
 * @typedef {'raw'|'split'|'preview'} MarkdownView
 */

import { t } from '../i18n.js';

/**
 * `extensions` are the ones a file of the kind can have, the first one being
 * given to a new file.
 * @type {Record<DocKind, { label: string, extensions: string[], fileName: string }>}
 */
const KINDS = {
  json: { label: 'JSON', extensions: ['json'], fileName: 'untitled.json' },
  markdown: { label: 'Markdown', extensions: ['md', 'markdown'], fileName: 'untitled.md' },
  yaml: { label: 'YAML', extensions: ['yaml', 'yml'], fileName: 'untitled.yaml' },
  env: { label: '.env', extensions: ['env'], fileName: '.env' },
  text: { label: t('Text'), extensions: ['txt', 'log'], fileName: 'untitled.txt' },
};

/** @type {DocKind[]} */
export const DOC_KINDS = /** @type {DocKind[]} */ (Object.keys(KINDS));

/** @type {MarkdownView[]} */
export const MARKDOWN_VIEWS = ['raw', 'split', 'preview'];

const ALL_EXTENSIONS = DOC_KINDS.flatMap((kind) => KINDS[kind].extensions);

/** The `accept` value of a file input for the files the app opens. */
export const ACCEPTED_FILES = ALL_EXTENSIONS.map((ext) => `.${ext}`).join(',');

/**
 * The kind the name of a file settles, or null when its contents have to: an
 * unknown extension, or `.txt`, which can hold anything.
 * @param {string|null|undefined} path
 * @returns {DocKind|null}
 */
export function kindFromName(path) {
  const name = String(path ?? '').toLowerCase().split(/[\\/]/).pop();
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  if (extension === 'txt') return null;
  const kind = DOC_KINDS.find((k) => KINDS[k].extensions.includes(extension));
  // `.env.local`, `.env.production`
  return kind ?? (name.startsWith('.env.') ? 'env' : null);
}

/** Whether `path` names a file the app lists and accepts when dropped. */
export function isSupportedPath(path) {
  return kindFromName(path) !== null || /\.txt$/i.test(String(path ?? ''));
}

/**
 * The kind of a file being opened: its name when that settles it, its contents
 * otherwise (`notes.md.txt`, a file with no extension). A `.txt` with nothing
 * in it yet is text.
 * @param {string} path
 * @param {string} contents
 * @returns {DocKind}
 */
export function kindForFile(path, contents) {
  if (/\.txt$/i.test(path) && contents.trim() === '') return 'text';
  return kindFromName(path) ?? guessKind(contents);
}

/** Enough of a document to tell its kind. */
const SAMPLE_LENGTH = 20_000;

/** How JSON, or the broken JSON the repair step accepts, can start. */
const JSON_STARTS = [
  /^\{/,
  // An array, but not a Markdown link, image link or reference.
  /^\[(?!!\[|[^\]\n"{}]*\][([:])/,
  // A string that is a key, an item or the whole text; not a quotation.
  /^"(?:[^"\\\n]|\\.)*"\s*(?:[:,]|$)/,
  /^(?:-?\d[\d.eE+-]*|true|false|null)\s*$/,
  /^\/[/*]/,
  // JSONP and Mongo shell values: `cb({`, `ObjectId("`.
  /^[\w$.]+\s*\(\s*[[{"]/,
];

/** Markdown block syntax at the start of a line, or inline syntax anywhere. */
const MARKDOWN_SIGNS = [
  /^(#{1,6}\s|[-*+]\s|>\s|```|~~~|\d+\.\s|\|.+\|\s*$|\[[^\]\n]+\]:\s)/m,
  /\[[^\]\n]*\]\([^)\n]+\)|\*\*[^*\n]+\*\*|`[^`\n]+`/,
  /^<(?:!--|[a-z][a-z0-9]*[\s>])/i,
];

/**
 * A best guess at the kind of text with no file name (a restored draft, a
 * dropped or pasted document). Text with no sign of a format is plain text.
 * @param {string} text
 * @returns {DocKind}
 */
export function guessKind(text) {
  const trimmed = String(text ?? '').slice(0, SAMPLE_LENGTH).trimStart();
  if (trimmed === '' || JSON_STARTS.some((start) => start.test(trimmed))) return 'json';
  // Front matter: YAML between two rules, then something that is not a key.
  const body = /^---[ \t]*\r?\n[\s\S]*?\n---[ \t]*\r?\n\s*(\S.*)/.exec(trimmed)?.[1];
  if (body !== undefined && !/^(['"]?)[\w./-]+\1:(\s|$)/.test(body)) return 'markdown';
  // Comments start like headings, so they decide nothing for these two.
  const lines = trimmed.split(/\r?\n/).filter((line) => !/^\s*(#|$)/.test(line));
  if (lines.length > 0 && lines.every((line) => /^(export\s+)?[A-Za-z_][\w.-]*\s*=/.test(line))) return 'env';
  const top = lines.filter((line) => /^[^\s]/.test(line) && !/^(---|\.\.\.)\s*$/.test(line));
  const keys = top.filter((line) => /^(['"]?)[\w./-]+\1:(\s|$)/.test(line));
  if (lines.length > 1 && keys.length > 0 && top.every((line) => keys.includes(line) || /^-(\s|$)/.test(line))) {
    return 'yaml';
  }
  return MARKDOWN_SIGNS.some((sign) => sign.test(trimmed)) ? 'markdown' : 'text';
}

/** Short label of a kind for the toolbar and status bar. */
export function kindLabel(kind) {
  return KINDS[kind].label;
}

/** Default file name offered by Save As for an Untitled document. */
export function defaultFileName(kind) {
  return KINDS[kind].fileName;
}

/** `name` with the extension of `kind` added when it does not have one. */
export function withKindExtension(name, kind) {
  if (kindFromName(name) === kind || (kind === 'text' && isSupportedPath(name))) return name;
  return `${name}.${KINDS[kind].extensions[0]}`;
}

/**
 * Filters of the Open dialog, the active kind's first after the general one.
 * @param {DocKind} [first]
 */
export function dialogFilters(first = 'json') {
  const ordered = [first, ...DOC_KINDS.filter((kind) => kind !== first)];
  return [
    { name: t('Supported files'), extensions: ALL_EXTENSIONS },
    ...ordered.map((kind) => ({ name: KINDS[kind].label, extensions: KINDS[kind].extensions })),
    { name: t('All files'), extensions: ['*'] },
  ];
}

/**
 * Filters of the Save As dialog. The first extension is appended to a name
 * typed without one, so the kind's own filter comes first; `.env` files get no
 * filter, as `.env.local` would be saved as `.env.local.env`.
 * @param {DocKind} kind
 */
export function saveFilters(kind) {
  return kind === 'env' ? [] : dialogFilters(kind).slice(1);
}

/**
 * The stored Markdown view, falling back to Split.
 * @param {unknown} value
 * @returns {MarkdownView}
 */
export function resolveMarkdownView(value) {
  return MARKDOWN_VIEWS.includes(/** @type {MarkdownView} */ (value)) ? /** @type {MarkdownView} */ (value) : 'split';
}
