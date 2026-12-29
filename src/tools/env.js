/**
 * Reading of `.env` files, shared by the editor's checks, the Outline and the
 * status bar. Values are never interpreted, only skipped over.
 */

const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][\w.-]*)\s*=\s*(.*)$/;

/** Whether `text` holds an unescaped `quote` from `from` on. */
function closes(text, quote, from) {
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === '\\' && quote === '"') i += 1;
    else if (text[i] === quote) return true;
  }
  return false;
}

/**
 * @typedef {{ line: number, severity: 'error'|'warning', message: string }} EnvProblem
 * @param {string} text
 * @returns {{ entries: Array<{ key: string, line: number }>, problems: EnvProblem[] }}
 *   lines are 1-based
 */
export function parseEnv(text) {
  const lines = String(text ?? '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const entries = [];
  const problems = [];
  const seen = new Map();
  for (let i = 0; i < lines.length; i += 1) {
    const line = i + 1;
    if (/^\s*(#|$)/.test(lines[i])) continue;
    const match = ASSIGNMENT.exec(lines[i]);
    if (!match) {
      problems.push({ line, severity: 'error', message: 'Expected NAME=value' });
      continue;
    }
    const [, key, value] = match;
    entries.push({ key, line });
    if (seen.has(key)) {
      problems.push({ line, severity: 'warning', message: `${key} is already set on line ${seen.get(key)}` });
    } else {
      seen.set(key, line);
    }
    const quote = value[0];
    if (!['"', "'", '`'].includes(quote) || closes(value, quote, 1)) continue;
    // A quoted value may span lines, such as a private key.
    let end = i + 1;
    while (end < lines.length && !closes(lines[end], quote, 0)) end += 1;
    if (end < lines.length) i = end;
    else problems.push({ line, severity: 'error', message: `The value of ${key} is missing its closing ${quote}` });
  }
  return { entries, problems };
}
