import { EditorState, Compartment, Facet, StateEffect, StateField } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  drawSelection,
  Decoration,
  ViewPlugin,
  placeholder,
} from '@codemirror/view';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { yaml } from '@codemirror/lang-yaml';
import {
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
  HighlightStyle,
  bracketMatching,
  StreamLanguage,
  syntaxTree,
} from '@codemirror/language';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import { linter, lintGutter } from '@codemirror/lint';
import { validateJson } from '../tools/validate.js';
import { parseEnv } from '../tools/env.js';
import { linkFromPaste, tableFromCells } from '../tools/markdownEdit.js';
import { inspectYaml } from '../tools/yamlDocument.js';
import { resolveLineColumnOffset } from './editorPosition.js';
import { shouldProcessPaste } from './pasteRules.js';
import { logHighlight } from './logHighlight.js';
import { editorPhrases } from './editorPhrases.js';

const themeCompartment = new Compartment();
const readOnlyCompartment = new Compartment();
/** Per-document language, with its linter when it has one. */
const languageCompartment = new Compartment();

/** Covers `.env` values when on (see `setSecretsHidden`). */
const secretsCompartment = new Compartment();

/** The kind of the document a state holds (see ui/docKind.js). */
const docKind = Facet.define({ combine: (values) => values[0] ?? 'json' });

/** @param {import('./docKind.js').DocKind} kind */
function languageFor(kind) {
  if (kind === 'markdown') return [docKind.of(kind), markdown()];
  if (kind === 'yaml') return [docKind.of(kind), lintGutter(), linter(yamlLintSource), yaml()];
  if (kind === 'env') return [docKind.of(kind), lintGutter(), linter(envLintSource), envLanguage];
  if (kind === 'text') return [docKind.of(kind), logHighlight];
  return [docKind.of('json'), lintGutter(), linter(jsonLintSource), json()];
}

/** `.env` highlighting: comments, names, `=` and values with their `${...}`. */
const envLanguage = StreamLanguage.define({
  name: 'env',
  startState: () => ({ inValue: false, quote: null }),
  token(stream, state) {
    if (stream.sol() && !state.quote) state.inValue = false;
    if (!state.inValue) {
      if (stream.eatSpace()) return null;
      if (stream.peek() === '#') {
        stream.skipToEnd();
        return 'comment';
      }
      if (stream.match(/^export(?=\s)/)) return 'keyword';
      if (stream.match(/^[A-Za-z_][\w.-]*(?=\s*=)/)) return 'propertyName';
      if (stream.match(/^=\s*/)) {
        state.inValue = true;
        const quote = stream.peek();
        if (quote && '"\'`'.includes(quote)) {
          stream.next();
          state.quote = quote;
        }
        return 'punctuation';
      }
      stream.skipToEnd();
      return null;
    }
    if (stream.match(/^\$\{[^}]*\}/)) return 'number';
    if (!state.quote && stream.match(/^\s+#.*/)) return 'comment';
    const ch = stream.next();
    if (ch === '\\' && state.quote === '"') stream.next();
    else if (ch === state.quote) {
      state.quote = null;
      return 'punctuation';
    }
    return 'string';
  },
  languageData: { commentTokens: { line: '#' } },
});

/**
 * Editor colours: the custom properties of the theme in use (see ui/theme.js),
 * so changing the theme needs nothing from CodeMirror.
 */
const palette = {
  bg: 'var(--color-bg)',
  bgAlt: 'var(--color-bg-alt)',
  text: 'var(--color-text)',
  dim: 'var(--color-text-dim)',
  accent: 'var(--color-accent-text)',
  activeLine: 'var(--code-active-line)',
  activeGutter: 'var(--code-active-gutter)',
  selection: 'var(--code-selection)',
  match: 'color-mix(in srgb, var(--color-warning) 24%, transparent)',
  tooltipBg: 'var(--color-bg-elevated)',
  border: 'var(--color-border-strong)',
  key: 'var(--code-key)',
  string: 'var(--code-string)',
  number: 'var(--code-number)',
  keyword: 'var(--code-keyword)', // true / false / null
  punctuation: 'var(--code-punctuation)',
};

function buildTheme(p, dark) {
  return EditorView.theme(
    {
      '&': { color: p.text, backgroundColor: p.bg },
      '.cm-content': { caretColor: p.accent },
      '.cm-cursor, .cm-dropCursor': { borderLeftColor: p.accent },
      '.cm-gutters': { backgroundColor: p.bg, color: p.dim, border: 'none' },
      '.cm-activeLine': { backgroundColor: p.activeLine },
      '.cm-activeLineGutter': { backgroundColor: p.activeGutter, color: p.text },
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection':
        { backgroundColor: `${p.selection} !important` },
      '.cm-selectionMatch': { backgroundColor: p.match },
      '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
        backgroundColor: p.selection,
        outline: 'none',
      },
      '.cm-tooltip': {
        backgroundColor: p.tooltipBg,
        color: p.text,
        border: `1px solid ${p.border}`,
        borderRadius: '6px',
      },
      '.cm-panels': { backgroundColor: p.bgAlt, color: p.text },
    },
    { dark }
  );
}

