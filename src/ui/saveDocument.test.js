import { describe, it, expect, vi } from 'vitest';
import { createSaver } from './saveDocument.js';
import { createFakeInvoke, settle } from './testing/fakeBackend.js';

const DISK = { stamp: '1', eol: 'crlf', bom: true, lossy: false };

function setup({ tab = {}, conflict = 'cancel', path = '/picked.json' } = {}) {
  const tabs = [{ id: 'a', path: '/a.json', title: 'a.json', dirty: true, disk: DISK, ...tab }];
  const texts = { a: 'text' };
  const docs = {
    active: () => tabs[0],
    tabs: () => tabs,
    textOf: (id) => texts[id] ?? '',
    markSaved: vi.fn((p, { id, disk }) => Object.assign(tabs.find((t) => t.id === id), { path: p, disk })),
    reload: vi.fn(),
  };
  const backend = createFakeInvoke();
  const askConflict = vi.fn(async () => conflict);
  const askPath = vi.fn(async () => path);
  const notify = vi.fn();
  const onSaved = vi.fn();
  const { save, exclusive } = createSaver({ docs, invoke: backend.invoke, askPath, askConflict, notify, onSaved });
  return { save, exclusive, docs, tabs, texts, backend, askConflict, askPath, notify, onSaved };
}

describe('createSaver', () => {
  it('saves in the format of the file, expecting the version that was opened', async () => {
    const { save, backend, docs, onSaved } = setup();
    const disk = { ...DISK, stamp: '2' };
    backend.on('save_document', disk);
    expect(await save()).toBe(true);
    expect(backend.calls).toEqual([
      {
        command: 'save_document',
        args: { path: '/a.json', contents: 'text', format: { eol: 'crlf', bom: true }, expected: '1' },
      },
    ]);
    expect(docs.markSaved).toHaveBeenCalledWith('/a.json', { id: 'a', text: 'text', disk });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('writes nothing more when a conflict is cancelled', async () => {
    const { save, backend, docs, askConflict } = setup();
    backend.on('save_document', null);
    expect(await save()).toBe(false);
    expect(askConflict).toHaveBeenCalledTimes(1);
    expect(backend.calls).toHaveLength(1);
    expect(docs.markSaved).not.toHaveBeenCalled();
  });

  it('overwrites a changed file only when asked to', async () => {
    const { save, backend } = setup({ conflict: 'overwrite' });
    backend.on('save_document', ({ expected }) => (expected === null ? { ...DISK, stamp: '9' } : null));
    expect(await save()).toBe(true);
    expect(backend.calls.map((c) => c.args.expected)).toEqual(['1', null]);
  });

  it('can load the version on disk instead', async () => {
    const { save, backend, docs } = setup({ conflict: 'reload' });
    const disk = { ...DISK, stamp: '5' };
    backend.on('save_document', null).on('open_document', { text: 'theirs', disk });
    expect(await save()).toBe(false);
    expect(docs.reload).toHaveBeenCalledWith('a', 'theirs', disk);
  });

  it('refuses to write replacement characters over a file that is not UTF-8', async () => {
    const { save, backend, notify, askPath } = setup({ tab: { disk: { ...DISK, lossy: true } } });
    expect(await save()).toBe(false);
    expect(backend.calls).toEqual([]);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('not UTF-8'), 'error');
    backend.on('save_document', DISK);
    expect(await save({ askPath: true })).toBe(true);
    expect(askPath).toHaveBeenCalledTimes(1);
  });

  it('asks where to put an Untitled document, and does nothing when cancelled', async () => {
    const { save, backend } = setup({ tab: { path: null, disk: undefined }, path: null });
    expect(await save()).toBe(false);
    expect(backend.calls).toEqual([]);
  });

  it('runs a second save after the first, against the version the first one wrote', async () => {
    const { save, backend, texts } = setup();
    const held = backend.hold('save_document');
    backend.on('save_document', { ...DISK, stamp: '3' });
    const first = save();
    const second = save();
    texts.a = 'newer';
    await settle();
    expect(backend.calls).toHaveLength(1);
    held.resolve({ ...DISK, stamp: '2' });
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(backend.calls[1].args).toMatchObject({ contents: 'newer', expected: '2' });
  });

  it('saves the tab that was active when asked, even if another one is by the time it runs', async () => {
    const { save, backend, docs, tabs, texts } = setup();
    tabs.push({ id: 'b', path: '/b.json', dirty: false });
    texts.b = 'other';
    backend.on('save_document', DISK);
    const pending = save();
    docs.active = () => tabs[1];
    await pending;
    expect(backend.calls[0].args).toMatchObject({ path: '/a.json', contents: 'text' });
  });

  it('never writes a tab that was closed while the conflict question was open', async () => {
    const { save, backend, tabs, texts, askConflict } = setup();
    backend.on('save_document', null);
    askConflict.mockImplementation(async () => {
      tabs.length = 0;
      delete texts.a;
      return 'overwrite';
    });
    expect(await save()).toBe(false);
    expect(backend.calls).toHaveLength(1);
  });

  it('does not ask about a conflict of a tab closed during the save', async () => {
    const { save, backend, tabs, askConflict } = setup();
    const held = backend.hold('save_document');
    const pending = save();
    await settle();
    tabs.length = 0;
    held.resolve(null);
    expect(await pending).toBe(false);
    expect(askConflict).not.toHaveBeenCalled();
  });

  it('does not write a tab closed while choosing where to save it', async () => {
    const { save, backend, tabs, askPath } = setup();
    askPath.mockImplementation(async () => {
      tabs.length = 0;
      return '/x.json';
    });
    expect(await save({ askPath: true })).toBe(false);
    expect(backend.calls).toEqual([]);
  });

  it('refuses Save As over the same file when it is not UTF-8', async () => {
    const { save, backend } = setup({ tab: { disk: { ...DISK, lossy: true } }, path: '/A.json' });
    expect(await save({ askPath: true })).toBe(false);
    expect(backend.calls).toEqual([]);
  });

  it('holds a rename until the running save ends, and later saves use the new path', async () => {
    const { save, exclusive, backend, tabs } = setup();
    const held = backend.hold('save_document');
    backend.on('save_document', DISK);
    const first = save();
    const rename = vi.fn(async () => {
      tabs[0].path = '/b.json';
    });
    const renamed = exclusive(rename);
    const second = save();
    await settle();
    expect(rename).not.toHaveBeenCalled();
    held.resolve(DISK);
    await Promise.all([first, renamed, second]);
    expect(backend.calls.map((c) => c.args.path)).toEqual(['/a.json', '/b.json']);
  });

  it('reports a failed write and still saves the next time', async () => {
    const { save, backend, notify } = setup();
    backend.on('save_document', () => Promise.reject('disk full'));
    expect(await save()).toBe(false);
    expect(notify).toHaveBeenCalledWith('Save failed: disk full', 'error');
    backend.on('save_document', DISK);
    expect(await save()).toBe(true);
  });
});
