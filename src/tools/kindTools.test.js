import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';
import { compareEnv, envToJson, jsonToEnv, sortEnv } from './envTools.js';
import { formatTables, headingAnchors, linkFromPaste, tableFromCells, taskBoxes, updateContents } from './markdownEdit.js';
import { filterLines, removeBlankLines, sortLines, trimLineEnds, uniqueLines } from './textLines.js';
import { formatYaml, yamlValue } from './yamlDocument.js';
import { isUnexpected } from '../ui/errorLog.js';

describe('.env tools', () => {
  it('converts to JSON and back without changing a value', () => {
    const values = {
      PLAIN: 'https://x.y/a?b=c', EMPTY: '', SPACES: ' a b ', HASH: 'a #b', DOLLAR: 'p$ss', SINGLE: "it's",
      LINES: 'one\ntwo', BACK: 'C:\\new\\dir', QUOTES: '{"a":1}', BOTH: 'a"b\'c',
    };
    const env = jsonToEnv(JSON.stringify(values));
    expect(JSON.parse(envToJson(env))).toEqual(values);
    expect(env).toContain("DOLLAR='p$ss'\n");
  });

  it('joins nested names with __ and keeps long numbers exact', () => {
    expect(jsonToEnv('{"Db":{"Port":5432,"Hosts":["a"]},"id":9007199254740993,"n":null,"my key":true}')).toBe(
      'Db__Port=5432\nDb__Hosts__0=a\nid=9007199254740993\nn=\nmy_key=true\n'
    );
    expect(() => jsonToEnv('[1]')).toThrow('JSON object');
    expect(() => jsonToEnv('{"a b":1,"a_b":2}')).toThrow('a_b');
  });

  it('refuses to convert or sort a file with broken lines', () => {
    expect(() => envToJson('A=1\noops')).toThrow('Line 2');
    expect(() => sortEnv('A="1\nB=2')).toThrow('Line 1');
  });

  it('compares by variable, whatever the order, quotes and comments', () => {
    const rows = compareEnv('# dev\nB=1\nA=x\nONLY=1\nSAME="v"', "SAME=v # c\nA=y\nNEW=2\nB='1'");
    expect(rows).toEqual([
      { key: 'NEW', kind: 'added', right: '2' },
      { key: 'ONLY', kind: 'removed', left: '1' },
      { key: 'A', kind: 'changed', left: 'x', right: 'y' },
    ]);
  });

  it('sorts inside each group, moving comments and long values along', () => {
    const text = '# Azure\nZ=1\n# about M\nM="a\nb"\nA=1\n\n# Other\nC=1\nexport B=2\n# end\n';
    const sorted = sortEnv(text);
    expect(sorted).toBe('# Azure\nA=1\n# about M\nM="a\nb"\nZ=1\n\n# Other\nexport B=2\nC=1\n# end\n');
    expect(sortEnv(sorted)).toBe(sorted);
    expect(parseEnv(sorted).entries).toHaveLength(5);
  });

  it('does not move a variable above one it uses', () => {
    expect(() => sortEnv('Z=1\nA=${Z}/x\n')).toThrow('A uses Z');
    expect(() => sortEnv('Z=1\nA=$Z\n')).toThrow('A uses Z');
    expect(sortEnv('C=2\nA=1\nB=${A}\n')).toBe('A=1\nB=${A}\nC=2\n');
    expect(sortEnv('Z=1\n\nB=${Z}\nA=1\n')).toBe('Z=1\n\nA=1\nB=${Z}\n');
  });

  it('keeps the winner of a repeated variable', () => {
    expect(sortEnv('B=1\nA=1\nA=2')).toBe('A=1\nA=2\nB=1');
  });
});

