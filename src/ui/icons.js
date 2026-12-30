/** Line icons of the tools, drawn on a 24×24 grid with the text colour. */
const PATHS = {
  format: 'M4 6h16M8 12h12M8 18h8',
  minify: 'M4 12h16M12 3v5m-3-2 3 3 3-3M12 21v-5m-3 2 3-3 3 3',
  validate: 'M5 12.5l4.5 4.5L19 7.5',
  repair: 'M14.5 6.5a4 4 0 0 1 5-1l-3 3 .5 2 2 .5 3-3a4 4 0 0 1-5.500 4.500L9 20a2.100 2.100 0 0 1-3-3l7.500-7.500a4 4 0 0 1 1-3z',
  sort: 'M7 4v16m-3-3 3 3 3-3M14 6h7M14 12h5M14 18h3',
  escape: 'M9 5 5 19M14 9h6v6M20 9l-7 7',
  unescape: 'M9 5 5 19M20 15h-6V9M14 15l7-7',
  outline: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  table: 'M4 5h16v14H4zM4 10h16M10 5v14',
  hide: 'M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6zM4 4l16 16',
  diff: 'M4 5h6v14H4zM14 5h6v14h-6zM17 10v4M15.500 12h3',
  query: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.500 4.500',
  convert: 'M4 8h14m-4-4 4 4-4 4M20 16H6m4-4-4 4 4 4',
  filter: 'M4 5h16l-6 7.500V19l-4-2v-4.500z',
  tree: 'M5 4v14h5M5 10h5M13 10h6M13 18h6M9 4h6',
  dedupe: 'M8 8h12v12H8zM4 16V4h12M12 14h4',
  trim: 'M4 6h10M4 12h7M4 18h10M19 5v14',
  stats: 'M5 20v-7M12 20V4M19 20v-11',
  preview: 'M4 5h16v14H4zM12 5v14',
  paste: 'M9 4h6v3H9zM7 5H5v15h14V5h-2',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  close: 'M6 6l12 12M18 6 6 18',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .8-1 1.700M12 16.800h.01',
};

/**
 * @param {keyof typeof PATHS} name
 * @returns {SVGSVGElement} decorative: the control it sits in carries the name
 */
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.appendChild(path);
  return svg;
}
