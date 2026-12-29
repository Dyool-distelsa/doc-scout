// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createErrorLog, isUnexpected } from './errorLog.js';

const flush = () => new Promise((resolve) => setTimeout(resolve));
function setup(write = vi.fn(async () => {})) {
  const log = createErrorLog({ write, describe: () => 'v1 | json, 9 characters', now: () => new Date(0) });
  return { log, write };
}

describe('createErrorLog', () => {
  it('writes when, the build, what was being done and where it failed, once per error', async () => {
    const { log, write } = setup();
    const err = new TypeError("Cannot read properties of undefined (reading 'length')");
    log.record('sortKeys', err);
    log.record('sortKeys', err);
    await flush();
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toBe(
      `1970-01-01T00:00:00.000Z | v1 | json, 9 characters | sortKeys\n${err.stack}`
    );
  });

  it('is never another failure when it cannot write', async () => {
    const { log } = setup(() => {
      throw new Error('disk full');
    });
    expect(() => log.record('minify', new TypeError('x'))).not.toThrow();
    await flush();
  });

  it('stops after 50 different errors', async () => {
    const { log, write } = setup();
    for (let i = 0; i < 60; i += 1) log.record('a', `error ${i}`);
    await flush();
    expect(write).toHaveBeenCalledTimes(50);
  });

  it('logs uncaught errors, without a message that may quote the document', async () => {
    const { log, write } = setup();
    const target = new EventTarget();
    log.watch(target);
    target.dispatchEvent(Object.assign(new Event('error'), { error: new TypeError('broken') }));
    target.dispatchEvent(Object.assign(new Event('error'), { error: null }));
    target.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new SyntaxError('"secret" is not valid') }));
    await flush();
    const entries = write.mock.calls.map(([entry]) => entry);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toContain('TypeError: broken');
    expect(entries[1]).toContain('SyntaxError (message left out)');
    expect(entries.join()).not.toContain('secret');
  });
});

it('tells a fault of the app from invalid text', () => {
  expect(isUnexpected(new TypeError('x'))).toBe(true);
  expect(isUnexpected(new SyntaxError('x'))).toBe(false);
  expect(isUnexpected(new Error('x'))).toBe(false);
});
