import { describe, it, expect } from 'vitest';
import {
  defaultFileName,
  dialogFilters,
  guessKind,
  isSupportedPath,
  kindForFile,
  kindFromName,
  resolveMarkdownView,
  saveFilters,
  withKindExtension,
} from './docKind.js';

describe('kindFromName', () => {
  it('reads known extensions in any case', () => {
    expect(kindFromName('C:\\docs\\README.md')).toBe('markdown');
    expect(kindFromName('/notes/plan.MARKDOWN')).toBe('markdown');
    expect(kindFromName('a.json')).toBe('json');
    expect(kindFromName('deploy.YML')).toBe('yaml');
    expect(kindFromName('server.log')).toBe('text');
  });

  it('knows .env files and their variants, unless another extension says more', () => {
    for (const name of ['.env', 'C:\\app\\.env.local', '/app/.ENV.production', 'prod.env']) {
      expect(kindFromName(name), name).toBe('env');
    }
    expect(kindFromName('.env.json')).toBe('json');
    expect(kindFromName('C:\\.env.d\\readme')).toBeNull();
  });

  it('leaves the rest to the contents', () => {
    for (const name of ['notes.txt', 'Makefile', 'env', null]) expect(kindFromName(name)).toBeNull();
  });
});

describe('isSupportedPath', () => {
  it('accepts every kind of file, and nothing else', () => {
    expect(isSupportedPath('a.JSON')).toBe(true);
    expect(isSupportedPath('a.md')).toBe(true);
    expect(isSupportedPath('a.txt')).toBe(true);
    expect(isSupportedPath('.env.local')).toBe(true);
    expect(isSupportedPath('a.png')).toBe(false);
    expect(isSupportedPath('md')).toBe(false);
  });
});

describe('guessKind', () => {
  it('keeps anything that could be JSON as JSON', () => {
    expect(guessKind('')).toBe('json');
    expect(guessKind('  {"a": 1}')).toBe('json');
    expect(guessKind('[1, 2]')).toBe('json');
    for (const text of ['[', '["a"](', '"a"', '"a": 1, "b": 2', '-1.5e3', 'null', '// note\n{"a":1}', 'cb({"a":1})', '{a:1']) {
      expect(guessKind(text), text).toBe('json');
    }
  });

  it('spots Markdown that has no heading or list', () => {
    for (const text of [
      '[![CI](a.svg)](b)\n\ntext',
      '[docs](https://x.y) first',
      '[ref]: https://x.y',
      '<p align="center">x</p>',
      '| a | b |\n|---|---|',
      '---\ntitle: x\n---\ntext',
      'Some **bold** words',
    ]) {
      expect(guessKind(text), text).toBe('markdown');
    }
  });

  it('spots variables, also after comments', () => {
    expect(guessKind('A=1')).toBe('env');
    expect(guessKind('# Azure\nexport A=1\n\nB_URL=https://x.y?a=1')).toBe('env');
    expect(guessKind('A=1\nand then some prose')).toBe('text');
  });

  it('spots YAML, but not one line that looks like it', () => {
    expect(guessKind('# note\nname: x\nitems:\n  - 1\n  - 2')).toBe('yaml');
    expect(guessKind('---\nkind: A\n---\nkind: B')).toBe('yaml');
    expect(guessKind('- name: x\n  size: 1\nlast: 2')).toBe('yaml');
    expect(guessKind('Note: call back')).toBe('text');
  });

  it('reads anything else as plain text', () => {
    for (const text of ['plain words', '"Quoted" words', '2026 was fine']) expect(guessKind(text), text).toBe('text');
  });

  it('spots Markdown block syntax', () => {
    expect(guessKind('# Title\n\nBody')).toBe('markdown');
    expect(guessKind('Intro\n\n- one\n- two')).toBe('markdown');
    expect(guessKind('```js\nx\n```')).toBe('markdown');
  });
});

describe('kindForFile', () => {
  it('trusts a known extension and reads the contents otherwise', () => {
    expect(kindForFile('a.json', '# Title')).toBe('json');
    expect(kindForFile('a.md', '{"a":1}')).toBe('markdown');
    expect(kindForFile('notes.md.txt', '# Title')).toBe('markdown');
    expect(kindForFile('data.txt', '{"a":1}')).toBe('json');
  });
});

describe('defaultFileName and dialogFilters', () => {
  it('follow the document kind', () => {
    expect(defaultFileName('markdown')).toBe('untitled.md');
    expect(defaultFileName('json')).toBe('untitled.json');
    expect(defaultFileName('env')).toBe('.env');
    expect(dialogFilters('markdown')[1].name).toBe('Markdown');
    expect(dialogFilters('json')[1].name).toBe('JSON');
    expect(dialogFilters()[0].extensions).toEqual(['json', 'md', 'markdown', 'yaml', 'yml', 'env', 'txt', 'log']);
    expect(saveFilters('yaml')[0].extensions[0]).toBe('yaml');
    expect(saveFilters('env')).toEqual([]);
  });

  it('adds the extension of the kind only when it is missing', () => {
    expect(withKindExtension('plan', 'markdown')).toBe('plan.md');
    expect(withKindExtension('plan.markdown', 'markdown')).toBe('plan.markdown');
    expect(withKindExtension('data.Json', 'json')).toBe('data.Json');
    expect(withKindExtension('.env.local', 'env')).toBe('.env.local');
    expect(withKindExtension('notes.txt', 'text')).toBe('notes.txt');
  });
});

describe('resolveMarkdownView', () => {
  it('falls back to split for unknown values', () => {
    expect(resolveMarkdownView('preview')).toBe('preview');
    expect(resolveMarkdownView('raw')).toBe('raw');
    expect(resolveMarkdownView(null)).toBe('split');
    expect(resolveMarkdownView('nope')).toBe('split');
  });
});
