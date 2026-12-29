import { checkedJson, layoutJson } from './jsonText.js';

/**
 * Re-indent JSON text. Numbers, strings and keys stay exactly as written.
 * @param {string} text - raw JSON text (may include a BOM or CRLF newlines)
 * @param {{ indent?: 2 | 4 | 'tab' }} [options]
 * @returns {string} formatted JSON text
 * @throws {SyntaxError} if the input is not valid JSON
 */
export function formatJson(text, options = {}) {
  const { indent = 2 } = options;
  return layoutJson(checkedJson(text), indent === 'tab' ? '\t' : ' '.repeat(indent));
}
