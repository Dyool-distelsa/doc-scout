import { t } from '../i18n.js';
import { parseEnv } from './env.js';
import { flattenObject } from './convert.js';
import { parseJson, stringifyJson } from './exactJson.js';
import { stripBOM } from './jsonUtils.js';

/** Entries of `text`, refusing one whose lines cannot all be understood. */
function readEntries(text) {
  const { entries, problems } = parseEnv(text);
  const error = problems.find((problem) => problem.severity === 'error');
  if (error) throw new Error(t('Line {0}: {1}', error.line, error.message));
  return entries;
}

/** Name to value; a repeated name keeps its last value, as when it is loaded. */
const toMap = (entries) => new Map(entries.map(({ key, value }) => [key, value]));

/** @param {string} text @returns {string} a JSON object of strings */
export function envToJson(text) {
  return JSON.stringify(Object.fromEntries(toMap(readEntries(text))), null, 2);
}

/** `value` as written after `NAME=`, quoted only when it has to be. */
function writeValue(key, value) {
  if (value === '' || /^[^\s"'`#\\$]+$/.test(value)) return value;
  // Single quotes are literal: nothing in them is expanded or unescaped.
  if (!/['\r\n]/.test(value)) return `'${value}'`;
  if (!/["\\]/.test(value)) return `"${value.replace(/\r/g, '\\r').replace(/\n/g, '\\n')}"`;
  if (!value.includes('`')) return `\`${value}\``;
  throw new Error(t('The value of {0} mixes quotes in a way that .env files cannot hold', key));
}

/**
 * JSON object to `.env`. Nested names are joined with `__`, which .NET and
 * Docker read back as nesting.
 * @param {string} text
 * @returns {string}
 */
export function jsonToEnv(text) {
  const parsed = parseJson(stripBOM(text ?? ''));
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(t('Only a JSON object can become a .env file'));
  }
  const names = new Set();
  const lines = Object.entries(flattenObject(parsed, '__')).map(([path, value]) => {
    const name = path.replace(/[^\w.-]/g, '_').replace(/^(?=[^A-Za-z_])/, '_');
    if (names.has(name)) throw new Error(t('Two values would both be called {0}', name));
    names.add(name);
    const written = value === null ? '' : typeof value === 'string' ? value : stringifyJson(value);
    return `${name}=${writeValue(name, written)}`;
  });
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`;
}

/**
 * How two `.env` files differ, by variable instead of by line.
 * @returns {Array<{ key: string, kind: 'removed'|'added'|'changed', left?: string, right?: string }>}
 *   'removed' is only in `leftText` and 'added' only in `rightText`; sorted by kind, then name
 */
export function compareEnv(leftText, rightText) {
  const left = toMap(parseEnv(leftText).entries);
  const right = toMap(parseEnv(rightText).entries);
  const rows = { added: [], removed: [], changed: [] };
  for (const [key, value] of right) if (!left.has(key)) rows.added.push({ key, kind: 'added', right: value });
  for (const [key, value] of left) {
    if (!right.has(key)) rows.removed.push({ key, kind: 'removed', left: value });
    else if (right.get(key) !== value) rows.changed.push({ key, kind: 'changed', left: value, right: right.get(key) });
  }
  return Object.values(rows).flatMap((list) => list.sort((a, b) => (a.key < b.key ? -1 : 1)));
}

/**
 * Sort variables by name inside each group (groups are separated by blank
 * lines). A comment moves with the variable below it, except the ones that
 * open a group, which are its title.
 * @param {string} text
 * @returns {string}
 * @throws {Error} when a variable would end up above one it uses, as many
 *   programs read the file from top to bottom
 */
export function sortEnv(text) {
  const entries = new Map(readEntries(text).map((entry) => [entry.line, entry]));
  const lines = text.split(/\r\n|\r|\n/);
  const out = [];
  let title = [];
  let items = [];
  let comments = [];
  const flush = () => {
    // One variable alone has nothing to be told apart from: order is the same.
    const before = new Map(items.map((item, index) => [item.key, index]));
    const uses = items.map((item) => [...item.own.matchAll(/\$\{?([A-Za-z_]\w*)/g)].map((match) => match[1]));
    items.forEach((item, index) => {
      const moved = uses[index].find((name) => before.get(name) < index && name > item.key);
      if (moved) throw new Error(t('Not sorted: {0} uses {1}, which would end up below it.', item.key, moved));
    });
    items.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    out.push(...title, ...items.flatMap((item) => item.lines), ...comments);
    title = [];
    items = [];
    comments = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const entry = entries.get(i + 1);
    if (entry) {
      const own = lines.slice(i, entry.endLine);
      if (items.length === 0) title = comments;
      items.push({ key: entry.key, own: own.join('\n'), lines: items.length === 0 ? own : [...comments, ...own] });
      comments = [];
      i = entry.endLine - 1;
    } else if (lines[i].trim() === '') {
      flush();
      out.push(lines[i]);
    } else {
      comments.push(lines[i]);
    }
  }
  flush();
  return out.join('\n');
}
