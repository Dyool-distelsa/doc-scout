import { checkedJson, scalarEnd, skipSpace, stringEnd } from './jsonText.js';

const byKey = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * Sort object keys alphabetically at every level of JSON text. Arrays keep
 * their order; numbers, strings and duplicate keys stay exactly as written.
 * @param {string} text - raw JSON text (may include a BOM or CRLF newlines)
 * @returns {string} minified JSON text
 * @throws {SyntaxError} if the input is not valid JSON
 */
export function sortKeysJson(text) {
  const source = checkedJson(text);
  let i = skipSpace(source, 0);

  /** The value at `i`, minified and sorted; leaves `i` on the next token. */
  function value() {
    const open = source[i];
    if (open !== '{' && open !== '[') {
      const start = i;
      i = scalarEnd(source, i);
      const scalar = source.slice(start, i);
      i = skipSpace(source, i);
      return scalar;
    }
    const isObject = open === '{';
    const close = isObject ? '}' : ']';
    const items = [];
    i = skipSpace(source, i + 1);
    while (source[i] !== close) {
      if (isObject) {
        const start = i;
        i = stringEnd(source, i);
        const written = source.slice(start, i);
        // Past the `:` between the key and its value.
        i = skipSpace(source, skipSpace(source, i) + 1);
        const key = written.includes('\\') ? JSON.parse(written) : written.slice(1, -1);
        items.push({ key, text: `${written}:${value()}` });
      } else {
        items.push(value());
      }
      if (source[i] === ',') i = skipSpace(source, i + 1);
    }
    i = skipSpace(source, i + 1);
    if (!isObject) return `[${items.join(',')}]`;
    // The sort is stable, so duplicate keys keep their relative order.
    return `{${items.sort(byKey).map((item) => item.text).join(',')}}`;
  }

  return value();
}
