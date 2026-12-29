import YAML from 'yaml';
import { t } from '../i18n.js';
import { parseJson, stringifyJson } from './exactJson.js';
import { stripBOM } from './jsonUtils.js';
import { yamlValue } from './yamlDocument.js';

/**
 * Convert JSON text to a YAML document.
 * @param {string} text
 * @param {{ indent?: number }} [options]
 * @returns {string}
 */
export function jsonToYaml(text, options = {}) {
  const cleaned = stripBOM(text ?? '');
  const parsed = parseJson(cleaned);
  return YAML.stringify(parsed, { indent: options.indent ?? 2 });
}

/**
 * Convert a YAML document to JSON text.
 * @param {string} text
 * @param {{ indent?: 2 | 4 | 'tab' }} [options]
 * @returns {string}
 */
export function yamlToJson(text, options = {}) {
  const { indent = 2 } = options;
  const space = indent === 'tab' ? '\t' : indent;
  return stringifyJson(yamlValue(stripBOM(text ?? '')), space);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Two paths can end up with one name: `{ "a.b": 1, "a": { "b": 2 } }`. */
function put(out, name, value) {
  if (Object.hasOwn(out, name)) throw new Error(t('Two values would both be called {0}', name));
  out[name] = value;
}

function flattenValue(value, prefix, out, separator) {
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0) {
      if (prefix !== '') put(out, prefix, '');
      return;
    }
    for (const key of keys) {
      flattenValue(value[key], prefix ? `${prefix}${separator}${key}` : key, out, separator);
    }
    return;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      if (prefix !== '') put(out, prefix, '');
      return;
    }
    value.forEach((item, index) => {
      flattenValue(item, prefix ? `${prefix}${separator}${index}` : String(index), out, separator);
    });
    return;
  }
  put(out, prefix, value);
}

/**
 * Flatten a nested object into a single-level object using dot notation
 * for nested keys and array indices, e.g. `{ a: { b: 1 } }` becomes
 * `{ "a.b": 1 }`.
 * @param {object} obj
 * @param {string} [separator] put between the names of each level
 * @returns {Record<string, *>}
 */
export function flattenObject(obj, separator = '.') {
  const out = {};
  flattenValue(obj, '', out, separator);
  return out;
}

function csvEscape(value) {
  if (value === undefined || value === null) return '';
  const str = typeof value === 'string' ? value : stringifyJson(value);
  if (/["\r\n,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Convert JSON text to CSV. A top-level array of objects becomes one row
 * per element; a single top-level object becomes a single-row CSV.
 * Nested objects/arrays are flattened with dot notation.
 * @param {string} text
 * @returns {string} CSV text using CRLF line endings
 */
export function jsonToCsv(text) {
  const cleaned = stripBOM(text ?? '');
  const parsed = parseJson(cleaned);
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  const flatRows = rows.map((row) => flattenObject(isPlainObject(row) ? row : { value: row }));

  const headerSet = new Set();
  flatRows.forEach((row) => Object.keys(row).forEach((key) => headerSet.add(key)));
  const headers = [...headerSet];

  const lines = [headers.map(csvEscape).join(',')];
  flatRows.forEach((row) => {
    lines.push(headers.map((header) => csvEscape(row[header])).join(','));
  });

  return lines.join('\r\n');
}
