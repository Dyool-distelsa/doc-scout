import { describe, it, expect } from 'vitest';
import { parseEnv } from './env.js';

describe('parseEnv', () => {
  it('lists variables with their line, skipping comments and blanks', () => {
    const { entries, problems } = parseEnv('# note\r\nA=1\r\n\r\nexport B_2 = x=y # z\r\nC=\r\n');
    expect(entries.map((e) => [e.key, e.line, e.value])).toEqual([['A', 2, '1'], ['B_2', 4, 'x=y'], ['C', 5, '']]);
    expect(problems).toEqual([]);
  });

  it('reads quoted values that span lines as one variable', () => {
    const { entries, problems } = parseEnv('KEY="-----BEGIN\nnot a line = 1\nEND \\" still"\nB=\'it is\'\nC=don\'t');
    expect(entries.map((e) => [e.key, e.line, e.endLine, e.column])).toEqual([['KEY', 1, 3, 4], ['B', 4, 4, 2], ['C', 5, 5, 2]]);
    expect(entries.map((e) => e.value)).toEqual(['-----BEGIN\nnot a line = 1\nEND " still', 'it is', "don't"]);
    expect(problems).toEqual([]);
  });

  it('reports lines that are not assignments, repeated names and unclosed quotes', () => {
    const { entries, problems } = parseEnv('A=1\noops\nA=2\nB="x\nC=3');
    expect(problems.map((p) => [p.line, p.severity])).toEqual([[2, 'error'], [3, 'warning'], [4, 'error']]);
    // An unclosed quote does not hide the rest of the file.
    expect(entries.map((e) => e.key)).toContain('C');
  });
});
