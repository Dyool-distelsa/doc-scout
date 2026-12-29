import { DiffPatcher } from 'jsondiffpatch';

const patcher = new DiffPatcher();

/** The library knows no BigInt (a long number, see exactJson.js) and would find no change. */
function bigIntDiffFilter(context) {
  if (typeof context.left !== 'bigint' || typeof context.right !== 'bigint' || context.left === context.right) return;
  context.setResult([context.left, context.right]).exit();
}
bigIntDiffFilter.filterName = 'bigint';
patcher.processor.pipe('diff').before('trivial', bigIntDiffFilter);

/** Above this many pairs of elements the library's exact comparison freezes the app. */
const MAX_ELEMENT_PAIRS = 1_000_000;

const isObject = (value) => value !== null && typeof value === 'object';

/**
 * Long lists whose differences are far apart: elements that appear once on
 * each side line them up, and the rest counts as removed and added.
 */
function longArrayDiffFilter(context) {
  const { left, right } = context;
  if (!Array.isArray(left) || !Array.isArray(right)) return;
  // As the library does, objects are the same element when their place is.
  const same = (i, j) => left[i] === right[j] || (i === j && isObject(left[i]) && isObject(right[j]));
  let start = 0;
  let endLeft = left.length;
  let endRight = right.length;
  while (start < endLeft && start < endRight && same(start, start)) start += 1;
  while (endLeft > start && endRight > start && same(endLeft - 1, endRight - 1)) {
    endLeft -= 1;
    endRight -= 1;
  }
  if ((endLeft - start) * (endRight - start) <= MAX_ELEMENT_PAIRS) return;

  const pairs = commonElements(left, right, start, endLeft, endRight);
  for (let i = 0; i < start; i += 1) pairs.set(i, i);
  for (let i = endLeft; i < left.length; i += 1) pairs.set(i, i - endLeft + endRight);
  const delta = { _t: 'a' };
  const kept = new Set(pairs.values());
  left.forEach((value, i) => {
    if (!pairs.has(i)) {
      delta[`_${i}`] = [value, 0, 0];
      return;
    }
    const inner = isObject(value) ? diffJson(value, right[pairs.get(i)]) : undefined;
    if (inner !== undefined) delta[pairs.get(i)] = inner;
  });
  right.forEach((value, j) => {
    if (!kept.has(j)) delta[j] = [value];
  });
  context.setResult(delta).exit();
}
longArrayDiffFilter.filterName = 'longArrays';
patcher.processor.pipe('diff').before('arrays', longArrayDiffFilter);

/**
 * The longest run of pairs that keeps the order of both lists.
 * @returns {Map<number, number>} index on the left to index on the right
 */
function commonElements(left, right, start, endLeft, endRight) {
  /** Value to its index, or -1 when repeated. */
  const places = (list, end) => {
    const found = new Map();
    for (let i = start; i < end; i += 1) if (!isObject(list[i])) found.set(list[i], found.has(list[i]) ? -1 : i);
    return found;
  };
  const inLeft = places(left, endLeft);
  const inRight = places(right, endRight);
  /** The last pair of the best run of each length. */
  const tails = [];
  for (let i = start; i < endLeft; i += 1) {
    const byPlace = isObject(left[i]) && i < endRight && isObject(right[i]);
    const j = byPlace ? i : inLeft.get(left[i]) === i ? (inRight.get(left[i]) ?? -1) : -1;
    if (j === -1) continue;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (tails[middle].j < j) low = middle + 1;
      else high = middle;
    }
    tails[low] = { i, j, previous: tails[low - 1] };
  }
  const pairs = new Map();
  for (let pair = tails.at(-1); pair; pair = pair.previous) pairs.set(pair.i, pair.j);
  return pairs;
}

/**
 * Compute a structural jsondiffpatch delta between two already-parsed
 * JSON values.
 * @param {*} left
 * @param {*} right
 * @returns {object|undefined} a jsondiffpatch delta, or undefined if equal
 */
export function diffJson(left, right) {
  return patcher.diff(left, right);
}

function describeNode(delta, path, changes = []) {
  if (delta === undefined) return changes;

  if (Array.isArray(delta)) {
    if (delta.length === 1) {
      changes.push({ path, kind: 'added', newValue: delta[0] });
    } else if (delta.length === 2) {
      changes.push({ path, kind: 'modified', oldValue: delta[0], newValue: delta[1] });
    } else if (delta.length === 3) {
      if (delta[2] === 0) {
        changes.push({ path, kind: 'removed', oldValue: delta[0] });
      } else if (delta[2] === 2) {
        changes.push({ path, kind: 'modified', oldValue: undefined, newValue: delta[0] });
      } else if (delta[2] === 3) {
        changes.push({ path, kind: 'moved', toIndex: delta[1] });
      }
    }
    return changes;
  }

  if (delta && typeof delta === 'object') {
    if (delta._t === 'a') {
      for (const key of Object.keys(delta)) {
        if (key === '_t') continue;
        const isRemovalOrMove = key.startsWith('_');
        const index = isRemovalOrMove ? key.slice(1) : key;
        const childPath = `${path}[${index}]`;
        describeNode(delta[key], childPath, changes);
      }
      return changes;
    }

    for (const key of Object.keys(delta)) {
      const childPath = path ? `${path}.${key}` : key;
      describeNode(delta[key], childPath, changes);
    }
    return changes;
  }

  return changes;
}

/**
 * Turn a jsondiffpatch delta into a flat, readable list of changes:
 * `{ path, kind: 'added'|'removed'|'modified'|'moved', oldValue?, newValue? }`.
 * @param {object|undefined} delta
 * @returns {Array<object>}
 */
export function describeDiff(delta) {
  return describeNode(delta, '$');
}
