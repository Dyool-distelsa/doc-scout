/** Tools for plain text and logs, one line at a time. */

const collator = new Intl.Collator(undefined, { numeric: true });

/** Apply `change` to the lines of `text`, keeping a final line break in place. */
function onLines(text, change) {
  const end = text.endsWith('\n') ? '\n' : '';
  const body = end ? text.slice(0, -1) : text;
  return change(body.split('\n')).join('\n') + end;
}

/** Sort lines as people do: `item 2` before `item 10`. */
export const sortLines = (text) => onLines(text, (lines) => lines.sort(collator.compare));

/** Keep the first of each repeated line, in order. */
export const uniqueLines = (text) => onLines(text, (lines) => [...new Set(lines)]);

export const removeBlankLines = (text) => onLines(text, (lines) => lines.filter((line) => line.trim() !== ''));

export const trimLineEnds = (text) => onLines(text, (lines) => lines.map((line) => line.trimEnd()));

/**
 * Lines that contain `query`, ignoring case, or that match it when it is
 * written as `/regex/flags`. A leading `!` keeps the lines that do not.
 * @param {string} text
 * @param {string} query
 * @param {number} limit most lines returned; all are counted
 * @returns {{ total: number, lines: Array<{ line: number, text: string }> }} `line` is 1-based
 * @throws {SyntaxError} on an invalid regular expression
 */
export function filterLines(text, query, limit = Infinity) {
  const negate = query.startsWith('!') && query.length > 1;
  const wanted = negate ? query.slice(1) : query;
  const regex = /^\/(.+)\/([imsu]*)$/.exec(wanted);
  // A literal goes through a regex too: lowercasing each line is slower.
  const pattern = regex
    ? new RegExp(regex[1], regex[2])
    : new RegExp(wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const found = [];
  let total = 0;
  text.split(/\r\n|\r|\n/).forEach((line, index) => {
    if (pattern.test(line) === negate) return;
    total += 1;
    if (found.length < limit) found.push({ line: index + 1, text: line });
  });
  return { total, lines: found };
}
