import { BACKEND_ES, ES } from './i18n.es.js';

/**
 * The language of the interface. Texts are written in English where they are
 * used, wrapped in `t`, and i18n.es.js holds their Spanish version.
 *
 * The language is settled once, when the app starts: many texts are built
 * then, so a change in Settings waits for the next start.
 */

const STORAGE_KEY = 'json-scout.language';

/** @typedef {'system'|'en'|'es'} LanguagePreference */

/** @returns {LanguagePreference} */
export function getLanguagePreference() {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    return stored === 'en' || stored === 'es' ? stored : 'system';
  } catch {
    return 'system';
  }
}

/**
 * Keep the preference for the next start.
 * @param {LanguagePreference} preference
 * @returns {boolean} false when it could not be saved
 */
export function saveLanguagePreference(preference) {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, preference);
    return true;
  } catch {
    return false;
  }
}

/** @param {LanguagePreference} preference @returns {'en'|'es'} */
export function resolveLanguage(preference) {
  if (preference !== 'system') return preference;
  // Outside a page (the node tests) the system language is not the user's choice.
  if (typeof document === 'undefined') return 'en';
  return /^es\b/i.test(globalThis.navigator?.language ?? '') ? 'es' : 'en';
}

/** The language of this run. */
export const language = resolveLanguage(getLanguagePreference());

const fill = (template, args) => template.replace(/\{(\d+)\}/g, (hole, index) => (index in args ? String(args[index]) : hole));

/** Backend messages as patterns: each {0} becomes a group. */
const backendPatterns = Object.entries(BACKEND_ES).map(([source, target]) => {
  const pattern = source.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d+\}/g, '([\\s\\S]*?)');
  return { pattern: new RegExp(`^${pattern}$`), target };
});

/**
 * A message of the Rust side in the language of the interface. Anything that
 * is not one of them comes back as it is.
 * @template T
 * @param {T} message
 * @param {'en'|'es'} [to]
 * @returns {T|string}
 */
export function translateBackend(message, to = language) {
  if (to === 'en') return message;
  const text = message instanceof Error ? message.message : message;
  if (typeof text !== 'string') return message;
  for (const { pattern, target } of backendPatterns) {
    const match = pattern.exec(text);
    if (match) return fill(target, match.slice(1).map((part) => translateBackend(part, to)));
  }
  return message;
}

/**
 * `source` in `to`, with {0}, {1}… filled in.
 * @param {'en'|'es'} to
 * @param {string} source the English text
 * @param {...*} args
 */
export function translate(to, source, ...args) {
  if (to === 'en') return fill(source, args);
  const entry = ES[source] ?? source;
  if (typeof entry === 'function') return entry(...args);
  return fill(entry, args.map((arg) => translateBackend(arg, to)));
}

/** `source` in the language of the interface. @param {string} source @param {...*} args */
export function t(source, ...args) {
  return translate(language, source, ...args);
}

/** Translate the texts written in index.html. */
export function translatePage() {
  document.documentElement.lang = language;
  if (language === 'en') return;
  for (const node of document.querySelectorAll('#app *, #toast-container')) {
    const text = node.textContent.trim();
    if (node.childElementCount === 0 && Object.hasOwn(ES, text)) node.textContent = t(text);
    for (const name of ['title', 'aria-label']) {
      const value = node.getAttribute(name);
      if (value !== null && Object.hasOwn(ES, value)) node.setAttribute(name, t(value));
    }
  }
}
