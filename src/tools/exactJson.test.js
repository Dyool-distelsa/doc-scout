import { describe, expect, it } from 'vitest';
import { jsonToCsv, jsonToYaml, yamlToJson } from './convert.js';
import { describeDiff, diffJson } from './diff.js';
import { parseJson, stringifyJson } from './exactJson.js';
import { mongoFind } from './mongoQuery.js';
import { parseDocument } from './parseDocument.js';
import { queryJson } from './query.js';
import { computeStats } from './stats.js';
import { buildTree } from './tree.js';
import { diffRows } from '../ui/vaultPush.js';

const A = '9007199254740993';
const B = '9007199254740992';

describe('parseJson and stringifyJson', () => {
  it.each([
    `{"id":${A}}`,
    `[-${A},1,"x"]`,
    A,
    `{"a":{"b":[{"c":${A}${A}}]},"d":null}`,
    `{"__proto__":${A}}`,
    `{"a\\\\":${A},"b\\"":[${A}]}`,
  ])('keeps the digits of %s', (text) => {
    expect(stringifyJson(parseJson(text))).toBe(text);
  });

  it('leaves strings that look like long numbers alone', () => {
    const text = `{"a":"x: ${A}, y","b":" ${A}","c":"\\" ${A} ","d":${A}}`;
    expect(stringifyJson(parseJson(text))).toBe(text);
    expect(parseJson(`["see ${A}"]`)).toEqual([`see ${A}`]);
  });

  it('gives plain numbers for everything else', () => {
    const text = '[1,1.5,1e21,9007199254740991,0000000000000001.5]'.replace('0000000000000001.5', '-0');
    expect(parseJson(text)).toEqual(JSON.parse(text));
    expect(parseJson('[1234567890123456]')).toEqual([1234567890123456]);
  });

  it('rejects what JSON.parse rejects', () => {
    for (const text of [`{"a":${A}`, `[0${A}]`, `{"a:${A}}`, '']) expect(() => parseJson(text)).toThrow(SyntaxError);
  });

  it('survives very deep documents', () => {
    const deep = `${'['.repeat(5000)}${A}${']'.repeat(5000)}`;
    let value = parseJson(deep);
    while (Array.isArray(value)) [value] = value;
    expect(value).toBe(BigInt(A));
  });
});

describe('long numbers in the panels', () => {
  const text = `[{"id":${A}},{"id":${B}},{"id":5}]`;

  it('Tree and stats see a number', () => {
    const [first] = buildTree(parseDocument(text).value).children;
    expect(first.children[0]).toMatchObject({ type: 'number', value: BigInt(A) });
    expect(computeStats(text).typeHistogram.number).toBe(3);
  });

  it('Query tells neighbouring ids apart', () => {
    const data = parseJson(text);
    const ids = (expr) => stringifyJson(mongoFind(data, expr).results.map((r) => r.value.id));
    expect(ids(`{ id: ${A} }`)).toBe(`[${A}]`);
    expect(ids(`{ id: { $gt: ${B} } }`)).toBe(`[${A}]`);
    expect(ids(`{ id: { $lt: 10 } }`)).toBe('[5]');
    expect(ids(`{ id: { $in: [5, ${B}] } }`)).toBe(`[${B},5]`);
    expect(ids('{ id: { $type: "number" } }')).toBe(`[${A},${B},5]`);
    expect(ids('{}.sort({ id: 1 })')).toBe(`[5,${B},${A}]`);
    expect(stringifyJson(mongoFind(data, `{ id: ${A} }, { x: 0 }`).results[0].value)).toBe(`{"id":${A}}`);
    expect(stringifyJson(queryJson(data, 'id').map((m) => m.value))).toBe(`[${A},${B},5]`);
  });

  it('Diff reports ids that differ in the last digit', () => {
    const changes = (left, right) => describeDiff(diffJson(parseJson(left), parseJson(right)));
    expect(changes(`{"id":${A}}`, `{"id":${B}}`)).toEqual([
      { path: '$.id', kind: 'modified', oldValue: BigInt(A), newValue: BigInt(B) },
    ]);
    expect(changes(`{"id":${A}}`, `{ "id": ${A} }`)).toEqual([]);
    expect(changes(`{"id":${A}}`, '{"id":1}')).toHaveLength(1);
    expect(changes(`[1,${A}]`, `[${A}]`)).toEqual([{ path: '$[0]', kind: 'removed', oldValue: 1 }]);
  });

  it('the Vault push review shows them exactly', () => {
    const { rows } = diffRows(`{"id":${A}}`, `{"id":${B}}`);
    expect(rows[0].before.text).toBe(A);
    expect(rows[0].after.text).toBe(B);
  });

  it('Convert writes them exactly', () => {
    expect(jsonToYaml(`{"id":${A}}`)).toBe(`id: ${A}\n`);
    expect(yamlToJson(`id: ${A}\nn: 5\nf: 1.5\n`, { indent: 0 })).toBe(`{"id":${A},"n":5,"f":1.5}`);
    expect(jsonToCsv(text)).toBe(`id\r\n${A}\r\n${B}\r\n5`);
  });
});
