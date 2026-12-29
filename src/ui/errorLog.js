/** Entries written per session, so an error that repeats cannot fill the log. */
const MAX_ENTRIES = 50;

/**
 * Whether an error is a fault of the app and not of what it was given. Invalid
 * text raises a SyntaxError or a plain Error, whose message may quote the document.
 */
export function isUnexpected(err) {
  return err instanceof TypeError || err instanceof RangeError || err instanceof ReferenceError;
}

/**
 * Describes errors for the log file: when, which build, what was being done and
 * where it failed. Never the text of a document.
 * @param {{
 *   write: (entry: string) => Promise<unknown>,
 *   describe: () => string,
 *   now?: () => Date,
 * }} deps `describe` says which build and what kind of document
 */
export function createErrorLog({ write, describe, now = () => new Date() }) {
  const seen = new Set();

  /** @param {string} where what was being done  @param {unknown} err */
  function record(where, err) {
    const what = (err instanceof Error && err.stack) || String(err);
    const key = `${where}\n${what}`;
    if (seen.has(key) || seen.size >= MAX_ENTRIES) return;
    seen.add(key);
    // The log is a help, never another failure.
    Promise.resolve()
      .then(() => write(`${now().toISOString()} | ${describe()} | ${where}\n${what}`))
      .catch(() => {});
  }

  return {
    record,
    /** Log the errors nobody caught. @param {Window} target */
    watch(target) {
      const onUncaught = (err) => {
        // Of other errors only the kind is kept, as their message may quote the document.
        if (err) record('uncaught', isUnexpected(err) ? err : `${err.name ?? typeof err} (message left out)`);
      };
      // An `error` event without an error is a browser notice, not a failure.
      target.addEventListener('error', (event) => onUncaught(event.error));
      target.addEventListener('unhandledrejection', (event) => onUncaught(event.reason));
    },
  };
}
