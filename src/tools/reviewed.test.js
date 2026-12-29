// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { jsonToCsv } from './convert.js';
import { describeDiff, diffJson } from './diff.js';
import { jsonToEnv } from './envTools.js';
import { markdownOutline, renderMarkdown } from './markdown.js';
import { formatTables, updateContents } from './markdownEdit.js';
import { mongoFind } from './mongoQuery.js';
import { queryJson } from './query.js';
import { changeRows } from '../ui/vaultPush.js';

/** Defects found in the review before 1.0. */

const names = (text) => markdownOutline(text).map((heading) => heading.text);

describe('Markdown', () => {
  it('keeps a table inside its list', () => {
    const { text } = formatTables('1. Step\n\n   | a | b |\n   |---|---|\n   | 1 | 2 |');
    expect(text.split('\n').slice(2).every((line) => line.startsWith('   |'))).toBe(true);
  });

  it('leaves front matter at the top and out of the headings', () => {
    const text = '---\ntitle: Hello\n---\n\n## A';
    expect(names(text)).toEqual(['A']);
    expect(updateContents(text)).toBe('---\ntitle: Hello\n---\n\n<!-- toc -->\n\n- [A](#a)\n\n<!-- /toc -->\n\n## A');
    expect(renderMarkdown(text).match(/<h2/g)).toHaveLength(1);
    expect(names('---\n\nA\n\n---\n\n# B')).toEqual(['B']);
    expect(names('---\n# Part: one\n\n## Visible\n\n---')).toEqual(['Part: one', 'Visible']);
  });

  it('keeps underscores that are part of a name', () => {
    expect(names('## MAX_SIZE of _all_\n## `__init__`')).toEqual(['MAX_SIZE of all', '__init__']);
    expect(updateContents('## MAX_SIZE')).toContain('[MAX_SIZE](#max_size)');
  });

  it('takes triple backticks closed on the line as inline code', () => {
    expect(names('```npm install```\n\n## After')).toEqual(['After']);
    expect(names('```\n```js\n# no\n```\n# yes')).toEqual(['yes']);
    expect(names('> ```\n> code\n\n# After')).toEqual(['After']);
    expect(names('```md\n> ```\n# no\n```\n# yes')).toEqual(['yes']);
    expect(names('Example:\n\n    ```\n\n## Real')).toEqual(['Real']);
    expect(names('10. Step\n\n    ```\n# no\n    ```\n\n## Real')).toEqual(['Real']);
  });

  it('drops what would take the window elsewhere', () => {
    const html = renderMarkdown('<map name=m><area href="http://x" shape=default></map><form action="http://x"><button>b</button></form>');
    expect(html).not.toMatch(/area|form|http/);
  });

  it('lines up a very long table', () => {
    const { tables } = formatTables(`|a|b|\n|-|-|\n${'|1|2|\n'.repeat(150_000)}`);
    expect(tables).toBe(1);
  });
});

describe('JSON', () => {
  it('compares long lists of values quickly, finding the same changes', () => {
    const list = (from) => Array.from({ length: 8000 }, (_, i) => `v${from + i}`);
    const start = performance.now();
    expect(describeDiff(diffJson(list(0), list(8000)))).toHaveLength(16_000);
    expect(performance.now() - start).toBeLessThan(1500);

    const right = list(0);
    right.splice(7990, 1);
    right.splice(5, 0, 'new');
    expect(describeDiff(diffJson(list(0), right))).toEqual([
      { path: '$[5]', kind: 'added', newValue: 'new' },
      { path: '$[7990]', kind: 'removed', oldValue: 'v7990' },
    ]);
  });

  it('describes any number of changes', () => {
    const nested = (value) => ({ list: Object.fromEntries(Array.from({ length: 150_000 }, (_, i) => [`k${i}`, value])) });
    expect(describeDiff(diffJson(nested(1), nested(2)))).toHaveLength(150_000);
  });

  it('projects what MongoDB would', () => {
    const doc = [{ _id: 1, a: 2, items: [{ name: 'x', price: 1 }, { name: 'y', price: 2 }] }];
    const project = (projection) => mongoFind(doc, `{}, ${projection}`).results[0].value;
    expect(project('{_id: 1}')).toEqual({ _id: 1 });
    expect(project('{_id: 0}')).not.toHaveProperty('_id');
    expect(project('{"items.name": 1}')).toEqual({ _id: 1, items: [{ name: 'x' }, { name: 'y' }] });
    expect(project('{"items.price": 0}')).toEqual({ _id: 1, a: 2, items: [{ name: 'x' }, { name: 'y' }] });
  });

  it('refuses a conversion that would lose a value', () => {
    expect(() => jsonToEnv('{"a__b":1,"a":{"b":2}}')).toThrow('a__b');
    expect(() => jsonToCsv('[{"a.b":1,"a":{"b":2}}]')).toThrow('a.b');
  });

  it('queries a document that is a single empty value', () => {
    for (const value of [null, 0, false, '']) {
      expect(queryJson(value, 'a')).toEqual([]);
      expect(queryJson(value, '$')).toEqual([{ path: '$', value }]);
    }
  });
});

it('shows the change of a long secret', () => {
  for (const length of [200, 5000]) {
    const secret = (password) => `${'x'.repeat(length)};Password=${password}`;
    const [json] = changeRows('json', JSON.stringify({ c: secret('OLD') }), JSON.stringify({ c: secret('NEW') })).rows;
    expect([json.before.text, json.after.text]).toEqual([expect.stringContaining('OLD'), expect.stringContaining('NEW')]);
    const [removed, added] = changeRows('text', secret('OLD'), secret('NEW')).rows;
    expect([removed.before.text, added.after.text]).toEqual([expect.stringContaining('OLD'), expect.stringContaining('NEW')]);
  }
});
