import { describe, it, expect } from 'vitest';
import { parseEnv } from './env.js';

describe('parseEnv', () => {
  it('lists variables with their line, skipping comments and blanks', () => {
    const { entries, problems } = parseEnv('# note\r\nA=1\r\n\r\nexport B_2 = x=y # z\r\nC=\r\n');
    expect(entries).toEqual([{ key: 'A', line: 2 }, { key: 'B_2', line: 4 }, { key: 'C', line: 5 }]);
    expect(problems).toEqual([]);
  });

  it('reads quoted values that span lines as one variable', () => {
    const { entries, problems } = parseEnv('KEY="-----BEGIN\nnot a line = 1\nEND \\" still"\nB=\'it is\'\nC=don\'t');
    expect(entries.map((e) => e.key)).toEqual(['KEY', 'B', 'C']);
    expect(problems).toEqual([]);
  });

  it('reports lines that are not assignments, repeated names and unclosed quotes', () => {
    const { entries, problems } = parseEnv('A=1\noops\nA=2\nB="x\nC=3');
    expect(problems.map((p) => [p.line, p.severity])).toEqual([[2, 'error'], [3, 'warning'], [4, 'error']]);
    // An unclosed quote does not hide the rest of the file.
    expect(entries.map((e) => e.key)).toContain('C');
  });
});
