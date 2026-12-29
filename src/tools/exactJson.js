import { stringEnd } from './jsonText.js';

/**
 * `JSON.parse` and `JSON.stringify` that keep whole numbers a JavaScript
 * number would round (order ids, Snowflake ids...): those become a BigInt.
 * Every other value is what the native functions give.
 */

/** A whole number, outside or inside a string, long enough to be rounded. */
const LONG_INTEGER = '(?<![\\w.+-])-?\\d{16,}(?=[\\s,}\\]]|$)';

/** Whether `text` may hold a whole number that needs a BigInt. */
export function mayHaveLongIntegers(text) {
  return new RegExp(LONG_INTEGER).test(text);
}

/** `text` as a number, or as a BigInt when a number would round it. */
export function toExactNumber(text) {
  const number = Number(text);
  return Number.isSafeInteger(number) || !/^-?\d+$/.test(text) ? number : BigInt(text);
}

export const isNumeric = (value) => typeof value === 'number' || typeof value === 'bigint';

/** Starts the strings that stand in for long numbers during a parse. */
const MARK = '\u0000long-integer:';
const MARK_JSON = '\\u0000long-integer:';

/** JSON text with its long numbers turned into marked strings, or null if it has none. */
function markLongIntegers(text) {
  const pattern = new RegExp(LONG_INTEGER, 'g');
  const parts = [];
  let copied = 0;
  let outside = 0; // everything before this index is outside of a string, or already skipped
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    let quote = text.indexOf('"', outside);
    while (quote !== -1 && quote < match.index) {
      outside = stringEnd(text, quote);
      quote = text.indexOf('"', outside);
    }
    if (outside > match.index) {
      pattern.lastIndex = outside;
      continue;
    }
    outside = pattern.lastIndex;
    if (Number.isSafeInteger(Number(match[0]))) continue;
    parts.push(text.slice(copied, match.index), `"${MARK_JSON}${match[0]}"`);
    copied = outside;
  }
  return parts.length === 0 ? null : parts.join('') + text.slice(copied);
}

/**
 * @param {string} text JSON without a BOM
 * @returns {*}
 * @throws {SyntaxError} if the text is not valid JSON
 */
export function parseJson(text) {
  if (!mayHaveLongIntegers(text)) return JSON.parse(text);
  const value = JSON.parse(text); // the marking below relies on valid JSON
  const marked = markLongIntegers(text);
  if (marked === null) return value;
  // A reviver could do this in one go, but is several times slower.
  const root = [JSON.parse(marked)];
  const pending = [root];
  while (pending.length > 0) {
    const node = pending.pop();
    for (const key of Object.keys(node)) {
      const child = node[key];
      if (typeof child === 'string') {
        if (child.startsWith(MARK)) node[key] = BigInt(child.slice(MARK.length));
      } else if (child !== null && typeof child === 'object') pending.push(child);
    }
  }
  return root[0];
}

function writeBigInt(_key, value) {
  if (typeof value !== 'bigint') return value;
  return JSON.rawJSON ? JSON.rawJSON(String(value)) : Number(value);
}

/**
 * @param {*} value
 * @param {string | number} [space]
 * @returns {string | undefined}
 */
export function stringifyJson(value, space) {
  try {
    return JSON.stringify(value, null, space);
  } catch {
    // Only a BigInt fails natively, and a replacer slows every other value.
    return JSON.stringify(value, writeBigInt, space);
  }
}
