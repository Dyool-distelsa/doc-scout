import { describe, expect, it } from 'vitest';
import { compareMarks } from './compareMarks.js';

const only = (...lines) => lines.map((line) => ({ line, type: 'only' }));

describe('compareMarks', () => {
  it('marks nothing for equal texts', () => {
    expect(compareMarks('a\nb\n', 'a\nb\n', 'text')).toEqual({ left: [], right: [] });
  });

  it('marks lines that only one side has', () => {
    expect(compareMarks('a\nb\nc', 'a\nc\nnew', 'text')).toEqual({ left: only(2), right: only(3) });
  });

  it('marks a changed line on both sides, with the part that changed', () => {
    expect(compareMarks('x\nport is 3000 here', 'x\nport is 8080 here', 'text')).toEqual({
      left: [{ line: 2, type: 'changed', from: 8, to: 11 }],
      right: [{ line: 2, type: 'changed', from: 8, to: 11 }],
    });
  });

  it('gives no part to the side where nothing is left of it', () => {
    const { left, right } = compareMarks('hello world', 'hello big world', 'text');
    expect(left).toEqual([{ line: 1, type: 'changed' }]);
    expect(right).toEqual([{ line: 1, type: 'changed', from: 6, to: 10 }]);
  });

  it('does not cut a character made of two units', () => {
    const { left } = compareMarks('all good 😀 here', 'all good 😁 here', 'text');
    expect('all good 😀 here'.slice(left[0].from, left[0].to)).toBe('😀');
  });

  it('pairs the lines that look alike when one side has more', () => {
    const { left, right } = compareMarks('k\nname: ana maria', 'k\n# note\nname: ana lucia', 'text');
    expect(left.map((m) => [m.line, m.type])).toEqual([[2, 'changed']]);
    expect(right.map((m) => [m.line, m.type])).toEqual([[2, 'only'], [3, 'changed']]);
  });

  describe('JSON', () => {
    it('ignores indentation and the comma a new last line brings', () => {
      const { left, right } = compareMarks('{\n  "a": 1\n}', '{\n    "a": 1,\n    "b": 2\n}', 'json');
      expect(left).toEqual([]);
      expect(right).toEqual(only(3));
    });

    it('pairs lines by their key however different the values are', () => {
      const { left, right } = compareMarks('{\n  "a": "one"\n}', '{\n  "a": [12345678]\n}', 'json');
      expect(left[0]).toMatchObject({ line: 2, type: 'changed' });
      expect(right[0]).toMatchObject({ line: 2, type: 'changed' });
    });

    it('marks nothing when no line is shared, as a minified copy', () => {
      expect(compareMarks('{"a":1,"b":2}', '{\n  "a": 1,\n  "b": 2\n}', 'json')).toEqual({ left: [], right: [] });
    });
  });

  it('compares .env files by variable, whatever their order', () => {
    const { left, right } = compareMarks('# c\nA=1\nPORT=3000\nDEBUG=1', 'PORT=8080\nREGION=gt\nA="1"', 'env');
    expect(left).toEqual([{ line: 3, type: 'changed', from: 5, to: 8 }, { line: 4, type: 'only' }]);
    expect(right).toEqual([{ line: 1, type: 'changed', from: 5, to: 8 }, { line: 2, type: 'only' }]);
  });

  it('marks only what changed in a large file, and soon', () => {
    const big = Array.from({ length: 100_000 }, (_, i) => `line number ${i}`);
    const other = big.slice();
    other[10] = 'line number ten';
    other.splice(50_000, 0, 'inserted');
    other[99_000] = 'something else';
    const start = performance.now();
    const { left, right } = compareMarks(big.join('\n'), other.join('\n'), 'text');
    expect(performance.now() - start).toBeLessThan(2000);
    expect(left.map((m) => m.line)).toEqual([11, 99_000]);
    expect(right.map((m) => m.line)).toEqual([11, 50_001, 99_001]);
  });
});