describe('YAML tools', () => {
  it('formats without touching values, comments, tags or anchors', () => {
    const text = '# top\na:   1.0   # c\nmode: 012\nhex: 0x1F\nid: 9007199254740993\nlist:\n- x\n-   y: "1"\nbase: &b {k: 1}\nref: *b\nt: !Ref Foo\n';
    expect(formatYaml(text)).toBe(
      '# top\na: 1.0 # c\nmode: 012\nhex: 0x1F\nid: 9007199254740993\nlist:\n  - x\n  - y: "1"\nbase: &b { k: 1 }\nref: *b\nt: !Ref Foo\n'
    );
  });

  it('reports an unknown alias as a mistake of the document, not of the app', () => {
    for (const run of [formatYaml, yamlValue]) {
      let error;
      try {
        run('password: *Hunter2\n');
      } catch (err) {
        error = err;
      }
      expect(error.message).toContain('alias');
      expect(isUnexpected(error)).toBe(false);
    }
  });

  it('formats several documents and leaves the empty one alone', () => {
    expect(formatYaml('a:   1\n---\nb:   2\n')).toBe('a: 1\n---\nb: 2\n');
    expect(formatYaml('# only a note\n')).toBe('# only a note\n');
    expect(() => formatYaml('a: [1')).toThrow();
  });

  it('gives values with merge keys, documents and long numbers', () => {
    expect(yamlValue('d: &d {x: 1}\ns:\n  <<: *d\n  y: 2\n').s).toEqual({ x: 1, y: 2 });
    expect(yamlValue('a: 1\n---\na: 2\n')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(yamlValue('id: 9007199254740993').id).toBe(9007199254740993n);
    expect(yamlValue('')).toBeNull();
  });
});

describe('Markdown tools', () => {
  it('writes the contents below the title and refreshes them in place', () => {
    const text = '# Title\n\nIntro\n\n## Uno: año\n### Sub `x`\n## Uno: año\n```\n## not me\n```\n';
    const once = updateContents(text);
    expect(once).toBe(
      '# Title\n\n<!-- toc -->\n\n- [Uno: año](#uno-año)\n  - [Sub x](#sub-x)\n- [Uno: año](#uno-año-1)\n\n<!-- /toc -->\n\nIntro\n\n## Uno: año\n### Sub `x`\n## Uno: año\n```\n## not me\n```\n'
    );
    expect(updateContents(once)).toBe(once);
    expect(updateContents(once.replace('### Sub `x`\n', ''))).not.toContain('sub-x');
    expect(() => updateContents('# Only a title')).toThrow('no headings');
    expect(updateContents('Title\n=====\ntext\n## A')).toContain('=====\n\n<!-- toc -->');
    expect(headingAnchors([{ text: 'A & B' }])).toEqual(['a--b']);
  });

  it('lines up tables, but not the ones inside code', () => {
    const table = 'a|b\n:-|-:\nlong cell|1\nx \\| y|22';
    const { text, tables } = formatTables(`${table}\n\n\`\`\`\n${table}\n\`\`\``);
    expect(tables).toBe(1);
    expect(text).toBe(`| a         |   b |\n| :-------- | --: |\n| long cell |   1 |\n| x \\| y    |  22 |\n\n\`\`\`\n${table}\n\`\`\``);
    expect(formatTables(text).text).toBe(text);
  });

  it('leaves a table alone when a row has too many cells, and text with pipes', () => {
    const odd = '| a | b |\n|---|---|\n| 1 | 2 | 3 |\nend';
    expect(formatTables(odd).text).toBe(odd);
    expect(formatTables('a | b\nc | d')).toEqual({ text: 'a | b\nc | d', tables: 0 });
  });

  it('turns spreadsheet cells into a table and nothing else', () => {
    expect(tableFromCells('Name\tQty\r\nA|B\t10\r\n')).toBe('| Name | Qty |\n| ---- | --- |\n| A\\|B | 10  |');
    for (const other of ['plain', 'a\tb', '\tcode\n\tmore', 'a\tb\nc']) expect(tableFromCells(other)).toBeNull();
  });

  it('links the selected text to a pasted address', () => {
    expect(linkFromPaste('docs', ' https://x.y/z ')).toBe('[docs](https://x.y/z)');
    expect(linkFromPaste('docs', 'https://x.y/a_(b)')).toBe('[docs](<https://x.y/a_(b)>)');
    for (const [sel, url] of [['', 'https://x.y'], ['a', 'not a url'], ['https://a.b', 'https://x.y'], ['a\nb', 'https://x.y']]) {
      expect(linkFromPaste(sel, url)).toBeNull();
    }
  });

  it('finds the box of each task', () => {
    const text = '- [ ] a\n  1. [x] b\n```\n- [ ] no\n```\n> * [X] c\n- [link](x)\n';
    expect(taskBoxes(text).map(({ offset, done }) => [text[offset], done])).toEqual([[' ', false], ['x', true], ['X', true]]);
  });
});

describe('text tools', () => {
  it('sorts, removes repeats and blanks, and trims, keeping the last line break', () => {
    expect(sortLines('item 10\nitem 2\n')).toBe('item 2\nitem 10\n');
    expect(uniqueLines('b\na\nb')).toBe('b\na');
    expect(removeBlankLines('a\n  \n\nb\n')).toBe('a\nb\n');
    expect(trimLineEnds('a  \n b\t')).toBe('a\n b');
  });

  it('filters by text, by regex and by what is not there', () => {
    const log = 'INFO up\nERROR a.b\ninfo ok\nerror aXb';
    const at = (query, limit) => filterLines(log, query, limit).lines.map((l) => l.line);
    expect(at('error')).toEqual([2, 4]);
    expect(at('a.b')).toEqual([2]);
    expect(at('/^error/')).toEqual([4]);
    expect(at('/a.b/i')).toEqual([2, 4]);
    expect(at('!info')).toEqual([2, 4]);
    expect(filterLines(log, 'error', 1)).toMatchObject({ total: 2, lines: [{ line: 2, text: 'ERROR a.b' }] });
    expect(() => filterLines(log, '/(/')).toThrow(SyntaxError);
  });
});
