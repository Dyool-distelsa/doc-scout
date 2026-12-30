import { describe, expect, it } from 'vitest';
import { findLogLevel } from './logLevels.js';

const found = (line) => {
  const hit = findLogLevel(line);
  return hit && [hit.level, line.slice(hit.from, hit.to)];
};

describe('findLogLevel', () => {
  it.each([
    ['2026-01-02 10:00:00 ERROR could not connect', 'error', 'ERROR'],
    ['2026-01-02 10:00:00 WARN  slow query', 'warn', 'WARN'],
    ['WARNING: disk almost full', 'warn', 'WARNING'],
    ['10:00 INFO started', 'info', 'INFO'],
    ['10:00 DEBUG payload', 'debug', 'DEBUG'],
    ['2026/01/02 [error] 12#12: upstream timed out', 'error', 'error'],
    ['ts=1 level=warn msg="x"', 'warn', 'warn'],
    ['{"level":50,"msg":"failed"}', 'error', '50'],
    ['{"level":"info","msg":"ERROR count is 0"}', 'info', 'info'],
    ['error: expected `;`', 'error', 'error'],
    ['npm ERR! code 1', 'error', 'ERR'],
  ])('%s', (line, level, word) => expect(found(line)).toEqual([level, word]));

  it('goes by the first level of the line', () => {
    expect(found('10:00 INFO retrying after ERROR')).toEqual(['info', 'INFO']);
  });

  it.each(['', 'there was an error in the report', 'level: high', 'INFORMATION_SCHEMA', 'ERRORS', 'warn me tomorrow'])(
    'leaves prose alone: %s',
    (line) => expect(findLogLevel(line)).toBeNull()
  );
});
