import { parseEnv } from '../tools/env.js';
import { compareEnv } from '../tools/envTools.js';
import { editScript, splitLines } from './unifiedDiff.js';

/**
 * Which lines to colour in the two editors of Diff mode.
 * @typedef {{ line: number, type: 'only'|'changed', from?: number, to?: number }} CompareMark
 *   `line` is 1-based; 'only' is a line the other side lacks, and `from`/`to`
 *   the columns of a 'changed' one that differ, when there are any.
 */

/** Above this many pairs, looking for the most alike lines is too costly. */
const MAX_PAIRS = 10_000;

/** The key a line of JSON or YAML starts with. */
const KEY = /^\s*(?:- )?("(?:[^"\\]|\\.)*"|[\w.-]+)\s*:/;

/** What counts of a line: neither indentation nor the comma after the last value matter in JSON. */
const jsonLine = (line) => {
  const text = line.trim();
  return text.endsWith(',') ? text.slice(0, -1) : text;
};

const isHighSurrogate = (code) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code) => code >= 0xdc00 && code <= 0xdfff;

/** How much two texts share at each end. */
function sharedEnds(a, b) {
  const most = Math.min(a.length, b.length);
  let start = 0;
  while (start < most && a[start] === b[start]) start++;
  if (start > 0 && isHighSurrogate(a.charCodeAt(start - 1))) start--;
  let end = 0;
  while (end < most - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  if (end > 0 && isLowSurrogate(a.charCodeAt(a.length - end))) end--;
  return { start, end };
}

/** Marks of a line that changed, from the part of each side that matters. */
function changedMarks(a, b) {
  const { start, end } = sharedEnds(a.text, b.text);
  const mark = ({ line, text, column }) => {
    const [from, to] = [column + start, column + text.length - end];
    return from < to ? { line, type: 'changed', from, to } : { line, type: 'changed' };
  };
  return [mark(a), mark(b)];
}

function alike(a, b, keyed) {
  if (keyed) {
    const key = KEY.exec(a)?.[1];
    if (key && key === KEY.exec(b)?.[1]) return true;
  }
  const [x, y] = [a.trim(), b.trim()];
  const { start, end } = sharedEnds(x, y);
  return start + end >= 0.4 * Math.max(x.length, y.length, 1);
}

function envMarks(leftText, rightText) {
  const kinds = new Map(compareEnv(leftText, rightText).map(({ key, kind }) => [key, kind]));
  const sides = [leftText, rightText].map((text) => {
    const lines = splitLines(text);
    return parseEnv(text).entries.map((entry) => ({
      ...entry,
      text: (lines[entry.line - 1] ?? '').slice(entry.column),
    }));
  });
  // As programs do, the last value of a repeated variable is the one compared.
  const last = sides.map((entries) => new Map(entries.map((entry) => [entry.key, entry])));
  const [left, right] = sides.map((entries, side) =>
    entries.flatMap((entry) => {
      const kind = kinds.get(entry.key);
      if (!kind) return [];
      const { key, line, endLine } = entry;
      const other = last[1 - side].get(key);
      if (kind === 'changed' && line === endLine && other.line === other.endLine) return [changedMarks(entry, other)[0]];
      const type = kind === 'changed' ? 'changed' : 'only';
      return Array.from({ length: endLine - line + 1 }, (_, i) => ({ line: line + i, type }));
    })
  );
  return { left, right };
}

/**
 * @param {string} leftText
 * @param {string} rightText
 * @param {import('./docKind.js').DocKind} kind of both documents
 * @returns {{ left: CompareMark[], right: CompareMark[] }}
 */
export function compareMarks(leftText, rightText, kind) {
  if (kind === 'env') return envMarks(leftText, rightText);
  const a = splitLines(leftText);
  const b = splitLines(rightText);
  const json = kind === 'json';
  const ops = json ? editScript(a.map(jsonLine), b.map(jsonLine)) : editScript(a, b);
  const left = [];
  const right = [];
  // The same data written another way (minified, say): colouring it all tells nothing.
  if (json && !ops.some((op) => op.type === ' ')) return { left, right };

  const part = (lines, line) => {
    const text = json ? jsonLine(lines[line - 1]) : lines[line - 1];
    return { line, text, column: json ? lines[line - 1].search(/\S|$/) : 0 };
  };
  let [lineA, lineB] = [1, 1];
  for (let at = 0; at < ops.length; ) {
    if (ops[at].type === ' ') {
      at++;
      lineA++;
      lineB++;
      continue;
    }
    const [startA, startB] = [lineA, lineB];
    for (; at < ops.length && ops[at].type !== ' '; at++) ops[at].type === '-' ? lineA++ : lineB++;
    const search = (lineA - startA) * (lineB - startB) <= MAX_PAIRS;
    let next = startB;
    for (let i = startA; i < lineA; i++) {
      let j = search ? next : startB + (i - startA);
      const end = search ? lineB : Math.min(j + 1, lineB);
      while (j < end && !alike(a[i - 1], b[j - 1], json || kind === 'yaml')) j++;
      if (j >= end) {
        left.push({ line: i, type: 'only' });
        continue;
      }
      for (; next < j; next++) right.push({ line: next, type: 'only' });
      const [markA, markB] = changedMarks(part(a, i), part(b, j));
      left.push(markA);
      right.push(markB);
      next = j + 1;
    }
    for (; next < lineB; next++) right.push({ line: next, type: 'only' });
  }
  return { left, right };
}
