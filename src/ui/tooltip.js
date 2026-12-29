import { el } from './dom.js';

const SHOW_DELAY_MS = 350;
const GAP = 8;

let nextId = 0;

/**
 * A card that explains a control while the pointer rests on it or the keyboard
 * reaches it. It lives in <body>, so a scrolling bar does not clip it.
 * @param {HTMLElement} control
 * @param {() => { name: string, what: string, how?: string, shortcut?: string }} read
 */
export function attachTooltip(control, read) {
  let card = null;
  let timer = null;

  function hide() {
    clearTimeout(timer);
    card?.remove();
    card = null;
    control.removeAttribute('aria-describedby');
    window.removeEventListener('keydown', onKey, true);
  }

  function onKey(event) {
    if (event.key === 'Escape') hide();
  }

  function show() {
    if (card || !control.isConnected) return;
    const { name, what, how, shortcut } = read();
    card = el('div', 'tooltip');
    card.id = `tooltip-${(nextId += 1)}`;
    card.setAttribute('role', 'tooltip');
    const title = el('div', 'tooltip__title', name);
    if (shortcut) title.appendChild(el('kbd', 'kbd', shortcut));
    card.append(title, el('div', undefined, what));
    if (how) card.appendChild(el('div', 'tooltip__how', how));
    document.body.appendChild(card);
    control.setAttribute('aria-describedby', card.id);
    const anchor = control.getBoundingClientRect();
    const left = Math.min(anchor.left, window.innerWidth - card.offsetWidth - GAP);
    card.style.left = `${Math.max(GAP, left)}px`;
    card.style.top = `${anchor.bottom + GAP}px`;
    window.addEventListener('keydown', onKey, true);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(show, SHOW_DELAY_MS);
  }

  control.addEventListener('pointerenter', schedule);
  control.addEventListener('pointerleave', hide);
  control.addEventListener('pointerdown', hide);
  control.addEventListener('focus', () => {
    if (control.matches(':focus-visible')) schedule();
  });
  control.addEventListener('blur', hide);
}
