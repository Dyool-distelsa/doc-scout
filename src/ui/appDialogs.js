import { t } from '../i18n.js';
import { openModal } from './modal.js';
import { createSettingsPanel } from './settings.js';
import { createHelpPanel } from './helpPanel.js';

/**
 * The Settings and Help dialogs opened from the toolbar. Each call builds a
 * fresh dialog, so Settings re-reads the current state every time.
 */

function openPanelDialog(title, fill, onClose) {
  const modal = openModal({ title, dismissible: true, onClose });
  modal.dialog.classList.add('modal--panel');
  fill(modal.body);
  return modal;
}

/**
 * @param {(message: string, kind?: string) => void} notify
 * @param {Parameters<typeof createSettingsPanel>[2]} [options]
 */
export function openSettingsDialog(notify, options) {
  let settings;
  return openPanelDialog(
    t('Settings'),
    (body) => { settings = createSettingsPanel(body, notify, options); },
    () => settings?.stop()
  );
}

/**
 * `deps.onUse` runs a tool picked in the dialog, once it has closed.
 * @param {Parameters<typeof createHelpPanel>[1]} deps
 */
export function openHelpDialog(deps) {
  const modal = openPanelDialog(t('Help'), (body) =>
    createHelpPanel(body, {
      ...deps,
      onUse: (tool) => {
        modal.close();
        deps.onUse?.(tool);
      },
    })
  );
  modal.dialog.classList.add('modal--help');
  return modal;
}
