import { describe, it, expect } from 'vitest';
import { sortKeysJson } from './sortKeys.js';

describe('sortKeysJson', () => {
  it('sorts keys at every level and keeps the order of arrays', () => {
    expect(sortKeysJson('{ "z": {"d": 1, "a": 2}, "a": [{"y": 1, "x": 2}, 3, 1] }')).toBe(
      '{"a":[{"x":2,"y":1},3,1],"z":{"a":2,"d":1}}'
    );
  });

  it('leaves scalars and empty containers as they are', () => {
    for (const text of ['42', '"hello"', 'true', 'null', '{}', '[]']) expect(sortKeysJson(text)).toBe(text);
  });

  it('orders by the decoded key, like Array.prototype.sort', () => {
    expect(sortKeysJson('{"é":1,"z":2,"\\u0061":3,"10":4,"9":5}')).toBe('{"10":4,"9":5,"\\u0061":3,"z":2,"é":1}');
  });

  it('keeps numbers, escapes, duplicate keys and __proto__', () => {
    expect(sortKeysJson('{"n":12345678901234567890,"k":1.0,"k":"\\/","__proto__":{"b":1,"a":-0}}')).toBe(
      '{"__proto__":{"a":-0,"b":1},"k":1.0,"k":"\\/","n":12345678901234567890}'
    );
  });

  it('throws on malformed input', () => {
    expect(() => sortKeysJson('{"a":}')).toThrow();
  });
});
