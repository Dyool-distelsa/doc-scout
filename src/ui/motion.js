const STORAGE_KEY = 'json-scout.motion';

/** @typedef {'system'|'always'} MotionPreference */

/**
 * 'system' (the default) follows the OS setting that turns animations off;
 * 'always' plays them anyway, because the user asked for it in Settings.
 * @returns {MotionPreference}
 */
export function getMotionPreference() {
  return document.documentElement.dataset.motion === 'always' ? 'always' : 'system';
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
    // Same as above: fall back to the system setting.
  }
  document.documentElement.dataset.motion = stored === 'always' ? 'always' : 'system';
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
