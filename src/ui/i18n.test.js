import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAst } from 'vite';
import { resolveLanguage, t, translate, translateBackend } from '../i18n.js';
import { BACKEND_ES, ES } from '../i18n.es.js';

const root = new URL('../', import.meta.url);
const sources = ['main.js', ...['ui', 'tools'].flatMap((dir) => readdirSync(new URL(dir, root)).map((name) => `${dir}/${name}`))]
  .filter((name) => name.endsWith('.js') && !name.includes('.test.'));

/** Texts passed to `t`, with where they are; and every string of the sources. */
function scan() {
  const used = new Map();
  const strings = new Set();
  for (const name of sources) {
    const visit = (node, inT) => {
      if (Array.isArray(node)) return node.forEach((child) => visit(child, inT));
      if (!node || typeof node !== 'object') return;
      if (node.type === 'CallExpression' && node.callee.name === 't') {
        visit(node.arguments[0], true);
        return visit(node.arguments.slice(1), false);
      }
      if (node.type === 'CallExpression' && node.callee.name === 'translate') {
        return visit(node.arguments[1], true);
      }
      if (node.type === 'ConditionalExpression' && inT) return visit([node.consequent, node.alternate], true);
      if (node.type === 'Literal' && typeof node.value === 'string') {
        strings.add(node.value);
        if (inT) used.set(node.value, name);
      }
      for (const [key, value] of Object.entries(node)) if (key !== 'type') visit(value, false);
    };
    visit(parseAst(readFileSync(new URL(name, root), 'utf8')), false);
  }
  return { used, strings };
}

const holes = (text) => [...new Set(text.match(/\{\d+\}/g) ?? [])].sort();

describe('Spanish texts', () => {
  const { used, strings } = scan();
  const page = readFileSync(new URL('index.html', root), 'utf8');

  it('has one for every text the app shows through t', () => {
    expect([...used].filter(([text]) => !Object.hasOwn(ES, text))).toEqual([]);
  });

  it('has none left over', () => {
    const unused = Object.keys(ES).filter((text) => !strings.has(text) && !page.includes(`>${text}<`) && !page.includes(`"${text}"`));
    expect(unused).toEqual([]);
  });

  it('keeps the same blanks as the English text', () => {
    for (const [source, target] of [...Object.entries(ES), ...Object.entries(BACKEND_ES)]) {
      if (typeof target === 'string') expect(holes(target), source).toEqual(holes(source));
    }
  });

  it('has a translation of messages the Rust side really sends', () => {
    const rust = ['document', 'drafts', 'fs_ops', 'git_status', 'shell_integration', 'vault/az_cli', 'vault/domain']
      .map((name) => readFileSync(new URL(`../src-tauri/src/${name}.rs`, root), 'utf8'))
      .join('\n');
    for (const source of Object.keys(BACKEND_ES)) {
      const start = source.split(/\{\d+\}/).sort((a, b) => b.length - a.length)[0];
      expect(rust, source).toContain(start.split(').')[0]);
    }
  });
});

describe('translate', () => {
  it('fills the blanks in both languages', () => {
    expect(translate('en', 'Could not open {0}: {1}', 'a.json', 'x')).toBe('Could not open a.json: x');
    expect(translate('es', 'Could not open {0}: {1}', 'a.json', 'x')).toBe('No se pudo abrir a.json: x');
  });

  it('agrees with the number', () => {
    const files = '{0} {1} JSON file{2} in {3}?';
    expect(translate('es', files, 'Sort keys in', 1, '', 'src')).toBe('¿Ordenar las claves de 1 archivo JSON en src?');
    expect(translate('es', files, 'Formatear', 3, 's', 'src')).toBe('¿Formatear 3 archivos JSON en src?');
    expect(translate('es', '{0} · {1} {2}{3}', 'Texto', 2, 'word', 's')).toBe('Texto · 2 palabras');
  });

  it('translates backend messages, also inside another text', () => {
    const error = "Failed to read 'C:/a.json': File is 80 MB, which exceeds the 50 MB limit";
    const spanish = "No se pudo leer 'C:/a.json': El archivo pesa 80 MB y el límite es 50 MB";
    expect(translateBackend(error, 'es')).toBe(spanish);
    expect(translate('es', 'Could not open file: {0}', new Error(error))).toBe(`No se pudo abrir el archivo: ${spanish}`);
    expect(translateBackend('Something else', 'es')).toBe('Something else');
    expect(translateBackend(error, 'en')).toBe(error);
  });
});

describe('language', () => {
  it('follows the preference, and is English for the tests', () => {
    expect(resolveLanguage('es')).toBe('es');
    expect(resolveLanguage('en')).toBe('en');
    expect(t('Saved.')).toBe('Saved.');
  });
});