function buildHighlight(p) {
  return HighlightStyle.define([
    { tag: t.propertyName, color: p.key },
    { tag: t.string, color: p.string },
    { tag: t.number, color: p.number },
    { tag: [t.bool, t.null, t.keyword], color: p.keyword },
    { tag: t.comment, color: p.dim, fontStyle: 'italic' },
    { tag: [t.punctuation, t.separator, t.brace, t.squareBracket], color: p.punctuation },
    // Markdown
    { tag: t.heading, color: p.key, fontWeight: '600' },
    { tag: t.strong, fontWeight: '700' },
    { tag: t.emphasis, fontStyle: 'italic' },
    { tag: t.strikethrough, textDecoration: 'line-through' },
    { tag: [t.link, t.url], color: p.accent },
    { tag: t.monospace, color: p.string },
    { tag: t.quote, color: p.dim, fontStyle: 'italic' },
    { tag: [t.processingInstruction, t.contentSeparator], color: p.punctuation },
  ]);
}

// `dark` only picks which of CodeMirror's own defaults fill in the rest.
const highlight = syntaxHighlighting(buildHighlight(palette));
const darkPalette = [buildTheme(palette, true), highlight];
const lightPalette = [buildTheme(palette, false), highlight];

/**
 * A CodeMirror lint source that runs our own strict JSON validator and
 * maps its line/column error into a CodeMirror diagnostic range.
 */
function jsonLintSource(view) {
  const text = view.state.doc.toString();
  if (text.trim() === '') return [];
  const result = validateJson(text);
  if (result.valid) return [];

  return [diagnosticAt(view.state.doc, result.error)];
}

/** Lint source for YAML: its first syntax error. */
function yamlLintSource(view) {
  const { error } = inspectYaml(view.state.doc.toString());
  return error ? [diagnosticAt(view.state.doc, error)] : [];
}

/** Lint source for `.env`: whole lines, as its problems have no column. */
function envLintSource(view) {
  const { doc } = view.state;
  return parseEnv(doc.toString()).problems.map(({ line, severity, message }) => {
    const { from, to } = doc.line(Math.min(line, doc.lines));
    return { from, to, severity, message };
  });
}

const secretMark = Decoration.mark({ class: 'cm-secret' });

/** Marks every `.env` value; the stylesheet draws them as dots, so they can still be edited. */
const secretsPlugin = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = this.mark(view.state);
    }
    update(update) {
      if (update.docChanged || update.startState.facet(docKind) !== update.state.facet(docKind)) {
        this.decorations = this.mark(update.state);
      }
    }
    mark(state) {
      if (state.facet(docKind) !== 'env') return Decoration.none;
      const ranges = [];
      for (const { line, endLine, column } of parseEnv(state.doc.toString()).entries) {
        const from = state.doc.line(line).from + column;
        const to = state.doc.line(endLine).to;
        if (from < to) ranges.push(secretMark.range(from, to));
      }
      return Decoration.set(ranges);
    }
  },
  { decorations: (plugin) => plugin.decorations }
);

/** @type {import('@codemirror/state').StateEffectType<import('./compareMarks.js').CompareMark[]>} */
const setCompareMarksEffect = StateEffect.define();

