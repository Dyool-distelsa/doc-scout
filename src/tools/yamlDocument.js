import { t } from '../i18n.js';
import { LineCounter, isMap, isScalar, isSeq, parseAllDocuments } from 'yaml';
import { mayHaveLongIntegers, stringifyJson } from './exactJson.js';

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

/**
 * The value YAML text stands for, for the tools that work on JSON values.
 * Several documents become an array of them.
 * @param {string} text
 * @returns {*}
 * @throws {Error} on a syntax error, or an alias that is unknown or expands without end
 */
export function yamlValue(text) {
  // `merge` reads `<<: *defaults`, as Docker Compose and CI files expect.
  const documents = parseAllDocuments(text, { merge: true, intAsBigInt: mayHaveLongIntegers(text) });
  for (const { errors } of documents) if (errors.length > 0) throw errors[0];
  const values = documents.map((document) => {
    try {
      return document.toJS();
    } catch (err) {
      // The library raises a ReferenceError that quotes the alias. It is a
      // mistake in the document, so it must not pass for a fault of the app.
      throw new Error(err.message);
    }
  });
  return values.length > 1 ? values : (values[0] ?? null);
}

/**
 * Even out indentation and spacing. Comments, key order, anchors, tags and
 * the spelling of every value (`012`, `1.0`, quotes) stay as they are.
 * @param {string} text
 * @returns {string}
 * @throws {Error} on a syntax error
 */
export function formatYaml(text) {
  const before = stringifyJson(yamlValue(text));
  // In the failsafe schema every scalar is text, so none is written anew.
  const documents = parseAllDocuments(text, { schema: 'failsafe' });
  if (documents.length === 0) return text;
  const formatted = documents.map((document) => document.toString({ lineWidth: 0 })).join('');
  if (stringifyJson(yamlValue(formatted)) !== before) {
    throw new Error(t('Not formatted: the result would not mean the same. The document was left as it was.'));
  }
  return formatted;
}
