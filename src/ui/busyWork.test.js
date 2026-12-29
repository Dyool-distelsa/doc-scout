import { describe, expect, it, vi } from 'vitest';
import { createBusyWork, LARGE_TEXT_CHARS } from './busyWork.js';

function setup() {
  const log = [];
  let painted;
  const overlay = {
    show: (name, step) => log.push(`show ${name} ${step}`),
    step: () => new Promise((resolve) => (painted = resolve)),
    hide: () => log.push('hide'),
  };
  return { log, busy: createBusyWork(overlay), paint: () => painted() };
}
const large = { length: LARGE_TEXT_CHARS, name: 'a.json', step: 'Minifying…' };

describe('createBusyWork', () => {
  it('runs work on a small text at once, without the animation', () => {
    const { log, busy } = setup();
    busy.run({ ...large, length: 10 }, () => log.push('work'));
    expect(log).toEqual(['work']);
  });

  it('shows the animation before the work on a large one, and ignores a second request', async () => {
    const { log, busy, paint } = setup();
    const done = busy.run(large, () => log.push('work'));
    const second = vi.fn();
    busy.run(large, second);
    expect(log).toEqual(['show a.json Minifying…']);
    expect(busy.isBusy()).toBe(true);
    paint();
    await done;
    expect(log).toEqual(['show a.json Minifying…', 'work', 'hide']);
    expect(second).not.toHaveBeenCalled();
    expect(busy.isBusy()).toBe(false);
  });

  it('takes the animation away when the work fails', async () => {
    const { log, busy, paint } = setup();
    const done = busy.run(large, () => {
      throw new Error('no');
    });
    paint();
    await expect(done).rejects.toThrow('no');
    expect(log.at(-1)).toBe('hide');
    expect(busy.isBusy()).toBe(false);
  });
});
