import { applyMotion, getMotionPreference, systemReducesMotion } from './motion.js';
import { supportsContextMenu } from './runtime.js';

/** Row that lets the app animate even when the system has animations off. */
function createMotionRow() {
  const row = document.createElement('div');
  row.className = 'settings-row';
  const labelWrap = document.createElement('div');
  const label = document.createElement('div');
  label.className = 'settings-row__label';
  label.textContent = 'Animations';
  const desc = document.createElement('div');
  desc.className = 'settings-row__desc';
  desc.textContent = systemReducesMotion()
    ? 'Animations are turned off in your system settings. "Always on" plays them in Doc Scout anyway.'
    : 'Follows your system settings, which currently allow animations.';
  labelWrap.append(label, desc);
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Animations');
  select.append(new Option('Follow system', 'system'), new Option('Always on', 'always'));
  select.value = getMotionPreference();
  select.addEventListener('change', () => applyMotion(select.value));
  row.append(labelWrap, select);
  return row;
}

/**
 * Render the Settings panel: the animations preference and a toggle to install/remove the Windows
 * Explorer context-menu entries (backed by Rust `winreg` commands under
 * HKCU). On other platforms the row is rendered disabled as "Windows
 * only" and no Tauri command is invoked. Falls back to a disabled
 * explanation when not running inside the Tauri shell (e.g. a plain
 * browser preview).
 * @param {HTMLElement} container
 * @param {(message: string, kind?: 'error'|'info') => void} onNotify
 */
export function createSettingsPanel(container, onNotify) {
  container.innerHTML = '';

  const row = document.createElement('div');
  row.className = 'settings-row';

  const labelWrap = document.createElement('div');
  const label = document.createElement('div');
  label.className = 'settings-row__label';
  label.textContent = 'Explorer context menu';
  const desc = document.createElement('div');
  desc.className = 'settings-row__desc';
  desc.textContent =
    'Adds "Open in Doc Scout" to the files it opens and "Doc Scout here" to folders, under HKCU (no admin rights required).';
  labelWrap.appendChild(label);
  labelWrap.appendChild(desc);

  const windowsSupported = supportsContextMenu(navigator.userAgent);
  if (!windowsSupported) {
    desc.textContent =
      'The Explorer context-menu integration is only available on Windows. On Linux, the .deb, .rpm and AppImage installs register Doc Scout as a JSON handler, so "Open with" works in the file manager.';
  }

  const button = document.createElement('button');
  button.className = 'primary';
  button.textContent = 'Loading...';
  button.disabled = true;

  row.appendChild(labelWrap);
  row.appendChild(button);
  container.append(createMotionRow(), row);

  let installed = false;

  async function invokeTauri(command) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke(command);
  }

  async function refresh() {
    try {
      installed = await invokeTauri('is_context_menu_installed');
      button.textContent = installed ? 'Remove' : 'Install';
      button.className = installed ? 'danger' : 'primary';
      button.disabled = false;
    } catch {
      button.textContent = 'Unavailable outside the desktop app';
      button.disabled = true;
    }
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await invokeTauri(installed ? 'uninstall_context_menu' : 'install_context_menu');
      onNotify?.(installed ? 'Context menu entries removed.' : 'Context menu entries installed.', 'info');
      await refresh();
    } catch (err) {
      onNotify?.(`Failed to update context menu: ${err}`, 'error');
      button.disabled = false;
    }
  });

  if (windowsSupported) {
    refresh();
  } else {
    button.textContent = 'Windows only';
    button.disabled = true;
  }

  return { refresh };
}
