import { t } from '../i18n.js';
import { createDropdownMenu } from './fileMenu.js';
import { createPluginsMenu } from './pluginsMenu.js';
import { formatShortcut, detectMac } from './shortcuts.js';

const isMac = detectMac();
/** Append the shortcut hint for `action` to a tooltip, if it has one. */
function withHint(title, action) {
  const hint = formatShortcut(action, isMac);
  return hint ? `${title} (${hint})` : title;
}

/**
 * Build the header: File menu, Settings, Help, Plugins and theme. The tools of
 * the document live in the bar below it (see toolStrip.js).
 * `handlers` maps action names to callbacks.
 * `options.plugins`, when given, adds the Plugins menu (see createPluginsMenu).
 * @param {HTMLElement} container
 * @param {Record<string, Function>} handlers
 * @param {{ plugins?: Parameters<typeof createPluginsMenu>[0] }} [options]
 */
export function createToolbar(container, handlers, options = {}) {
  container.innerHTML = '';

  // File menu: New / Open / Open Folder / Save / Save As / Close Tab live in one dropdown.
  const fileGroup = document.createElement('div');
  fileGroup.className = 'toolbar__group';
  const fileMenu = createDropdownMenu({
    label: t('File'),
    title: t('New, open and save files'),
    items: [
      { key: 'new', label: t('New'), shortcut: formatShortcut('new', isMac) },
      { key: 'open', label: t('Open'), shortcut: formatShortcut('open', isMac) },
      { key: 'openFolder', label: t('Open Folder…') },
      { key: 'save', label: t('Save'), shortcut: formatShortcut('save', isMac) },
      { key: 'saveAs', label: t('Save As'), shortcut: formatShortcut('saveAs', isMac) },
      { key: 'closeTab', label: t('Close Tab'), shortcut: formatShortcut('closeTab', isMac) },
    ],
    onSelect: (key) => handlers[key]?.(),
  });
  fileGroup.appendChild(fileMenu.element);
  container.appendChild(fileGroup);

  const spacer = document.createElement('div');
  spacer.className = 'toolbar__spacer';
  container.appendChild(spacer);

  // Settings and Help open as dialogs from here, not from the Tools panel.
  const appGroup = document.createElement('div');
  appGroup.className = 'toolbar__group';
  for (const [key, label, title] of [
    ['settings', t('Settings'), t('Settings')],
    ['help', t('Help'), t('What each tool does, shortcuts and version')],
  ]) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'tool-btn';
    el.textContent = label;
    el.title = title;
    el.dataset.action = key;
    el.setAttribute('aria-haspopup', 'dialog');
    el.addEventListener('click', () => handlers[key]?.());
    appGroup.appendChild(el);
  }
  container.appendChild(appGroup);

  let pluginsMenu = null;
  if (options.plugins) {
    const pluginsGroup = document.createElement('div');
    pluginsGroup.className = 'toolbar__group';
    pluginsMenu = createPluginsMenu(options.plugins);
    pluginsGroup.appendChild(pluginsMenu.element);
    container.appendChild(pluginsGroup);
  }

  const themeGroup = document.createElement('div');
  themeGroup.className = 'toolbar__group';
  const themeBtn = document.createElement('button');
  themeBtn.className = 'tool-btn theme-toggle';
  // Both icons are present; CSS shows the one for the mode a click switches to.
  themeBtn.innerHTML =
    '<svg class="icon-sun" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="icon-moon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  themeBtn.title = withHint(t('Toggle dark/light theme'), 'themeToggle');
  themeBtn.setAttribute('aria-label', t('Toggle dark/light theme'));
  themeBtn.addEventListener('click', () => handlers.themeToggle?.());
  themeGroup.appendChild(themeBtn);
  container.appendChild(themeGroup);

  return { pluginsMenu };
}
