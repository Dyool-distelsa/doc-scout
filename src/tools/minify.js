import { checkedJson, layoutJson } from './jsonText.js';

/**
 * Remove the whitespace between tokens of JSON text. Numbers, strings and
 * keys stay exactly as written.
 * @param {string} text - raw JSON text (may include a BOM or CRLF newlines)
 * @returns {string} minified JSON text
 * @throws {SyntaxError} if the input is not valid JSON
 */
export function minifyJson(text) {
  return layoutJson(checkedJson(text), '');
}
