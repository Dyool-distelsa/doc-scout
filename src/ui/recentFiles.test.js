import { expect, it, vi } from 'vitest';
import { createRecentFiles, MAX_RECENT_FILES } from './recentFiles.js';

function memory(saved) {
  const map = new Map(saved === undefined ? [] : [['json-scout.recent-files', saved]]);
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}
const setup = (storage = memory()) => {
  const onChange = vi.fn();
  return { storage, recent: createRecentFiles(storage, onChange), list: () => onChange.mock.lastCall[0] };
};

it('keeps the newest first, each once, and remembers them', () => {
  const { storage, recent, list } = setup();
  for (const path of ['C:\\a.json', 'C:\\b.md', 'c:/A.json']) recent.add(path);
  expect(list()).toEqual(['c:/A.json', 'C:\\b.md']);
  expect(setup(storage).list()).toEqual(['c:/A.json', 'C:\\b.md']);
  recent.remove('C:\\a.json');
  expect(list()).toEqual(['C:\\b.md']);
  recent.rename((path) => path.replace('b.md', 'z.md'));
  expect(list()).toEqual(['C:\\z.md']);
  recent.clear();
  expect(setup(storage).list()).toEqual([]);
});

it('has a limit', () => {
  const { recent, list } = setup();
  for (let i = 0; i < 50; i += 1) recent.add(`C:\\${i}.json`);
  expect(list()).toHaveLength(MAX_RECENT_FILES);
  expect(list()[0]).toBe('C:\\49.json');
});

it('survives a broken or missing store', () => {
  expect(setup(memory('{oops')).list()).toEqual([]);
  expect(setup(memory('[1,"C:\\\\a.json",null]')).list()).toEqual(['C:\\a.json']);
  const { recent, list } = setup(null);
  recent.add('C:\\a.json');
  expect(list()).toEqual(['C:\\a.json']);
});
