import { el } from './dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The parts of the mark, as [path, colour], in a 128 × 128 box. */
export const MARK_PAGE = ['M52 20h14a44 44 0 0 1 0 88H38a8 8 0 0 1-8-8V42z', '#fff'];
export const MARK_FOLD = ['M52 20v14a8 8 0 0 1-8 8H30z', '#969dac'];
export const MARK_NEEDLE = [
  ['M65 35l12 30H53z', '#ff5a45'],
  ['M65 95l12-30H53z', '#14161c'],
];

/** One full-size layer of the mark. Shapes match src-tauri/icons/icon.svg. */
function layer(className, shapes) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 128 128');
  svg.setAttribute('class', className);
  for (const [d, fill] of shapes) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', fill);
    svg.append(path);
  }
  return svg;
}

/**
 * The app icon with a needle that CSS can turn. The needle is its own root
 * `<svg>`, not a `<g>`: only then does the browser animate it off the main
 * thread, so it keeps moving while a large file is being parsed.
 * @param {string} className
 * @returns {HTMLElement}
 */
export function createBrandMark(className) {
  const mark = el('span', `brand-mark ${className}`);
  mark.setAttribute('aria-hidden', 'true');
  mark.append(
    layer('brand-mark__page', [
      ['M28 0h72a28 28 0 0 1 28 28v72a28 28 0 0 1-28 28H28a28 28 0 0 1-28-28V28A28 28 0 0 1 28 0z', '#14161c'],
      MARK_PAGE,
      MARK_FOLD,
    ]),
    layer('brand-mark__needle', MARK_NEEDLE)
  );
  return mark;
}
