/** @typedef {'error'|'warn'|'info'|'debug'} LogLevel */

/** @type {Record<string, LogLevel>} */
const LEVELS = {
  fatal: 'error', critical: 'error', crit: 'error', severe: 'error', panic: 'error', emerg: 'error', alert: 'error',
  error: 'error', err: 'error',
  warning: 'warn', warn: 'warn',
  notice: 'info', information: 'info', info: 'info',
  debug: 'debug', trace: 'debug', verbose: 'debug',
  // pino and bunyan write numbers
  60: 'error', 50: 'error', 40: 'warn', 30: 'info', 20: 'debug', 10: 'debug',
};
const WORDS = Object.keys(LEVELS).filter((word) => /\D/.test(word)).join('|');

/** `level=error`, `"level":50`, `"severity": "WARNING"`. */
const KEYED = new RegExp(`\\b(?:level|lvl|levelname|severity)["']?\\s*[=:]\\s*["']?(${WORDS}|[1-6]0)\\b`, 'i');
/** `[error]`, in any case. */
const BRACKETED = new RegExp(`\\[\\s*(${WORDS})\\s*\\]`, 'i');
/** `error: ...` opening the line, as compilers write it. */
const LEADING = new RegExp(`^\\s*(${WORDS})(?=:)`, 'i');
/** A bare word only counts in capitals: "an error" is ordinary prose. */
const CAPITALS = new RegExp(`\\b(${WORDS.toUpperCase()})\\b`);

/**
 * The level a line of a log says it has, and where in the line it says so.
 * @param {string} line
 * @returns {{ level: LogLevel, from: number, to: number } | null}
 */
export function findLogLevel(line) {
  const keyed = KEYED.exec(line);
  const found = keyed ? [keyed] : [BRACKETED, LEADING, CAPITALS].map((pattern) => pattern.exec(line)).filter(Boolean);
  let first = null;
  for (const match of found) {
    const from = match.index + match[0].lastIndexOf(match[1]);
    if (!first || from < first.from) {
      first = { level: LEVELS[match[1].toLowerCase()], from, to: from + match[1].length };
    }
  }
  return first;
}
