// @vitest-environment jsdom
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { EditorView } from '@codemirror/view';
import html from '../index.html?raw';

/** The whole app over a double of its Rust side, for what only shows with every part together. */
const files = {};
let stamp = 0;
const calls = [];
const callbacks = [];
const events = {};
const commands = {
  'plugin:event|listen': ({ event, handler }) => (events[event] = callbacks[handler]) && 1,
  drafts_list: () => [],
  take_startup_payloads: () => [{ kind: 'none' }],
  open_document: ({ path }) => ({ text: files[path], disk: { stamp: `${(stamp += 1)}`, eol: 'lf', bom: false, lossy: false } }),
  save_document: ({ path, contents }) => {
    files[path] = contents;
    return { stamp: `${(stamp += 1)}`, eol: 'lf', bom: false, lossy: false };
  },
  vault_local_changes: () => [],
  vault_status: () => ({ user: 'u', subscription: 's', tenant: 't' }),
  vault_list: () => [{ name: 'sec', enabled: true, localState: 'clean' }],
  vault_pull: () => ({ path: 'C:\\ws\\kv\\sec.json' }),
  'plugin:dialog|save': () => 'C:\\docs\\mine.json',
};

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
/** Until `check` holds, however busy the computer is. */
const until = (check) => vi.waitFor(() => expect(check()).toBeTruthy(), { timeout: 4000 });
const view = (id = 'editor') => EditorView.findFromDOM(document.querySelector(`#${id} .cm-editor`));
const text = (id) => view(id).state.doc.toString();
const type = (added, id) => view(id).dispatch({ changes: { from: view(id).state.doc.length, insert: added } });
const tab = (name) => [...document.querySelectorAll('#doc-tabs [role=tab]')].find((node) => node.textContent.includes(name));
const press = (key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }));
const button = (label, root = document) => [...root.querySelectorAll('button')].filter((node) => node.textContent.trim() === label).at(-1);
const modals = () => document.querySelectorAll('.modal').length;
function paste(pasted, id = 'editor') {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  event.clipboardData = { getData: () => pasted };
  view(id).contentDOM.dispatchEvent(event);
}
async function open(path, contents) {
  files[path] = contents;
  events['startup-payload']({ payload: { kind: 'file', path } });
  await until(() => document.querySelector('#doc-tabs [role=tab][aria-selected=true]')?.textContent.includes(path.split('\\').at(-1)) && text() === contents);
}

beforeAll(async () => {
  document.documentElement.innerHTML = html;
  localStorage.setItem('json-scout.plugins', '{"vault":true}');
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
  Range.prototype.getClientRects = () => [];
  Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
  window.__TAURI_INTERNALS__ = {
    invoke: async (command, args) => {
      calls.push(command);
      return commands[command]?.(args) ?? null;
    },
    transformCallback: (callback) => callbacks.push(callback) - 1,
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
  };
  await import('../main.js');
  // The whole app loads here: under a busy test run that takes over the second given by default.
  await vi.waitFor(() => expect(calls).toContain('take_startup_payloads'), { timeout: 20_000 });
}, 30_000);

beforeEach(() => {
  calls.length = 0;
});

it('ignores shortcuts behind a dialog, so closing twice cannot touch another file', async () => {
  await open('C:\\d\\two.json', '{"two":2}');
  type(' ');
  await open('C:\\d\\one.json', '{"one":1}');
  type(' ');
  press('w');
  press('w');
  await until(modals);
  await wait();
  expect(modals()).toBe(1);
  button("Don't save").click();
  await until(() => !tab('one.json'));
  expect(calls).not.toContain('save_document');
  expect(text()).toBe('{"two":2} ');
});

it('keeps text pasted into an empty .txt as it is', async () => {
  await open('C:\\d\\notes.txt', '');
  paste('name: value, other');
  await wait();
  // jsdom does not paste by itself: nothing in the editor means it was left to the browser.
  expect(['', 'name: value, other']).toContain(text());
  expect(document.getElementById('statusbar').textContent).toContain('Text');
});

