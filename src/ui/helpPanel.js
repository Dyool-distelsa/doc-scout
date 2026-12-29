import { t } from '../i18n.js';
import { el, button } from './dom.js';
import { readBuildInfo } from './buildTag.js';
import { DOC_KINDS, kindLabel } from './docKind.js';
import { icon } from './icons.js';
import { COMMON_TOOLS, TOOLS } from './toolCatalog.js';
import { createSegmented } from './toolStrip.js';
import { SHORTCUTS, formatShortcut, detectMac } from './shortcuts.js';

export const REPO_URL = 'https://github.com/Dyool-distelsa/doc-scout';
export const ISSUES_URL = `${REPO_URL}/issues`;
export const AUTHOR = 'Dylan Yool';

const KNOWN = (value) => typeof value === 'string' && value.trim() !== '' && value !== 'unknown';

/**
 * Version facts for display, from the build constants.
 * @param {import('./buildTag.js').BuildInfo} info
 * @returns {Array<[string, string]>}
 */
export function versionRows(info = {}) {
  const rows = [[t('Version'), KNOWN(info.version) ? info.version : 'dev']];
  const commit = KNOWN(info.commitFull) ? info.commitFull : info.commit;
  if (KNOWN(commit)) rows.push(['Commit', commit]);
  if (KNOWN(info.date)) rows.push([t('Built'), info.date]);
  return rows;
}

