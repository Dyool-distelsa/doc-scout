/**
 * Colour rules of the themes. A theme only says a few colours; every other one
 * comes from them here, and any that would be hard to read is adjusted.
 */

/** @typedef {{ bg: string, text: string, accent: string, key: string, string: string, number: string, keyword: string }} Look colours as #rrggbb */

export const LOOK_COLORS = Object.freeze(['bg', 'text', 'accent', 'key', 'string', 'number', 'keyword']);

export const isHexColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** `share` (0 to 1) of `over` on `base`. */
export function mix(base, over, share) {
  const top = channels(over);
  return `#${channels(base).map((value, i) => Math.round(value + (top[i] - value) * share).toString(16).padStart(2, '0')).join('')}`;
}

const fade = (hex, alpha) => `rgba(${channels(hex).join(', ')}, ${alpha})`;

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(hex) {
  const [r, g, b] = channels(hex).map((value) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a, b) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Whether light text reads better on it than dark text. */
export const isDarkColor = (hex) => contrast(hex, '#ffffff') > contrast(hex, '#000000');

/** `color`, moved towards white or black only as far as it takes to read on `background`. */
export function readable(color, background, ratio = 4.5, dark = isDarkColor(background)) {
  const pole = dark ? '#ffffff' : '#000000';
  for (let share = 0; share < 1; share += 0.04) {
    const tried = mix(color, pole, share);
    if (contrast(tried, background) >= ratio) return tried;
  }
  return pole;
}

const onColor = (hex) => (contrast(hex, '#ffffff') >= 4.5 || isDarkColor(hex) ? '#ffffff' : '#14161c');

/**
 * Every CSS custom property that a look sets.
 * @param {Look} look
 * @param {{ opacity?: number, corners?: number }} [surface] opacity of menus and dialogs in %, corner radius in px
 * @returns {Record<string, string>}
 */
export function themeTokens(look, { opacity, corners } = {}) {
  const { bg } = look;
  const dark = isDarkColor(bg);
  const alt = dark ? mix(bg, '#ffffff', 0.035) : mix(bg, '#000000', 0.035);
  const elevated = mix(bg, '#ffffff', dark ? 0.07 : 0.6);
  // The surface where text has it hardest: what reads there reads on all three.
  const surface = dark ? elevated : alt;
  const on = (color, ratio) => readable(color, surface, ratio, dark);
  const text = on(look.text, 7);
  const accentText = on(look.accent);
  const ink = dark ? '#ffffff' : '#000000';
  const error = on(dark ? '#eb5757' : '#d13d3d');
  const tokens = {
    '--color-bg': bg,
    '--color-bg-alt': alt,
    '--color-bg-elevated': elevated,
    '--color-bg-hover': fade(ink, 0.05),
    '--color-bg-active': fade(ink, 0.09),
    '--color-border': fade(ink, dark ? 0.1 : 0.11),
    '--color-border-strong': fade(ink, dark ? 0.18 : 0.2),
    '--color-text': text,
    '--color-text-dim': on(mix(text, bg, 0.38)),
    '--color-accent': look.accent,
    '--color-accent-hover': mix(look.accent, ink, 0.12),
    '--color-accent-text': accentText,
    '--color-on-accent': onColor(look.accent),
    '--color-success': on(dark ? '#4cb782' : '#2a9461'),
    '--color-error': error,
    '--color-on-error': onColor(error),
    '--color-warning': on(dark ? '#e2b340' : '#9a6212'),
    '--color-scrollbar': fade(ink, 0.18),
    '--color-scrollbar-hover': fade(ink, 0.32),
    '--focus-ring-color': accentText,
    '--vault-dev': on(dark ? '#739bff' : '#3457c5'),
    '--code-key': on(look.key),
    '--code-string': on(look.string),
    '--code-number': on(look.number),
    '--code-keyword': on(look.keyword),
    '--code-punctuation': on(mix(text, bg, 0.5), 3),
    '--code-active-line': fade(ink, 0.04),
    '--code-active-gutter': fade(ink, 0.07),
    '--code-selection': fade(look.accent, dark ? 0.38 : 0.24),
  };
  if (opacity !== undefined) {
    tokens['--menu-opacity'] = tokens['--dialog-opacity'] = `${opacity}%`;
    tokens['--dialog-filter'] = opacity < 100 ? 'blur(14px) saturate(140%)' : 'none';
  }
  if (corners !== undefined) {
    tokens['--radius-sm'] = `${corners * 0.5}px`;
    tokens['--radius-md'] = `${corners * 0.75}px`;
    tokens['--radius-lg'] = `${corners}px`;
  }
  return tokens;
}