it('pasting in the compare pane leaves the kind of the other document alone', async () => {
  await open('C:\\d\\left.json', '{"a":1}');
  press('n');
  await wait();
  type('{"a":1}');
  document.querySelector('[data-action="diffToggle"]').click();
  await wait();
  [...document.querySelectorAll('button,[role=menuitem]')].filter((node) => /New Untitled/.test(node.textContent)).at(-1).click();
  await wait();
  paste('# Title\n\nsome prose\n', 'editor-secondary');
  await wait(300);
  expect(document.getElementById('statusbar').textContent).toContain('Valid');
  document.querySelector('[data-action="diffToggle"]').click();
});

it('asks before Pull or Clear discard edits that were never saved', async () => {
  files['C:\\ws\\kv\\sec.json'] = '{"s":1}';
  [...document.querySelectorAll('[role=tab]')].find((node) => /vault/i.test(node.textContent)).click();
  await until(() => document.querySelector('#sidebar-vault form')?.hidden === false);
  const panel = document.getElementById('sidebar-vault');
  const name = panel.querySelector('input');
  name.value = 'kv';
  name.dispatchEvent(new Event('input'));
  button('Load', panel).click();
  await until(() => button('Pull', panel)?.disabled === false);
  button('Pull', panel).click();
  await until(() => text() === '{"s":1}' && button('Pull', panel)?.disabled === false);
  type(' ');
  calls.length = 0;
  button('Pull', panel).click();
  await until(() => button('Cancel', panel));
  expect(calls).not.toContain('vault_pull');
  button('Cancel', panel).click();
  button('Clear', panel).click();
  await until(modals);
  expect(document.querySelector('.modal').textContent).toContain('sec.json');
  button('Keep editing').click();
  await until(() => !modals() && button('Clear', panel)?.disabled === false);
  expect(calls).not.toContain('vault_clean');

  // Saved elsewhere, it is an ordinary file and Clear leaves it open.
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', code: 'KeyS', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await until(() => tab('mine.json'));
  expect(files['C:\\docs\\mine.json']).toBe('{"s":1} ');
  type(' ');
  button('Clear', panel).click();
  await until(() => calls.includes('vault_clean') && !button('Pull', panel));
  expect(tab('mine.json')).toBeDefined();
  expect(text()).toBe('{"s":1}  ');
});

it('forgets the results of the previous document', async () => {
  const panel = (name) => document.querySelector(`.tab-panel[data-panel="${name}"]`);
  await open('C:\\d\\first.json', '{"owner":"DOC-ONE"}');
  const query = panel('query').querySelector('textarea');
  query.value = 'owner';
  query.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  button('JSON → YAML', panel('convert')).click();
  await until(() => ['query', 'convert'].every((name) => panel(name).textContent.includes('DOC-ONE')));
  await open('C:\\d\\second.json', '{"b":2}');
  expect(panel('query').textContent + panel('convert').textContent).not.toContain('DOC-ONE');
  expect(query.value).toBe('owner');
});

it('Hide Values also covers a converted .env', async () => {
  await open('C:\\d\\.env', 'PASSWORD=hunter2');
  const panel = document.querySelector('.tab-panel[data-panel="convert"]');
  button('.env → JSON', panel).click();
  await until(() => panel.textContent.includes('PASSWORD'));
  const hidden = () => panel.textContent.includes('PASSWORD') && !panel.textContent.includes('hunter2');
  const before = hidden();
  document.querySelector('[data-action="toggleSecrets"]').click();
  expect(hidden()).toBe(!before);
  document.querySelector('[data-action="toggleSecrets"]').click();
  expect(hidden()).toBe(before);
});

it('copies the whole document from the tab strip, not over the text', async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  await open('C:\\d\\copy.json', '{"copy":1}');
  expect(button('Copy', document.querySelector('.editor-pane__body'))).toBeUndefined();
  button('Copy', document.getElementById('doc-tabs')).click();
  await until(() => writeText.mock.calls.length);
  expect(writeText).toHaveBeenCalledWith('{"copy":1}');
});

