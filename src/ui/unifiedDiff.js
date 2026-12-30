/**
 * A line diff in the shape `git diff` prints: hunks of removed and added lines
 * with a few unchanged lines of context around them.
 */

/** Above this many cells (old × new changed lines) the LCS table is too costly. */
const MAX_LCS_CELLS = 4_000_000;

/** Large texts are aligned only while they differ in at most this many lines. */
const MAX_EDITS = 1500;

/** @param {string} text */
export function splitLines(text) {
  if (text === '') return [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * The edit script between two line lists: common prefix and suffix are kept
 * as context, the middle is aligned with a longest common subsequence.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {{ type: ' '|'-'|'+', text: string }[]}
 */
export function editScript(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const ops = a.slice(0, start).map((text) => ({ type: ' ', text }));
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const n = midA.length;
  const m = midB.length;

  if (n * m > MAX_LCS_CELLS) {
    const script = sparseScript(midA, midB) ?? [
      ...midA.map((text) => ({ type: '-', text })),
      ...midB.map((text) => ({ type: '+', text })),
    ];
    for (const op of script) ops.push(op);
  } else {
    // lcs[i][j]: length of the LCS of midA[i..] and midB[j..].
    const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = midA[i] === midB[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && midA[i] === midB[j]) {
        ops.push({ type: ' ', text: midA[i++] });
        j++;
      } else if (i < n && (j === m || lcs[i + 1][j] >= lcs[i][j + 1])) {
        // On a tie the removal goes first, as git prints them.
        ops.push({ type: '-', text: midA[i++] });
      } else {
        ops.push({ type: '+', text: midB[j++] });
      }
    }
  }
  for (const text of a.slice(endA)) ops.push({ type: ' ', text });
  return ops;
}

/**
 * Myers' greedy alignment: its cost grows with the differences, not with the
 * size, so it is the one for large texts that are mostly the same.
 * @returns {{ type: ' '|'-'|'+', text: string }[]|null} null when they differ too much
 */
function sparseScript(a, b) {
  const most = Math.min(MAX_EDITS, a.length + b.length);
  // furthest[k + most + 1]: how far into `a` the best path on diagonal k gets.
  const furthest = new Int32Array(2 * most + 3);
  const steps = [];
  for (let edits = 0; edits <= most; edits++) {
    steps.push(furthest.slice(most + 1 - edits - 1, most + 1 + edits + 2));
    for (let k = -edits; k <= edits; k += 2) {
      const at = k + most + 1;
      const down = k === -edits || (k !== edits && furthest[at - 1] < furthest[at + 1]);
      let i = down ? furthest[at + 1] : furthest[at - 1] + 1;
      let j = i - k;
      while (i < a.length && j < b.length && a[i] === b[j]) {
        i++;
        j++;
      }
      furthest[at] = i;
      if (i >= a.length && j >= b.length) return walkBack(steps, a, b);
    }
  }
  return null;
}

/** The script of the path that `steps` (one row per edit) recorded. */
function walkBack(steps, a, b) {
  const ops = [];
  let i = a.length;
  let j = b.length;
  for (let edits = steps.length - 1; edits >= 0; edits--) {
    const row = steps[edits];
    const before = (k) => row[k + edits + 1];
    const k = i - j;
    const down = k === -edits || (k !== edits && before(k - 1) < before(k + 1));
    const fromI = edits === 0 ? 0 : down ? before(k + 1) : before(k - 1);
    const fromJ = edits === 0 ? 0 : fromI - (down ? k + 1 : k - 1);
    const startI = edits === 0 || down ? fromI : fromI + 1;
    while (i > startI) {
      ops.push({ type: ' ', text: a[--i] });
      j--;
    }
    if (edits === 0) break;
    ops.push(down ? { type: '+', text: b[fromJ] } : { type: '-', text: a[fromI] });
    i = fromI;
    j = fromJ;
  }
  return ops.reverse();
}

/**
 * @typedef {{ type: ' '|'-'|'+', text: string, oldLine: number|null, newLine: number|null }} DiffLine
 * @typedef {{ oldStart: number, oldCount: number, newStart: number, newCount: number, lines: DiffLine[] }} Hunk
 */

/**
 * @param {string} oldText
 * @param {string} newText
 * @param {{ context?: number }} [options]
 * @returns {{ hunks: Hunk[], added: number, removed: number }}
 */
export function unifiedDiff(oldText, newText, { context = 3 } = {}) {
  const ops = editScript(splitLines(oldText), splitLines(newText));
  let oldLine = 1;
  let newLine = 1;
  const lines = ops.map(({ type, text }) => ({
    type,
    text,
    oldLine: type === '+' ? null : oldLine++,
    newLine: type === '-' ? null : newLine++,
  }));

  const hunks = [];
  let added = 0;
  let removed = 0;
  let index = 0;
  while (index < lines.length) {
    if (lines[index].type === ' ') {
      index++;
      continue;
    }
    const from = Math.max(0, index - context);
    // Extend over changes until a run of more than 2×context unchanged lines.
    let to = index;
    let last = index;
    while (to < lines.length) {
      if (lines[to].type !== ' ') last = to;
      else if (to - last > 2 * context) break;
      to++;
    }
    const end = Math.min(lines.length, last + context + 1);
    const slice = lines.slice(from, end);
    for (const line of slice) {
      if (line.type === '+') added++;
      if (line.type === '-') removed++;
    }
    const oldCount = slice.filter((l) => l.type !== '+').length;
    const newCount = slice.filter((l) => l.type !== '-').length;
    const firstOld = slice.find((l) => l.oldLine !== null)?.oldLine ?? oldLineBefore(lines, from);
    const firstNew = slice.find((l) => l.newLine !== null)?.newLine ?? newLineBefore(lines, from);
    hunks.push({
      oldStart: oldCount === 0 ? firstOld - 1 : firstOld,
      oldCount,
      newStart: newCount === 0 ? firstNew - 1 : firstNew,
      newCount,
      lines: slice,
    });
    index = end;
  }
  return { hunks, added, removed };
}

function oldLineBefore(lines, index) {
  for (let i = index - 1; i >= 0; i--) if (lines[i].oldLine !== null) return lines[i].oldLine + 1;
  return 1;
}

function newLineBefore(lines, index) {
  for (let i = index - 1; i >= 0; i--) if (lines[i].newLine !== null) return lines[i].newLine + 1;
  return 1;
}

/** @param {Hunk} hunk */
export function hunkHeader(hunk) {
  const range = (start, count) => (count === 1 ? `${start}` : `${start},${count}`);
  return `@@ -${range(hunk.oldStart, hunk.oldCount)} +${range(hunk.newStart, hunk.newCount)} @@`;
}
