import { t } from '../i18n.js';
import { el, button } from './dom.js';
import { openModal } from './modal.js';

/**
 * The close guard: closing the window discards the pulled workspace, so a
 * secret with unpushed edits would be lost. The window asks first.
 *
 * The question depends only on which secrets are modified on disk, not on the
 * Vault plugin switch: the files exist either way. No secret values are read
 * here; the backend reports names only.
 */

/** Most vault/name lines the dialog lists; the rest are counted. */
export const MAX_LISTED = 50;

/**
 * How long the close request waits for `vault_local_changes`. The call only
 * reads the disk, so a slower answer means something is stuck; past this the
 * guard asks the generic question instead of leaving the window unclosable.
 */
export const CHECK_TIMEOUT_MS = 3000;

function failedCheck(verb, files) {
  const listed = files.slice(0, MAX_LISTED);
  return {
    action: 'ask',
    message: t('Could not check for unpushed edits. {0} and discard any you may have?', verb),
    entries: listed,
    hidden: Math.max(0, files.length - listed.length),
  };
}

/**
 * `promise`, or a rejection once `ms` have passed. The timer is always cleared.
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @returns {Promise<T>}
 */
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('check timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * What to do with a close request, given what `vault_local_changes` returned
 * (a list) or why it failed (anything else). An empty list lets the window
 * close; anything that is not a list, or a list with nothing usable in it,
 * asks anyway, because not knowing is not the same as having nothing to lose.
 * `unsavedFiles` names open files with edits that were never saved; they are
 * listed after the secrets. `verb` words the question ("Close", "Clear").
 * @param {unknown} changesOrError
 * @param {{ verb?: string, unsavedFiles?: string[] }} [options]
 * @returns {{ action: 'close' } | { action: 'ask', message: string, entries: string[], hidden: number }}
 */
export function closeDecision(changesOrError, { verb = t('Close'), unsavedFiles = [] } = {}) {
  const files = unsavedFiles.filter((name) => typeof name === 'string' && name !== '');
  if (!Array.isArray(changesOrError)) return failedCheck(verb, files);
  if (changesOrError.length === 0 && files.length === 0) return { action: 'close' };
  const secrets = changesOrError
    .filter(
      (entry) =>
        typeof entry?.vault === 'string' &&
        entry.vault !== '' &&
        typeof entry?.name === 'string' &&
        entry.name !== ''
    )
    .map((entry) => `${entry.vault}/${entry.name}`);
  if (changesOrError.length > 0 && secrets.length === 0) return failedCheck(verb, files);
  const subjects = [];
  if (secrets.length > 0) {
    subjects.push(
      secrets.length === 1 ? t('1 secret has unpushed edits') : t('{0} secrets have unpushed edits', secrets.length)
    );
  }
  if (files.length > 0) {
    subjects.push(t(files.length === 1 ? '{0} file has unsaved changes' : '{0} files have unsaved changes', files.length));
  }
  const all = [...secrets, ...files];
  return {
    action: 'ask',
    message: t('{0}. {1} and discard them?', subjects.join(t(' and ')), verb),
    entries: all.slice(0, MAX_LISTED),
    hidden: Math.max(0, all.length - MAX_LISTED),
  };
}

/**
 * Show the question and wait for the answer. "Keep editing" has the default
 * focus and is also what Escape means.
 * @param {{ message: string, entries: string[], hidden: number }} decision
 * @param {{ title?: string, confirmLabel?: string }} [wording]
 * @returns {Promise<boolean>} true to discard and close
 */
export function askDiscardOnClose(
  decision,
  { title = t('Unpushed edits'), confirmLabel = t('Discard and close') } = {}
) {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (discard) => {
      if (answered) return;
      answered = true;
      resolve(discard);
    };
    const modal = openModal({
      title,
      tone: 'caution',
      escapeCloses: () => true,
      onClose: () => answer(false),
    });
    modal.body.appendChild(el('p', 'close-guard__message', decision.message));
    if (decision.entries.length > 0) {
      const list = el('ul', 'close-guard__list');
      for (const entry of decision.entries) list.appendChild(el('li', undefined, entry));
      modal.body.appendChild(list);
    }
    if (decision.hidden > 0) {
      modal.body.appendChild(el('p', 'close-guard__more', t('and {0} more.', decision.hidden)));
    }
    const discard = button(confirmLabel, 'danger', () => {
      answer(true);
      modal.close();
    });
    const keep = button(t('Keep editing'), 'primary', () => modal.close());
    modal.footer.append(discard, keep);
    modal.focus(keep);
  });
}

