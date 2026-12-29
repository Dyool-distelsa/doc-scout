import { t } from '../i18n.js';
import { parseDocument } from './parseDocument.js';
import { repairJson } from './repair.js';
import { sortKeysJson } from './sortKeys.js';
import { formatJson } from './format.js';

/**
 * The paste pipeline: validate, repair (only when needed), sort keys
 * recursively, then format with the given indent. Reuses the same tools the
 * toolbar buttons use, so results match clicking them one after another.
 *
 * Defined behaviour for edge cases:
 *  - empty / whitespace-only input is `ok: false` (there is nothing to process);
 *  - when the input was invalid and repair only "succeeds" by wrapping the
 *    text into a bare string or number (e.g. plain prose), that is not a
 *    real repair, so the result is `ok: false`;
 *  - on any failure the original text is returned untouched.
 * @param {string} text
 * @param {{ indent?: 2 | 4 | 'tab' }} [options]
 * @returns {{ ok: true, text: string, steps: Array<'repaired'|'sorted'|'formatted'> }
 *   | { ok: false, text: string, error: string }}
 */
export function processPastedJson(text, { indent = 2 } = {}) {
  const original = text ?? '';
  if (original.trim() === '') {
    return { ok: false, text: original, error: t('Nothing to process: the text is empty.') };
  }

  const steps = [];
  let source = original;
  let parsed = parseDocument(original);

  if (!parsed.valid) {
    let repairedText;
    try {
      repairedText = repairJson(original);
    } catch (err) {
      return { ok: false, text: original, error: err.message ?? String(err) };
    }
    parsed = parseDocument(repairedText);
    if (!parsed.valid || parsed.value === null || typeof parsed.value !== 'object') {
      return { ok: false, text: original, error: t('The text is not JSON and could not be repaired.') };
    }
    source = repairedText;
    steps.push('repaired');
  }

  const formatted = formatJson(sortKeysJson(source), { indent });
  steps.push('sorted', 'formatted');
  return { ok: true, text: formatted, steps };
}
