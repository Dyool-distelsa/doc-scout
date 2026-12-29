import { stripBOM } from './jsonUtils.js';

/**
 * Rewrites the layout of JSON text while keeping every number, string and key
 * exactly as written. Going through `JSON.parse` + `JSON.stringify` instead
 * would round large integers, turn `1.0` into `1` and drop duplicate keys.
 */

/**
 * The text without a BOM, once the native parser has accepted it: the
 * functions below rely on that and do no syntax checks of their own.
 * @param {string} text
 * @returns {string}
 * @throws {SyntaxError} if the input is not valid JSON
 */
export function checkedJson(text) {
  const cleaned = stripBOM(text);
  JSON.parse(cleaned);
  return cleaned;
}

/** Characters turned into text at once; `apply` cannot take many more. */
const BLOCK = 16384;

const NEWLINE = 10;
const SPACE = 32;
const QUOTE = 34;
const BACKSLASH = 92;
const COMMA = 44;
const COLON = 58;
const OPEN_BRACKET = 91;
const CLOSE_BRACKET = 93;
const OPEN_BRACE = 123;
const CLOSE_BRACE = 125;

/** Index just past the string that opens at `start`. */
export function stringEnd(text, start) {
  let end = text.indexOf('"', start + 1);
  for (;;) {
    let slashes = 0;
    while (text.charCodeAt(end - 1 - slashes) === BACKSLASH) slashes += 1;
    if (slashes % 2 === 0) return end + 1;
    end = text.indexOf('"', end + 1);
  }
}

/** Index just past the string, number or literal that starts at `start`. */
export function scalarEnd(text, start) {
  if (text.charCodeAt(start) === QUOTE) return stringEnd(text, start);
  let end = start + 1;
  // Numbers and literals end at whitespace, `,`, `]` or `}`.
  for (; end < text.length; end += 1) {
    const code = text.charCodeAt(end);
    if (code <= 32 || code === COMMA || code === CLOSE_BRACKET || code === CLOSE_BRACE) break;
  }
  return end;
}

/** Index of the first non-whitespace character from `i` on. */
export function skipSpace(text, i) {
  while (text.charCodeAt(i) <= 32) i += 1;
  return i;
}

/**
 * Lay out valid JSON text, the way `JSON.stringify` does.
 * @param {string} text valid JSON (see `checkedJson`)
 * @param {string} unit one level of indentation (a single repeated character); empty for no whitespace at all
 * @returns {string}
 */
export function layoutJson(text, unit) {
  const compact = unit === '';
  const unitCode = unit.charCodeAt(0);
  // Characters are copied into a buffer and turned into text a block at a
  // time: concatenating token by token is several times slower on a large
  // document.
  const buffer = new Uint16Array(BLOCK);
  const parts = [];
  let used = 0;
  let depth = 0;

  function put(code) {
    if (used === BLOCK) {
      parts.push(String.fromCharCode.apply(null, buffer));
      used = 0;
    }
    buffer[used] = code;
    used += 1;
  }
  function breakLine() {
    if (compact) return;
    put(NEWLINE);
    for (let n = depth * unit.length; n > 0; n -= 1) put(unitCode);
  }

  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= SPACE) continue;
    if (code === QUOTE) {
      put(code);
      for (;;) {
        i += 1;
        const inner = text.charCodeAt(i);
        put(inner);
        if (inner === QUOTE) break;
        if (inner === BACKSLASH) {
          i += 1;
          put(text.charCodeAt(i));
        }
      }
    } else if (code === OPEN_BRACE || code === OPEN_BRACKET) {
      put(code);
      const next = skipSpace(text, i + 1);
      const after = text.charCodeAt(next);
      if (after === CLOSE_BRACE || after === CLOSE_BRACKET) {
        put(after);
        i = next;
      } else {
        depth += 1;
        breakLine();
      }
    } else if (code === CLOSE_BRACE || code === CLOSE_BRACKET) {
      depth -= 1;
      breakLine();
      put(code);
    } else {
      put(code);
      if (code === COMMA) breakLine();
      else if (code === COLON && !compact) put(SPACE);
    }
  }
  parts.push(String.fromCharCode.apply(null, buffer.subarray(0, used)));
  return parts.join('');
}
