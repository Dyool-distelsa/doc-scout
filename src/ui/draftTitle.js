/** How far into a document its name is looked for, and how long it can be. */
const LOOK = 2000;
const MAX = 40;
const KEYS = 3;

const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const HAS_WORD = /[\p{L}\p{N}]/u;
const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][\w.-]*)\s*=/;

/**
 * A name for a document that was never saved, from how it begins: the first
 * line of prose, or the first names in it when it holds data. Values of data
 * are left out, as they may be secrets and the name shows in the window title.
 * @param {string} text
 * @param {import('./docKind.js').DocKind} [kind]
 * @returns {string|null} null when nothing in it can name it
 */
export function draftTitle(text, kind = 'text') {
  const start = text.slice(0, LOOK).trimStart();
  if (/^[{[]/.test(start)) {
    return names(start, /"([^"\\\n]+)"\s*:|'([^'\\\n]+)'\s*:|(?<=[{,]\s*)([A-Za-z_$][\w$-]*)\s*:/g);
  }
  if (kind === 'yaml') return names(start, /^\s*(?:-\s+)*["']?([\w$][\w$ ./-]*?)["']?\s*:(?=\s|$)/gm);
  if (kind === 'env' || ASSIGNMENT.test(start)) {
    return names(start, /^\s*(?:export\s+)?([A-Za-z_][\w.-]*)\s*=/gm);
  }
  // A JSON string, escaped JSON or half of either: a line of it could show a value.
  if (/^["']/.test(start) && (kind === 'json' || start.includes('\\"'))) return null;
  const body = kind === 'markdown' ? start.replace(FRONT_MATTER, '') : start;
  for (const line of body.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) continue;
    const assigned = ASSIGNMENT.exec(line);
    const name = assigned ? assigned[1] : clean(kind === 'markdown' || /^#+\s/.test(line) ? withoutMarks(line) : line);
    if (HAS_WORD.test(name)) return shorten(name);
  }
  return null;
}

/** The first names `pattern` finds, each once. */
function names(text, pattern) {
  const found = new Set();
  for (const [, ...groups] of text.matchAll(pattern)) {
    const name = clean(groups.find(Boolean) ?? '');
    if (HAS_WORD.test(name)) found.add(name);
    if (found.size === KEYS) break;
  }
  return found.size ? shorten([...found].join(', ')) : null;
}

/** A line of Markdown as it reads. */
function withoutMarks(line) {
  return line
    .replace(/^\s*(?:#{1,6}\s+|>\s*|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)+/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|`|~~/g, '');
}

const clean = (text) => text.replace(/[\s\p{Cc}]+/gu, ' ').trim();

function shorten(name) {
  const letters = [...name];
  return letters.length > MAX ? `${letters.slice(0, MAX - 1).join('').trimEnd()}…` : name;
}