/**
 * Check what leaving would lose, and ask when there is something. A check that
 * does not answer within `checkTimeoutMs` counts as failed (the generic question).
 * @param {{
 *   invoke: (command: string, args?: object) => Promise<any>,
 *   checkTimeoutMs?: number,
 *   getUnsavedFiles?: () => string[],
 *   beforeClose?: () => Promise<void>,
 *   verb?: string,
 *   confirmLabel?: string,
 * }} deps see `installCloseGuard`; `verb` and `confirmLabel` word the question
 * @returns {Promise<'nothing'|'discard'|'keep'>} nothing to lose, or the answer
 */
export async function askBeforeLeaving({
  invoke,
  checkTimeoutMs = CHECK_TIMEOUT_MS,
  getUnsavedFiles = () => [],
  beforeClose,
  verb,
  confirmLabel,
}) {
  if (beforeClose) {
    try {
      await withTimeout(beforeClose(), checkTimeoutMs);
    } catch {
      // Best effort: a failed flush must not trap the window.
    }
  }
  let outcome;
  try {
    outcome = await withTimeout(invoke('vault_local_changes'), checkTimeoutMs);
  } catch (err) {
    outcome = err;
  }
  let unsavedFiles = [];
  try {
    unsavedFiles = getUnsavedFiles();
  } catch {
    unsavedFiles = [];
  }
  const decision = closeDecision(outcome, { verb, unsavedFiles });
  if (decision.action === 'close') return 'nothing';
  return (await askDiscardOnClose(decision, { confirmLabel })) ? 'discard' : 'keep';
}

/**
 * Intercept the main window's close request. Without unpushed edits the close
 * goes ahead untouched; with them (or when that cannot be checked) the user is
 * asked, and only "Discard and close" destroys the window (the Rust side then
 * clears the workspace and exits).
 *
 * If the guard itself breaks, the close is allowed: a window that cannot be
 * closed is worse than a missing question. A check that does not answer within
 * `checkTimeoutMs` is treated as a failed check (the generic question), and the
 * guard's state is released on every path, so a later request is never swallowed.
 * @param {{
 *   invoke: (command: string, args?: object) => Promise<any>,
 *   getWindow: () => Promise<{
 *     onCloseRequested: (handler: (event: { preventDefault: () => void }) => Promise<void>) => Promise<() => void>,
 *     destroy: () => Promise<void>,
 *   }>,
 *   notify?: (message: string, kind?: 'success'|'error'|'info') => void,
 *   checkTimeoutMs?: number,
 *   getUnsavedFiles?: () => string[],
 *   beforeClose?: () => Promise<void>,
 * }} deps
 *   `getUnsavedFiles` names open files whose edits would be lost; they are
 *   asked about together with the secrets. `beforeClose` runs first on every
 *   request (e.g. to write pending drafts) and is bounded by the same timeout.
 * @returns {Promise<() => void>} removes the guard
 */
export async function installCloseGuard({
  invoke,
  getWindow,
  notify,
  checkTimeoutMs = CHECK_TIMEOUT_MS,
  getUnsavedFiles = () => [],
  beforeClose,
}) {
  let prompting = false;
  try {
    const win = await getWindow();
    return await win.onCloseRequested(async (event) => {
      if (prompting) {
        // The question is already on screen; do not stack a second one.
        event.preventDefault();
        return;
      }
      prompting = true;
      try {
        const answer = await askBeforeLeaving({ invoke, checkTimeoutMs, getUnsavedFiles, beforeClose });
        if (answer === 'nothing') return;
        // Hold the close ourselves, so that the window API does not destroy
        // it a second time after we did.
        event.preventDefault();
        if (answer === 'discard') {
          try {
            await win.destroy();
          } catch {
            notify?.(t('Could not close the window. Try again.'), 'error');
          }
        }
      } catch {
        // The guard failed before any answer: let the close go ahead.
      } finally {
        prompting = false;
      }
    });
  } catch {
    // Not running inside Tauri (or the window API is unavailable).
    return () => {};
  }
}
