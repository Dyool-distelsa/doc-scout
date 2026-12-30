import { getLanguagePreference, saveLanguagePreference, t } from '../i18n.js';
import { applyMotion, getMotionPreference, systemReducesMotion } from './motion.js';
import { supportsContextMenu } from './runtime.js';
import { createThemePicker } from './themePicker.js';

/** Row that picks the language of the app, from the next start on. */
function createLanguageRow(onNotify, onLanguageChange) {
  const row = document.createElement('div');
  row.className = 'settings-row';
  const labelWrap = document.createElement('div');
  const label = document.createElement('div');
  label.className = 'settings-row__label';
  // Both languages, so it can be found from the wrong one.
  label.textContent = 'Language / Idioma';
  const desc = document.createElement('div');
  desc.className = 'settings-row__desc';
  desc.textContent = t('The change applies the next time you open Doc Scout.');
  labelWrap.append(label, desc);
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Language / Idioma');
  select.append(new Option(t('Follow system'), 'system'), new Option('English', 'en'), new Option('Español', 'es'));
  select.value = getLanguagePreference();
  select.addEventListener('change', () => {
    const saved = saveLanguagePreference(select.value);
    if (saved) onLanguageChange?.(select.value);
    else onNotify?.(t('This setting could not be saved and will reset on restart.'), 'error');
  });
  row.append(labelWrap, select);
  return row;
}

/** Row that lets the app animate even when the system has animations off. */
function createMotionRow() {
  const row = document.createElement('div');
  row.className = 'settings-row';
  const labelWrap = document.createElement('div');
  const label = document.createElement('div');
  label.className = 'settings-row__label';
  label.textContent = t('Animations');
  const desc = document.createElement('div');
  desc.className = 'settings-row__desc';
  desc.textContent = systemReducesMotion()
    ? t('Animations are turned off in your system settings. "Always on" plays them in Doc Scout anyway.')
    : t('Follows your system settings, which currently allow animations.');
  labelWrap.append(label, desc);
  const select = document.createElement('select');
  select.setAttribute('aria-label', t('Animations'));
  select.append(new Option(t('Always on'), 'always'), new Option(t('Follow system'), 'system'));
  select.value = getMotionPreference();
  select.addEventListener('change', () => applyMotion(select.value));
  row.append(labelWrap, select);
  return row;
}

/**
 * Render the Settings panel: the theme, the language, the animations preference and a toggle to install/remove the Windows
 * Explorer context-menu entries (backed by Rust `winreg` commands under
 * HKCU). On other platforms the row is rendered disabled as "Windows
 * only" and no Tauri command is invoked. Falls back to a disabled
 * explanation when not running inside the Tauri shell (e.g. a plain
 * browser preview).
 * @param {HTMLElement} container
 * @param {(message: string, kind?: 'error'|'info') => void} onNotify
 * @param {{ onLanguageChange?: (preference: import('../i18n.js').LanguagePreference) => void }} [options]
 *   called once a new language is saved, to offer the restart it needs
 */
export function createSettingsPanel(container, onNotify, { onLanguageChange } = {}) {
  container.innerHTML = '';
  const stop = createThemePicker(container, onNotify);

  const row = document.createElement('div');
  row.className = 'settings-row';

  const labelWrap = document.createElement('div');
  const label = document.createElement('div');
  label.className = 'settings-row__label';
  label.textContent = t('Explorer context menu');
  const desc = document.createElement('div');
  desc.className = 'settings-row__desc';
  desc.textContent =
    t('Adds "Open in Doc Scout" to the files it opens and "Doc Scout here" to folders, under HKCU (no admin rights required).');
  labelWrap.appendChild(label);
  labelWrap.appendChild(desc);

  const windowsSupported = supportsContextMenu(navigator.userAgent);
  if (!windowsSupported) {
    desc.textContent =
      t('The Explorer context-menu integration is only available on Windows. On Linux, the .deb, .rpm and AppImage installs register Doc Scout as a JSON handler, so "Open with" works in the file manager.');
  }

  const button = document.createElement('button');
  button.className = 'primary';
  button.textContent = t('Loading...');
  button.disabled = true;

  row.appendChild(labelWrap);
  row.appendChild(button);
  container.append(createLanguageRow(onNotify, onLanguageChange), createMotionRow(), row);

  let installed = false;

  async function invokeTauri(command) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke(command);
  }

  async function refresh() {
    try {
      installed = await invokeTauri('is_context_menu_installed');
      button.textContent = installed ? t('Remove') : t('Install');
      button.className = installed ? 'danger' : 'primary';
      button.disabled = false;
    } catch {
      button.textContent = t('Unavailable outside the desktop app');
      button.disabled = true;
    }
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await invokeTauri(installed ? 'uninstall_context_menu' : 'install_context_menu');
      onNotify?.(installed ? t('Context menu entries removed.') : t('Context menu entries installed.'), 'info');
      await refresh();
    } catch (err) {
      onNotify?.(t('Failed to update context menu: {0}', err), 'error');
      button.disabled = false;
    }
  });

  if (windowsSupported) {
    refresh();
  } else {
    button.textContent = t('Windows only');
    button.disabled = true;
  }

  // `stop` is for when the panel goes away: the theme picker follows the theme.
  return { refresh, stop };
}
