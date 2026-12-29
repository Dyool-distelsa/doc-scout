import { LineCounter, isMap, isScalar, isSeq, parseAllDocuments } from 'yaml';

/** Above this, checking on every pause in typing would be felt. */
export const YAML_CHECK_LIMIT = 1_000_000;
/** Key levels listed in the Outline. */
const OUTLINE_DEPTH = 3;

/**
 * @typedef {{ message: string, line: number, column: number }} YamlError
 * @typedef {{ error: YamlError|null, outline: Array<{ level: number, text: string, line: number }>,
 *   checked: boolean }} YamlReport
 */

/** The last text read: the editor's checks and the panels ask for the same one. */
let last = { text: null, report: null };

/**
 * First syntax error and key outline of YAML text (one or more documents).
 * Nothing is converted to values, so tags and aliases are left alone.
 * @param {string} text
 * @returns {YamlReport} `checked` is false for a text over the limit
 */
export function inspectYaml(text) {
  if (last.text !== text) last = { text, report: read(text) };
  return last.report;
}

function read(text) {
  if (text.length > YAML_CHECK_LIMIT) return { error: null, outline: [], checked: false };
  const lines = new LineCounter();
  const documents = parseAllDocuments(text, { lineCounter: lines, prettyErrors: false });
  const outline = [];
  let error = null;

  function collect(node, level) {
    if (isSeq(node)) {
      for (const item of node.items) collect(item, level);
    } else if (isMap(node)) {
      for (const { key, value } of node.items) {
        if (isScalar(key) && key.range) {
          outline.push({ level, text: String(key.value), line: lines.linePos(key.range[0]).line });
        }
        if (level < OUTLINE_DEPTH) collect(value, level + 1);
      }
    }
  }

  for (const document of documents) {
    if (!error && document.errors.length > 0) {
      const [{ message, pos }] = document.errors;
      const { line, col } = lines.linePos(pos[0]);
      error = { message, line, column: col };
    }
    collect(document.contents, 1);
  }
  return { error, outline, checked: true };
}