/** Colours of Diff mode; they follow the text until the next comparison. */
const compareField = StateField.define({
  create: () => Decoration.none,
  update(decorations, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setCompareMarksEffect)) return compareDecorations(transaction.state.doc, effect.value);
    }
    return decorations.map(transaction.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

const compareLine = {
  only: Decoration.line({ class: 'cm-compare-line cm-compare-line--only' }),
  changed: Decoration.line({ class: 'cm-compare-line cm-compare-line--changed' }),
};
const comparePart = Decoration.mark({ class: 'cm-compare-part' });

function compareDecorations(doc, marks) {
  const ranges = [];
  for (const { line, type, from, to } of marks) {
    if (line > doc.lines) break;
    const { from: start } = doc.line(line);
    ranges.push(compareLine[type].range(start));
    if (from !== undefined) ranges.push(comparePart.range(start + from, start + to));
  }
  return Decoration.set(ranges);
}

/** One character of error at a 1-based line and column. */
function diagnosticAt(doc, { line, column, message }) {
  const clampedLine = Math.min(Math.max(line, 1), doc.lines);
  const lineInfo = doc.line(clampedLine);
  const from = Math.min(lineInfo.from + Math.max(column - 1, 0), lineInfo.to);
  const to = Math.min(from + 1, lineInfo.to);

  return { from, to, severity: 'error', message };
}

/**
 * Callbacks of each editor view. The change and paste listeners below are
 * part of every document state but look the callbacks up by the view showing
 * the state, so a document can move between editors (a tab shown in the
 * compare pane) and still report to the editor it is in.
 * @type {WeakMap<EditorView, { onChange?: () => void, onPaste?: (text: string) => string | null }>}
 */
const viewCallbacks = new WeakMap();

const updateListener = EditorView.updateListener.of((update) => {
  // Deliberately does NOT pass the document text here: doing so would
  // call `doc.toString()` (materializing the whole document as a JS
  // string) on every single keystroke, even though `onChange` only
  // needs to know *that* the document changed. Callers that need the
  // text can call `getContent()` themselves, ideally from debounced
  // work rather than on every change.
  const onChange = viewCallbacks.get(update.view)?.onChange;
  if (update.docChanged && typeof onChange === 'function') {
    onChange();
  }
});

/** Markdown: an address pasted over text links it, spreadsheet cells become a table. */
function pasteMarkdown(event, view) {
  const { ranges, main } = view.state.selection;
  if (ranges.length !== 1) return false;
  for (let node = syntaxTree(view.state).resolveInner(main.from, -1); node; node = node.parent) {
    if (/Code/.test(node.name)) return false;
  }
  const pasted = event.clipboardData?.getData('text/plain') ?? '';
  const insert = linkFromPaste(view.state.sliceDoc(main.from, main.to), pasted) ?? tableFromCells(pasted);
  if (insert === null) return false;
  event.preventDefault();
  view.dispatch({ ...view.state.replaceSelection(insert), scrollIntoView: true, userEvent: 'input.paste' });
  return true;
}

const pasteHandler = EditorView.domEventHandlers({
  paste(event, view) {
    if (!view.state.readOnly && view.state.facet(docKind) === 'markdown') return pasteMarkdown(event, view);
    const onPaste = viewCallbacks.get(view)?.onPaste;
    // The paste pipeline repairs and formats JSON: any other kind pastes as typed.
    if (typeof onPaste !== 'function' || view.state.readOnly || view.state.facet(docKind) !== 'json') {
      return false;
    }
    const { ranges, main } = view.state.selection;
    if (ranges.length !== 1 || !shouldProcessPaste(view.state.doc.length, main.from, main.to)) {
      return false;
    }
    const pasted = event.clipboardData?.getData('text/plain') ?? '';
    const replacement = onPaste(pasted);
    if (replacement === null || replacement === undefined) return false;
    event.preventDefault();
    // A normal transaction: the update listener above fires `onChange`
    // exactly as it does for typing, so lint/tree refresh is unchanged.
    view.dispatch({
      changes: { from: main.from, to: main.to, insert: replacement },
      selection: { anchor: main.from + replacement.length },
      scrollIntoView: true,
      userEvent: 'input.paste',
    });
    return true;
  },
});

/**
 * Create a CodeMirror 6 editor for the document kinds of docKind.js.
 * @param {HTMLElement} parent
 * @param {{ doc?: string, emptyHint?: string, theme?: 'dark'|'light', readOnly?: boolean, onChange?: () => void,
 *   onPaste?: (text: string) => string | null }} [options]
 *   `emptyHint` shows while the document is empty.
 *   `onPaste` is offered pasted plain text only when the paste would replace
 *   the whole document; return replacement text to use it instead of the raw
 *   paste, or null to let the default paste happen.
 */
export function createEditor(parent, options = {}) {
  const { doc = '', emptyHint = '', theme = 'dark', readOnly = false, onChange, onPaste } = options;

  let currentTheme = theme;
  let currentReadOnly = readOnly;
  let secretsHidden = false;
  const secrets = () => (secretsHidden ? secretsPlugin : []);
  const buildState = (text, kind = 'json') => EditorState.create({
    doc: text,
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      foldGutter(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      languageCompartment.of(languageFor(kind)),
      keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, ...searchKeymap, indentWithTab]),
      themeCompartment.of(currentTheme === 'light' ? lightPalette : darkPalette),
      readOnlyCompartment.of(EditorState.readOnly.of(currentReadOnly)),
      secretsCompartment.of(secrets()),
      compareField,
      EditorState.phrases.of(editorPhrases),
      updateListener,
      pasteHandler,
      emptyHint ? placeholder(emptyHint) : [],
      EditorView.lineWrapping,
      // Faults inside the editor's own plugins reach the error log this way.
      EditorView.exceptionSink.of((err) => window.reportError?.(err)),
    ],
  });

  const view = new EditorView({ state: buildState(doc), parent });
  viewCallbacks.set(view, { onChange, onPaste });

  return {
    view,
    getContent: () => view.state.doc.toString(),
    setContent: (text) => {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
      });
    },
    /**
     * A fresh, independent document state (own undo history and selection)
     * for another open document. Shown with `setState`.
     * @param {string} text
     * @param {import('./docKind.js').DocKind} [kind]
     */
    createState: (text, kind) => buildState(text, kind),
    /** The kind of the shown document. */
    getKind: () => view.state.facet(docKind),
    /**
     * Switch the shown document to another language (it keeps its text,
     * undo history and selection).
     * @param {import('./docKind.js').DocKind} kind
     */
    setKind: (kind) => {
      // Reconfiguring re-parses the whole document, so not for the same kind.
      if (view.state.facet(docKind) === kind) return;
      view.dispatch({ effects: languageCompartment.reconfigure(languageFor(kind)) });
    },
    /** The shown document's whole state, to stash while another is shown. */
    getState: () => view.state,
    /**
     * Show a state from `createState`/`getState`. Does not fire `onChange`.
     * The theme and read-only setting follow the editor, not the state.
     */
    setState: (nextState) => {
      view.setState(nextState);
      view.dispatch({
        effects: [
          themeCompartment.reconfigure(currentTheme === 'light' ? lightPalette : darkPalette),
          readOnlyCompartment.reconfigure(EditorState.readOnly.of(currentReadOnly)),
          secretsCompartment.reconfigure(secrets()),
          setCompareMarksEffect.of([]),
        ],
      });
    },
    setTheme: (nextTheme) => {
      if (nextTheme === currentTheme) return;
      currentTheme = nextTheme;
      view.dispatch({
        effects: themeCompartment.reconfigure(nextTheme === 'light' ? lightPalette : darkPalette),
      });
    },
    setReadOnly: (value) => {
      currentReadOnly = value;
      view.dispatch({ effects: readOnlyCompartment.reconfigure(EditorState.readOnly.of(value)) });
    },
    /** Cover or show the values of `.env` documents, this one and the next ones. */
    setSecretsHidden: (hidden) => {
      secretsHidden = hidden;
      view.dispatch({ effects: secretsCompartment.reconfigure(secrets()) });
    },
    /**
     * Colour the lines that differ from the other document of Diff mode.
     * @param {import('./compareMarks.js').CompareMark[]} marks sorted by line; none clears them
     */
    setCompareMarks: (marks) => {
      if (marks.length === 0 && view.state.field(compareField).size === 0) return;
      view.dispatch({ effects: setCompareMarksEffect.of(marks) });
    },
    /**
     * Rewrite the lines the selection touches, or the whole document when
     * nothing is selected.
     * @param {(text: string) => string} change
     */
    changeLines: (change) => {
      const { doc, selection } = view.state;
      const { from, to, empty } = selection.main;
      const start = empty ? 0 : doc.lineAt(from).from;
      const end = empty ? doc.length : doc.lineAt(to).to;
      const insert = change(doc.sliceString(start, end));
      view.dispatch({
        changes: { from: start, to: end, insert },
        selection: empty ? undefined : { anchor: start, head: start + insert.length },
      });
    },
    getCursorPosition: () => {
      const pos = view.state.selection.main.head;
      const line = view.state.doc.lineAt(pos);
      return { line: line.number, column: pos - line.from + 1 };
    },
    /**
     * Move the cursor to a 1-based (line, column) position, scroll it into
     * view and focus the editor. Out-of-range values are clamped (via
     * resolveLineColumnOffset) rather than throwing, so a stale or
     * off-by-one error position from a validator can never crash this.
     * @param {number} line - 1-based line number
     * @param {number} column - 1-based column number
     */
    goToLineColumn: (line, column) => {
      const offset = resolveLineColumnOffset(view.state.doc.toString(), line, column);
      view.dispatch({
        selection: { anchor: offset, head: offset },
        scrollIntoView: true,
      });
      view.focus();
    },
    destroy: () => view.destroy(),
  };
}
