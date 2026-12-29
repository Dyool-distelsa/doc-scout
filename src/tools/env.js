/**
 * Reading of `.env` files, shared by the editor's checks, the panels, the
 * status bar and the tools of envTools.js.
 */

import { t } from '../i18n.js';

const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][\w.-]*)\s*=\s*(.*)$/;

/** Index of the first unescaped `quote` in `text` from `from` on, or -1. */
function closingQuote(text, quote, from) {
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === '\\' && quote === '"') i += 1;
    else if (text[i] === quote) return i;
  }
  return -1;
}

const ESCAPES = { n: '\n', r: '\r', '"': '"' };

/** What a program reads from the text inside of `quote`s. */
function unquote(text, quote) {
  return quote === '"' ? text.replace(/\\([nr"])/g, (_all, ch) => ESCAPES[ch]) : text;
}

/**
 * @typedef {{ line: number, severity: 'error'|'warning', message: string }} EnvProblem
 * @param {string} text
 * @returns {{ entries: Array<{ key: string, value: string, line: number, endLine: number, column: number }>,
 *   problems: EnvProblem[] }} lines are 1-based; `column` is the 0-based one where the value starts
 */
export function parseEnv(text) {
  const lines = String(text ?? '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const entries = [];
  const problems = [];
  const seen = new Map();
  for (let i = 0; i < lines.length; i += 1) {
    const line = i + 1;
    if (/^\s*(#|$)/.test(lines[i])) continue;
    const match = ASSIGNMENT.exec(lines[i]);
    if (!match) {
      problems.push({ line, severity: 'error', message: t('Expected NAME=value') });
      continue;
    }
    const [, key, value] = match;
    const entry = { key, value: '', line, endLine: line, column: lines[i].length - value.length };
    entries.push(entry);
    if (seen.has(key)) {
      problems.push({ line, severity: 'warning', message: t('{0} is already set on line {1}', key, seen.get(key)) });
    } else {
      seen.set(key, line);
    }
    const quote = value[0];
    if (!['"', "'", '`'].includes(quote)) {
      entry.value = value.replace(/(^|\s+)#.*$/, '').trimEnd();
      continue;
    }
    // A quoted value may span lines, such as a private key.
    let end = i;
    let close = closingQuote(value, quote, 1);
    const parts = [close === -1 ? value.slice(1) : value.slice(1, close)];
    while (close === -1 && end + 1 < lines.length) {
      end += 1;
      close = closingQuote(lines[end], quote, 0);
      parts.push(close === -1 ? lines[end] : lines[end].slice(0, close));
    }
    if (close === -1) {
      problems.push({ line, severity: 'error', message: t('The value of {0} is missing its closing {1}', key, quote) });
      entry.value = value;
      continue;
    }
    entry.value = unquote(parts.join('\n'), quote);
    entry.endLine = end + 1;
    i = end;
  }
  return { entries, problems };
}