it('names a draft after its text, in the tab and the status bar', async () => {
  press('n');
  await until(() => text() === '');
  type('{"password":"hunter2","user":"ana"}');
  await until(() => tab('password, user'));
  expect(document.getElementById('statusbar').textContent).toContain('password, user');
  expect(document.title + document.getElementById('doc-tabs').textContent).not.toContain('hunter2');
  view().dispatch({ changes: { from: 0, to: view().state.doc.length } });
  await until(() => !tab('password, user'));
  expect(document.querySelector('#doc-tabs [aria-selected=true]').textContent).toMatch(/Untitled \d/);
});

it('colours the levels of a log', async () => {
  await open('C:\\d\\app.log', '10:00 INFO up\n10:01 ERROR down\n10:02 an error in prose');
  expect([...document.querySelectorAll('#editor .cm-log-level')].map((node) => node.textContent)).toEqual(['INFO', 'ERROR']);
  expect(document.querySelector('#editor .cm-log-line--error').textContent).toBe('10:01 ERROR down');
  await open('C:\\d\\level.json', '{"a":"ERROR"}');
  expect(document.querySelector('#editor .cm-log-level')).toBeNull();
});

it('lists the recent files while no folder is open, without pulled secrets', async () => {
  const names = () => [...document.querySelectorAll('.recent-files__name')].map((node) => node.textContent);
  await open('C:\\d\\older.json', '{}');
  await open('C:\\d\\newer.json', '{}');
  expect(names().slice(0, 2)).toEqual(['newer.json', 'older.json']);
  expect(names()).toContain('mine.json');
  expect(names()).not.toContain('sec.json');
  document.querySelector('.recent-files__open[title="C:\\\\d\\\\older.json"]').click();
  await until(() => tab('older.json').getAttribute('aria-selected') === 'true');
  await until(() => names()[0] === 'older.json');
  document.querySelector('[aria-label="Remove newer.json from the list"]').click();
  expect(names()).not.toContain('newer.json');
  button('Clear list').click();
  expect(document.querySelector('.recent-files')).toBeNull();
});

it('colours what differs while comparing, follows edits, and leaves nothing behind', async () => {
  const marked = (id) => [...view(id).dom.querySelectorAll('.cm-compare-line')].map((node) => node.textContent);
  await open('C:\\d\\qa.env', 'PORT=8080\nSAME=1\n');
  await open('C:\\d\\dev.env', 'SAME=1\nPORT=3000\nDEBUG=1\n');
  expect(marked('editor')).toEqual([]);
  document.querySelector('[data-action="diffToggle"]').click();
  await wait();
  [...document.querySelectorAll('.compare-menu .dropdown-menu__item')].find((node) => node.textContent.includes('qa.env')).click();
  await until(() => marked('editor').length);
  expect(marked('editor')).toEqual(['PORT=3000', 'DEBUG=1']);
  expect(marked('editor-secondary')).toEqual(['PORT=8080']);

  type('DEBUG=1\n', 'editor-secondary');
  await until(() => marked('editor').length === 1);
  expect(marked('editor')).toEqual(['PORT=3000']);

  document.querySelector('[data-action="diffToggle"]').click();
  await wait();
  expect(marked('editor')).toEqual([]);
  tab('qa.env').click();
  await until(() => text().startsWith('PORT=8080'));
  expect(marked('editor')).toEqual([]);
});

it('gives the find panel the texts of the app', async () => {
  const { openSearchPanel, closeSearchPanel } = await import('@codemirror/search');
  openSearchPanel(view());
  const panel = view().dom.querySelector('.cm-search');
  expect([...panel.querySelectorAll('.cm-button')].map((node) => node.textContent)).toEqual([
    'Next', 'Previous', 'All', 'Replace', 'Replace all',
  ]);
  expect(panel.querySelector('[name=replace]').placeholder).toBe('Replace with');
  closeSearchPanel(view());
});
