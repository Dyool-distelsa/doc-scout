import { isDarkColor, themeTokens } from './themeColors.js';
import { cleanTheme, DEFAULT_THEME, MAX_CUSTOM, parseCustomThemes, THEMES } from './themes.js';

/**
 * The theme in use: which one, its day or night look, and the themes the user
 * made. Applying one only writes CSS custom properties, so nothing is built
 * again and the editors follow by themselves.
 */

const MODE_KEY = 'json-scout:theme';
const THEME_KEY = 'json-scout.theme-name';
const CUSTOM_KEY = 'json-scout.custom-themes';

/** @typedef {'dark'|'light'} Mode */

let mode = 'dark';
let themeId = DEFAULT_THEME;
/** @type {import('./themes.js').Theme[]} */
let custom = [];
const listeners = new Set();

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** @returns {boolean} false when it could not be saved; it still applies to this session. */
function write(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export const listThemes = () => [...THEMES, ...custom];
export const isCustomTheme = (id) => custom.some((theme) => theme.id === id);
export const currentTheme = () => listThemes().find((theme) => theme.id === themeId) ?? THEMES[0];
/** @returns {Mode} */
export const currentMode = () => mode;
/** Which of its own two styles the code editor must start from. @returns {Mode} */
export const editorMode = () => (isDarkColor(currentTheme()[mode].bg) ? 'dark' : 'light');

function apply() {
  const theme = currentTheme();
  document.documentElement.setAttribute('data-theme', mode);
  let sheet = document.getElementById('theme-style');
  if (!sheet) {
    // A sheet, not inline properties: the colours of a Vault environment still win over it.
    sheet = document.createElement('style');
    sheet.id = 'theme-style';
    document.head.append(sheet);
  }
  const tokens = theme.id === DEFAULT_THEME ? {} : themeTokens(theme[mode], theme);
  sheet.textContent = `:root[data-theme] {${Object.entries(tokens).map(([name, value]) => `${name}:${value}`).join(';')}}`;
  for (const listener of listeners) listener();
}

/** Called after every change of theme. @param {() => void} listener */
export function onThemeChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** @param {Mode} next */
export function setMode(next) {
  mode = next;
  apply();
  return write(MODE_KEY, next);
}

/** Day to night and back, in the same theme. */
export const toggleTheme = () => setMode(mode === 'light' ? 'dark' : 'light');

/** @param {string} id */
export function setTheme(id) {
  themeId = id;
  apply();
  return write(THEME_KEY, id);
}

const saveCustom = () => write(CUSTOM_KEY, JSON.stringify(custom));

export const canCreateTheme = () => custom.length < MAX_CUSTOM;

/** A copy of the current theme, in use from now on. @param {string} name @returns {boolean} whether it was saved */
export function createTheme(name) {
  if (!canCreateTheme()) return false;
  const id = `custom-${Date.now().toString(36)}-${custom.length}`;
  custom = [...custom, cleanTheme({ ...currentTheme(), id, name })];
  const saved = saveCustom();
  return setTheme(id) && saved;
}

/**
 * Change a theme of the user. `patch.look` holds colours of the look in use.
 * @param {string} id
 * @param {{ name?: string, opacity?: number, corners?: number, look?: Partial<import('./themeColors.js').Look> }} patch
 */
export function updateTheme(id, { look, ...patch }) {
  custom = custom.map((theme) =>
    theme.id === id ? cleanTheme({ ...theme, ...patch, [mode]: { ...theme[mode], ...look } }) : theme
  );
  apply();
  return saveCustom();
}

/** @param {string} id */
export function deleteTheme(id) {
  custom = custom.filter((theme) => theme.id !== id);
  const saved = saveCustom();
  return (themeId === id ? setTheme(DEFAULT_THEME) : true) && saved;
}

export function initTheme() {
  mode = read(MODE_KEY) === 'light' ? 'light' : 'dark';
  custom = parseCustomThemes(read(CUSTOM_KEY));
  themeId = read(THEME_KEY) ?? DEFAULT_THEME;
  // One that no longer exists: say so, rather than keep a name of nothing.
  if (!listThemes().some((theme) => theme.id === themeId)) themeId = DEFAULT_THEME;
  apply();
}
