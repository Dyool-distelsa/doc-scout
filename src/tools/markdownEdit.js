import { t } from '../i18n.js';
import { markdownOutline } from './markdown.js';

/** Edits to Markdown text: contents list, tables, links and task boxes. */

const TOC_START = '<!-- toc -->';
const TOC_END = '<!-- /toc -->';

/**
 * Anchors GitHub gives to headings, in order; a repeated one gets `-1`, `-2`...
 * @param {{ text: string }[]} headings
 * @returns {string[]}
 */
export function headingAnchors(headings) {
  const used = new Map();
  return headings.map(({ text }) => {
    const base = text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  });
}

/**
 * Write the list of contents, or refresh the one a previous call wrote. A new
 * one goes below the title. The title itself (a single level 1 heading) and
 * headings below level 4 are left out.
 * @param {string} text
 * @returns {string}
 * @throws {Error} when there are no headings to list
 */
export function updateContents(text) {
  const headings = markdownOutline(text);
  const anchors = headingAnchors(headings);
  const titles = headings.filter((h) => h.level === 1);
  const title = titles.length === 1 ? titles[0] : null;
  const listed = headings.map((h, i) => ({ ...h, anchor: anchors[i] })).filter((h) => h.level <= 4 && h.line !== title?.line);
  if (listed.length === 0) throw new Error(t('There are no headings to list yet'));
  const top = Math.min(...listed.map((h) => h.level));
  const list = listed.map((h) => `${'  '.repeat(h.level - top)}- [${h.text.replace(/[[\]]/g, '\\$&')}](#${h.anchor})`);
  const block = [TOC_START, '', ...list, '', TOC_END].join('\n');

  const lines = text.split('\n');
  const fenced = fencedLines(lines);
  const from = lines.findIndex((line, i) => !fenced[i] && line.trim() === TOC_START);
  const to = lines.findIndex((line, i) => i > from && !fenced[i] && line.trim() === TOC_END);
  if (from !== -1 && to !== -1) {
    lines.splice(from, to - from + 1, block);
    return lines.join('\n');
  }
  if (!title) return `${block}\n\n${text}`;
  // A title underlined with `===` takes one line more.
  const after = /^\s{0,3}#/.test(lines[title.line - 1]) ? title.line : title.line + 1;
  const rest = lines.slice(after);
  while (rest.length > 0 && rest[0].trim() === '') rest.shift();
  return [...lines.slice(0, after), '', block, '', ...rest].join('\n');
}

/** For each line, whether it belongs to a fenced code block. */
function fencedLines(lines) {
  let fence = null;
  return lines.map((line) => {
    const marker = /^\s*(?:>\s*)*(`{3,}|~{3,})/.exec(line)?.[1];
    if (!marker) return fence !== null;
    if (fence === null) fence = marker;
    else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
    return true;
  });
}

/** Cells of a table row, split at the pipes that are not escaped. */
function cells(row) {
  const parts = row.trim().replace(/^\|/, '').split(/(?<!\\)\|/);
  if (parts.length > 1 && parts[parts.length - 1].trim() === '') parts.pop();
  return parts.map((part) => part.trim());
}

const isDelimiter = (row) => /-/.test(row) && cells(row).every((cell) => /^:?-+:?$/.test(cell));
const width = (text) => [...text].length;

/** Aligned table lines. `aligns` holds the delimiter cells, such as `:--:`. */
function tableLines(rows, aligns) {
  const widths = aligns.map((_, c) => Math.max(3, ...rows.map((row) => width(row[c] ?? ''))));
  const write = (row) =>
    `| ${widths
      .map((size, c) => {
        const text = row[c] ?? '';
        const space = size - width(text);
        if (!aligns[c].endsWith(':')) return text + ' '.repeat(space);
        const left = aligns[c].startsWith(':') ? Math.floor(space / 2) : space;
        return ' '.repeat(left) + text + ' '.repeat(space - left);
      })
      .join(' | ')} |`;
  const rule = widths.map((size, c) => {
    const start = aligns[c].startsWith(':') ? ':' : '-';
    return start + '-'.repeat(size - 2) + (aligns[c].endsWith(':') ? ':' : '-');
  });
  return [write(rows[0]), `| ${rule.join(' | ')} |`, ...rows.slice(1).map(write)];
}

/**
 * Line up the columns of every table.
 * @param {string} text
 * @returns {{ text: string, tables: number }}
 */
export function formatTables(text) {
  const lines = text.split('\n');
  const fenced = fencedLines(lines);
  const out = [];
  let tables = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const next = lines[i + 1];
    const starts =
      !fenced[i] && /^ {0,3}\S/.test(lines[i]) && lines[i].includes('|') && next !== undefined && next.includes('|') &&
      isDelimiter(next) && cells(lines[i]).length === cells(next).length;
    if (!starts) {
      out.push(lines[i]);
      continue;
    }
    const aligns = cells(next);
    const rows = [cells(lines[i])];
    i += 2;
    while (i < lines.length && !fenced[i] && lines[i].includes('|') && lines[i].trim() !== '') {
      rows.push(cells(lines[i]));
      i += 1;
    }
    i -= 1;
    tables += 1;
    // A longer row has cells no reader shows; dropping them would lose text.
    if (rows.some((row) => row.length > aligns.length)) out.push(...lines.slice(i - rows.length, i + 1));
    else out.push(...tableLines(rows, aligns));
  }
  return { text: out.join('\n'), tables };
}

/**
 * Text copied from a spreadsheet (cells separated by tabs) as a table whose
 * first row is the header, or null when it is anything else.
 * @param {string} text
 * @returns {string|null}
 */
export function tableFromCells(text) {
  const rows = text.replace(/(\r\n|\r|\n)+$/, '').split(/\r\n|\r|\n/).map((row) => row.split('\t'));
  const columns = rows[0].length;
  // Indented code also has tabs, but not the same number on every line.
  if (rows.length < 2 || columns < 2 || rows.some((row) => row.length !== columns)) return null;
  if (rows.every((row) => row[0].trim() === '')) return null;
  const escaped = rows.map((row) => row.map((cell) => cell.trim().replace(/\|/g, '\\|')));
  return tableLines(escaped, escaped[0].map(() => '---')).join('\n');
}

/** `[selected](url)` when a web address is pasted over text, or null. */
export function linkFromPaste(selected, pasted) {
  const url = pasted.trim();
  if (!/^https?:\/\/\S+$/i.test(url) || selected.trim() === '' || /[\n[\]]/.test(selected)) return null;
  if (/^https?:\/\//i.test(selected.trim())) return null; // replacing one address by another
  return `[${selected}](${/[()]/.test(url) ? `<${url}>` : url})`;
}

const TASK = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(?=\]\s)/;

/**
 * Where the box of each task (`- [ ] text`) is.
 * @param {string} text
 * @returns {Array<{ offset: number, done: boolean }>} `offset` is the character between the brackets
 */
export function taskBoxes(text) {
  const lines = text.split('\n');
  const fenced = fencedLines(lines);
  const boxes = [];
  let start = 0;
  lines.forEach((line, i) => {
    const match = fenced[i] ? null : TASK.exec(line);
    if (match) boxes.push({ offset: start + match[1].length, done: match[2] !== ' ' });
    start += line.length + 1;
  });
  return boxes;
}
