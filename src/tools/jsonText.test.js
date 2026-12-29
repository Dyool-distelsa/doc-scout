import { describe, it, expect } from 'vitest';
import { formatJson } from './format.js';
import { minifyJson } from './minify.js';
import { processPastedJson } from './pastePipeline.js';

const EXACT = '{"id":12345678901234567890,"v":1.0,"e":1e3,"z":-0,"k":1,"k":2,"s":"\\u00e9\\/ {[,:]} \\\\\\""}';

describe('JSON tools keep every value as written', () => {
  it('formats and minifies without rewriting scalars or dropping keys', () => {
    const formatted = formatJson(EXACT);
    expect(formatted).toContain('"id": 12345678901234567890,\n  "v": 1.0,\n  "e": 1e3,\n  "z": -0,\n  "k": 1,\n  "k": 2,');
    expect(minifyJson(formatted)).toBe(EXACT);
  });

  it('keeps large numbers when pasting, also when the text needed repair', () => {
    expect(processPastedJson('{"id":12345678901234567890}').text).toBe('{\n  "id": 12345678901234567890\n}');
    expect(processPastedJson("{'id':12345678901234567890,}").text).toBe('{\n  "id": 12345678901234567890\n}');
  });

  it('lays documents out exactly as JSON.stringify does', () => {
    const value = { a: [], b: {}, c: [[], {}, [1, [2]], { d: null }], 'e "q" \\': '\n\t[{"x": 1}]', f: [true, 'á😀'] };
    for (const [indent, space] of [[2, 2], [4, 4], ['tab', '\t']]) {
      expect(formatJson(JSON.stringify(value, null, 3), { indent })).toBe(JSON.stringify(value, null, space));
    }
    expect(minifyJson(JSON.stringify(value, null, 3))).toBe(JSON.stringify(value));
    expect(formatJson(' "x" ')).toBe('"x"');
  });
});
