import { Decoration, ViewPlugin } from '@codemirror/view';
import { findLogLevel } from '../tools/logLevels.js';

/** How much of a line is looked at: the level comes early, and a line can be megabytes long. */
const MAX_LINE = 400;

const words = {};
const lines = {};
for (const level of ['error', 'warn', 'info', 'debug']) {
  words[level] = Decoration.mark({ class: `cm-log-level cm-log-level--${level}` });
}
for (const level of ['error', 'warn']) lines[level] = Decoration.line({ class: `cm-log-line--${level}` });

/** Colours the level of each log line, and tints those with errors and warnings. Only what is on screen. */
export const logHighlight = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = this.mark(view);
    }
    update(update) {
      if (update.docChanged || update.viewportChanged) this.decorations = this.mark(update.view);
    }
    mark({ state, visibleRanges }) {
      const ranges = [];
      let done = -1;
      for (const { from, to } of visibleRanges) {
        for (let line = state.doc.lineAt(Math.max(from, done + 1)); ; line = state.doc.lineAt(line.to + 1)) {
          if (line.from > done) {
            const hit = findLogLevel(line.text.slice(0, MAX_LINE));
            if (hit) {
              if (lines[hit.level]) ranges.push(lines[hit.level].range(line.from));
              ranges.push(words[hit.level].range(line.from + hit.from, line.from + hit.to));
            }
            done = line.to;
          }
          if (line.to >= to || line.to >= state.doc.length) break;
        }
        if (done >= state.doc.length) break;
      }
      return Decoration.set(ranges, true);
    }
  },
  { decorations: (plugin) => plugin.decorations }
);
