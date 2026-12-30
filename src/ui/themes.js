import { t } from '../i18n.js';
import { isHexColor, LOOK_COLORS } from './themeColors.js';

/**
 * The themes of the app, each with a look for the night and one for the day,
 * and the reading of those the user made.
 */

/**
 * @typedef {{
 *   id: string, name: string,
 *   dark: import('./themeColors.js').Look, light: import('./themeColors.js').Look,
 *   opacity?: number, corners?: number,
 * }} Theme
 */

export const DEFAULT_THEME = 'scout';
export const MAX_CUSTOM = 30;
export const MAX_NAME = 40;
export const OPACITY = Object.freeze({ min: 70, max: 100, usual: 100 });
export const CORNERS = Object.freeze({ min: 0, max: 16, usual: 8 });

/** A look from its three main colours, with the usual code colours unless it says others. */
const dark = (bg, text, accent, code) => ({ bg, text, accent, key: accent, string: '#7fd3a7', number: '#f0b072', keyword: '#d68cf0', ...code });
const light = (bg, text, accent, code) => ({ bg, text, accent, key: accent, string: '#1f8a55', number: '#b4581a', keyword: '#9a3fc0', ...code });

/** @type {ReadonlyArray<Theme>} */
export const THEMES = Object.freeze([
  {
    // Its colours are the ones of main.css, which draws it with no help.
    id: DEFAULT_THEME,
    name: 'Scout',
    dark: dark('#0f1012', '#e6e7ea', '#5e6ad2', { key: '#9aa4f5' }),
    light: light('#ffffff', '#1c1d21', '#5e6ad2', { key: '#4a55b8' }),
  },
  {
    id: 'graphite',
    name: t('Graphite'),
    dark: dark('#26282d', '#e2e4e9', '#8d9bff'),
    light: light('#f1f2f4', '#26282d', '#4a57c9'),
  },
  {
    id: 'ocean',
    name: t('Ocean'),
    dark: dark('#1a2738', '#dbe5f2', '#58b0ff', { keyword: '#c3a6ff' }),
    light: light('#f0f6fc', '#182a3d', '#1a6cc0'),
  },
  {
    id: 'forest',
    name: t('Forest'),
    dark: dark('#1e2b25', '#dde8e0', '#63c795', { string: '#e6cf86', keyword: '#8ecbf0' }),
    light: light('#f2f7f0', '#1d2b22', '#2b7a50', { string: '#8a6410', keyword: '#1d6fa8' }),
  },
  {
    id: 'plum',
    name: t('Plum'),
    dark: dark('#2a2135', '#ebe3f3', '#c493f7', { keyword: '#ff9dc0' }),
    light: light('#f9f4fd', '#2b2036', '#8640c4', { keyword: '#b8336f' }),
  },
  {
    id: 'coffee',
    name: t('Coffee'),
    dark: dark('#2c2521', '#eee4d9', '#e59d63', { number: '#8ccbd9', keyword: '#e8a0b4' }),
    light: light('#faf3e8', '#33281f', '#a1531a', { number: '#1c7485', keyword: '#a43a5a' }),
  },
]);

const cleanLook = (value, fallback) =>
  Object.fromEntries(LOOK_COLORS.map((name) => [name, isHexColor(value?.[name]) ? value[name].toLowerCase() : fallback[name]]));

const cleanNumber = (value, { min, max }) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : undefined;

/** A theme with only valid values: they end up in a style sheet. @returns {Theme} */
export function cleanTheme(value) {
  return {
    id: value.id,
    name: (typeof value.name === 'string' && value.name.trim().slice(0, MAX_NAME)) || t('My theme'),
    dark: cleanLook(value.dark, THEMES[0].dark),
    light: cleanLook(value.light, THEMES[0].light),
    opacity: cleanNumber(value.opacity, OPACITY),
    corners: cleanNumber(value.corners, CORNERS),
  };
}

/**
 * The themes the user made, from their stored text. What is damaged is left out.
 * @param {string|null|undefined} raw
 * @returns {Theme[]}
 */
export function parseCustomThemes(raw) {
  let list;
  try {
    list = JSON.parse(raw ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list
    .filter((item) => /^custom-[\w-]{1,40}$/.test(item?.id) && !seen.has(item.id) && seen.add(item.id))
    .slice(0, MAX_CUSTOM)
    .map(cleanTheme);
}
