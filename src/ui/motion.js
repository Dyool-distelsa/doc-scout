const STORAGE_KEY = 'json-scout.motion';

/** @typedef {'system'|'always'} MotionPreference */

/**
 * 'always' (the default) plays the animations even when the OS has them
 * turned off; 'system' follows the OS, for who picks it in Settings.
 * @returns {MotionPreference}
 */
export function getMotionPreference() {
  return document.documentElement.dataset.motion === 'system' ? 'system' : 'always';
}

/** Apply and persist the preference. @param {MotionPreference} preference */
export function applyMotion(preference) {
  document.documentElement.dataset.motion = preference;
  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // Storage may be unavailable; the preference still applies to this session.
  }
}

export function initMotion() {
  let stored = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Same as above: fall back to the default.
  }
  document.documentElement.dataset.motion = stored === 'system' ? 'system' : 'always';
}

/** Whether the OS asks for no animations. */
export function systemReducesMotion() {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/** Whether the app should skip animations right now. */
export function motionReduced() {
  return getMotionPreference() !== 'always' && systemReducesMotion();
}
