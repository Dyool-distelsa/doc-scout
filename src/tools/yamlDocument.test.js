import { describe, it, expect } from 'vitest';
import { YAML_CHECK_LIMIT, inspectYaml } from './yamlDocument.js';

describe('inspectYaml', () => {
  it('outlines the keys of every document, three levels deep', () => {
    const { error, outline } = inspectYaml('a:\n  b:\n    c:\n      d: 1\n---\nlist:\n  - name: x\n');
    expect(error).toBeNull();
    expect(outline.map((o) => [o.level, o.text, o.line])).toEqual([
      [1, 'a', 1], [2, 'b', 2], [3, 'c', 3], [1, 'list', 6], [2, 'name', 7],
    ]);
  });

  it('locates the first error', () => {
    const { error } = inspectYaml('a: 1\nb: [1, 2\nc: 3\n');
    expect(error.line).toBeGreaterThanOrEqual(2);
    expect(error.message).not.toBe('');
    expect(inspectYaml('a: 1\na: 2\n').error.line).toBe(2);
  });

  it('accepts empty text, custom tags and aliases', () => {
    for (const text of ['', '# only a comment\n', 'a: !Ref Name\n', 'a: &x 1\nb: *x\n']) {
      expect(inspectYaml(text).error, text).toBeNull();
    }
  });

  it('leaves a very large text unchecked', () => {
    expect(inspectYaml('a: [\n'.padEnd(YAML_CHECK_LIMIT + 1))).toEqual({ error: null, outline: [], checked: false });
  });
});