/** Open `url` in the system browser (desktop app) or a new tab. */
async function openExternal(url, isTauri) {
  if (isTauri) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

function section(title) {
  const node = el('section', 'help-section');
  node.appendChild(el('h3', 'help-section__title', title));
  return node;
}

function code(text) {
  return el('code', 'help-code', text);
}

/** One row per tool: what it does and, when it applies here, a way to use it. */
function toolList(tools, onUse) {
  const isMac = detectMac();
  const list = el('ul', 'tool-guide');
  for (const tool of tools) {
    const row = el('li', 'tool-guide__item');
    const badge = el('span', 'tool-guide__icon');
    badge.appendChild(icon(tool.icon));
    const text = el('div', 'tool-guide__text');
    const name = el('div', 'tool-guide__name', tool.name);
    const shortcut = tool.action && formatShortcut(tool.action, isMac);
    if (shortcut) name.appendChild(el('kbd', 'kbd', shortcut));
    text.append(name, el('div', undefined, tool.what));
    if (tool.how) text.appendChild(el('div', 'help-text--dim', tool.how));
    row.append(badge, text);
    if (onUse && (tool.action || tool.tab)) {
      const use = button(tool.action ? t('Use') : t('Show'), 'vault-btn', () => onUse(tool));
      use.setAttribute('aria-label', `${use.textContent} ${tool.name}`);
      row.appendChild(use);
    }
    list.appendChild(row);
  }
  return list;
}

/**
 * Render the Help panel in three pages: what each tool does, the keyboard
 * shortcuts, and the version, repository, how to contribute and credits.
 * @param {HTMLElement} container
 * @param {{
 *   isTauri: boolean,
 *   notify: (message: string, kind?: string) => void,
 *   kind?: import('./docKind.js').DocKind,
 *   onUse?: (tool: import('./toolCatalog.js').Tool) => void,
 *   onShowLog?: () => void,
 * }} deps `kind` is the type of the open document, whose tools show first and
 *   can be used from here through `onUse`; `onShowLog` shows the error log
 */
export function createHelpPanel(container, { isTauri, notify, kind = 'json', onUse, onShowLog }) {
  container.replaceChildren();
  const root = el('div', 'help-panel');

  function link(label, url) {
    const node = el('a', 'help-link', label);
    node.href = url;
    node.addEventListener('click', (event) => {
      event.preventDefault();
      openExternal(url, isTauri).catch(() => notify(t('Could not open the browser.'), 'error'));
    });
    return node;
  }

  // Tools, by type of document
  const guide = el('div', 'help-page');
  const guideList = el('div');
  const kindSwitch = createSegmented(
    t('Document type'),
    DOC_KINDS.map((name) => ({ value: name, label: kindLabel(name) })),
    showKind
  );
  function showKind(name) {
    kindSwitch.set(name);
    guideList.replaceChildren(toolList(TOOLS[name], name === kind ? onUse : undefined));
  }
  showKind(kind);
  const common = section(t('In every document'));
  common.appendChild(toolList(COMMON_TOOLS));
  guide.append(
    el('p', 'help-text', t('The tools change with the type of document. This one is {0}; pick another type to see what it offers.', kindLabel(kind))),
    kindSwitch.element,
    guideList,
    common
  );

  // About
  const about = section('Doc Scout');
  about.appendChild(
    el('p', 'help-text', t('A light, fast editor for the files you use every day: JSON, Markdown, YAML, .env and text. With optional Azure Key Vault sync.'))
  );
  const facts = el('dl', 'help-facts');
  for (const [term, value] of versionRows(readBuildInfo())) {
    facts.append(el('dt', undefined, term), el('dd', 'help-mono', value));
  }
  about.appendChild(facts);

  // Error log
  const log = section(t('Error log'));
  log.appendChild(
    el('p', 'help-text', t('When something fails, the details are written to a file on this computer. It never holds the text of your documents, though it can name files and folders, and nothing is sent anywhere.'))
  );
  if (onShowLog) log.appendChild(button(t('Show the log'), 'vault-btn', onShowLog));

  // Repository
  const repo = section(t('Repository'));
  const repoRow = el('div', 'help-row');
  repoRow.append(
    link(REPO_URL.replace('https://', ''), REPO_URL),
    button(t('Copy'), 'vault-btn', async () => {
      try {
        await navigator.clipboard.writeText(REPO_URL);
        notify(t('Repository link copied.'), 'success');
      } catch {
        notify(t('Could not copy to clipboard.'), 'error');
      }
    })
  );
  repo.appendChild(repoRow);
  const issues = el('p', 'help-text');
  issues.append(t('Found a bug or have an idea? '), link(t('Open an issue'), ISSUES_URL), '.');
  repo.appendChild(issues);

  // Contributing
  const contrib = section(t('Contributing'));
  const steps = el('ol', 'help-steps');
  const step = (...parts) => {
    const item = el('li');
    item.append(...parts);
    steps.appendChild(item);
  };
  step(t('Fork the repository and create a branch such as '), code('feat/my-change'), '.');
  step(t('Install and run: '), code('npm install'), t(' then '), code('npm run tauri dev'), '.');
  step(t('Add tests with the change: '), code('npm test'), t(' and '), code('cargo test'), t(' in '), code('src-tauri'), '.');
  step(t('Use Conventional Commits, e.g. '), code('fix(query): …'), '.');
  step(t('Open a pull request against '), code('main'), t(' describing what changed and how you tested it.'));
  contrib.appendChild(steps);

  // Shortcuts
  const keys = section(t('Keyboard shortcuts'));
  const isMac = detectMac();
  const table = el('dl', 'help-facts help-facts--keys');
  for (const shortcut of SHORTCUTS) {
    table.append(
      el('dt', undefined, shortcut.label),
      el('dd', 'help-mono', formatShortcut(shortcut.action, isMac))
    );
  }
  keys.appendChild(table);

  const tabs = section(t('Document tabs'));
  tabs.appendChild(el('p', 'help-text', t('Drag a tab onto another tab to place it before that tab, or onto empty strip space to move it to the end. With a tab focused, Alt+Shift+Left/Right reorders it without changing the document.')));

  // Credits
  const credits = section(t('Credits'));
  credits.appendChild(el('p', 'help-text', t('Created and maintained by {0}, owner of the repository.', AUTHOR)));
  credits.appendChild(el('p', 'help-text help-text--dim', t('Released under the MIT License.')));

  const shortcutsPage = el('div', 'help-page');
  shortcutsPage.append(keys, tabs);
  const aboutPage = el('div', 'help-page');
  aboutPage.append(about, log, credits, repo, contrib);

  const pages = { tools: guide, shortcuts: shortcutsPage, about: aboutPage };
  const pageSwitch = createSegmented(
    t('Help pages'),
    [
      { value: 'tools', label: t('Tools') },
      { value: 'shortcuts', label: t('Shortcuts') },
      { value: 'about', label: t('About') },
    ],
    showPage
  );
  function showPage(name) {
    pageSwitch.set(name);
    for (const [key, page] of Object.entries(pages)) page.hidden = key !== name;
    container.scrollTop = 0;
  }
  showPage('tools');

  root.append(pageSwitch.element, ...Object.values(pages));
  container.appendChild(root);
}
