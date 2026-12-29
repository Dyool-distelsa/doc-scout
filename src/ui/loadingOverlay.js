import { t } from '../i18n.js';
import { createBrandMark } from './brandMark.js';
import { el } from './dom.js';

/**
 * Full-window "working on it" overlay, for opening a file or changing a large
 * document: the app mark hopping with its needle spinning, the file name and
 * the current step. It fades in after a short delay (in CSS), so work that
 * ends at once never flashes it. Animations use only transform and opacity, so
 * they keep running while the main thread is busy.
 * @returns {{ show: (name: string, step?: string) => void, step: (text: string) => Promise<void>, hide: () => void }}
 */
export function createLoadingOverlay() {
  const root = el('div', 'loading-overlay');
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  root.hidden = true;

  const card = el('div', 'loading-overlay__card');
  const mark = el('div', 'loading-mark');
  mark.setAttribute('aria-hidden', 'true');
  mark.append(
    el('span', 'loading-mark__shadow'),
    createBrandMark('loading-mark__logo')
  );
  const nameEl = el('div', 'loading-overlay__name');
  const stepEl = el('div', 'loading-overlay__step');
  const bar = el('div', 'loading-overlay__bar');
  bar.appendChild(el('span', 'loading-overlay__bar-fill'));
  card.append(mark, nameEl, stepEl, bar);
  root.appendChild(card);
  document.body.appendChild(root);

  let depth = 0;

  return {
    show(name, step = t('Reading file…')) {
      depth += 1;
      nameEl.textContent = name;
      stepEl.textContent = step;
      root.hidden = false;
    },
    /** Change the step text and let it paint before blocking work starts. */
    step(text) {
      stepEl.textContent = text;
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    },
    hide() {
      depth = Math.max(0, depth - 1);
      if (depth === 0) root.hidden = true;
    },
  };
}
