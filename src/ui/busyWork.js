/** From this many characters on, work on a document can take long enough to notice. */
export const LARGE_TEXT_CHARS = 1_000_000;

/**
 * Runs work that blocks the window under the loading animation when the text
 * is large. Work on a small text runs at once, as if this were not here.
 * @param {{
 *   show: (name: string, step?: string) => void,
 *   step: (text: string) => Promise<void>,
 *   hide: () => void,
 * }} overlay
 */
export function createBusyWork(overlay) {
  let busy = false;
  return {
    /** Whether something is running; a second request meanwhile is ignored. */
    isBusy: () => busy,
    /**
     * @param {{ length: number, name: string, step: string }} what `length` of
     *   the text in characters, the document's `name` and what is being done
     * @param {() => void} work
     * @returns {void|Promise<void>} a promise only when the animation is used
     */
    run({ length, name, step }, work) {
      if (busy) return undefined;
      if (length < LARGE_TEXT_CHARS) return work();
      busy = true;
      overlay.show(name, step);
      return overlay
        .step(step)
        .then(work)
        .finally(() => {
          busy = false;
          overlay.hide();
        });
    },
  };
}
