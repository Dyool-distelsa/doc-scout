/**
 * Every tool of the app and what it does, in one place: the tool strip, its
 * tooltips, the hint over each panel and the Tools page of Help all read it.
 *
 * @typedef {{
 *   name: string,
 *   what: string,
 *   how?: string,
 *   icon: string,
 *   action?: string,
 *   tab?: string,
 *   group?: number,
 * }} Tool
 *   `what` is one sentence; `how` adds an example or a detail. A tool with an
 *   `action` or a `tab` can be run: the action by its handler, the tab by
 *   showing that panel. Tools with a `group` get a button in the strip, with a
 *   divider between groups; the others are found where `how` says.
 */

const DIFF = {
  name: 'Diff',
  icon: 'diff',
  action: 'diffToggle',
  tab: 'diff',
  group: 9,
  what: 'Compares this document with another tab or file, side by side.',
  how: 'Click it, pick the other document, and the Diff panel lists what changed.',
};

const OUTLINE = { name: 'Outline', icon: 'outline', tab: 'outline' };

const TREE = {
  name: 'Tree',
  icon: 'tree',
  tab: 'tree',
  what: 'Shows the document as folders you can open and close.',
  how: 'Click a value to copy its path.',
};

const QUERY = {
  name: 'Query',
  icon: 'query',
  tab: 'query',
  group: 8,
  what: 'Finds values inside the document.',
  how: 'Write a path such as items[0].name, or a filter such as { "status": "active" }.',
};

const convert = (to) => ({
  name: 'Convert',
  icon: 'convert',
  tab: 'convert',
  group: 8,
  what: `Turns this document into ${to}.`,
  how: 'Your document stays as it is: copy the result or open it in a new tab.',
});

/** @type {Record<import('./docKind.js').DocKind, Tool[]>} */
export const TOOLS = {
  json: [
    { name: 'Format', icon: 'format', action: 'format', group: 1, what: 'Spreads the JSON over several lines so it is easy to read.', how: 'The selector at the end of the tools bar sets the indentation.' },
    { name: 'Minify', icon: 'minify', action: 'minify', group: 1, what: 'Puts the JSON on one line, without spaces, so it takes less room.' },
    { name: 'Validate', icon: 'validate', action: 'validate', group: 1, what: 'Checks the JSON and points to the first error.' },
    { name: 'Repair', icon: 'repair', action: 'repair', group: 1, what: 'Fixes broken JSON: missing quotes or commas, trailing commas, comments.' },
    { name: 'Sort Keys', icon: 'sort', action: 'sortKeys', group: 1, what: 'Orders the keys of every object from A to Z.' },
    { name: 'Escape', icon: 'escape', action: 'escape', group: 2, what: 'Turns the text into a JSON string, ready to paste inside another JSON.', how: 'For example, {"a":1} becomes {\\"a\\":1}.' },
    { name: 'Unescape', icon: 'unescape', action: 'unescape', group: 2, what: 'Does the opposite of Escape: takes the backslashes out.' },
    QUERY,
    convert('YAML, CSV or .env'),
    DIFF,
    TREE,
    { name: 'Stats', icon: 'stats', tab: 'stats', what: 'Counts keys, values and depth, and shows the size.' },
    { name: 'Clean on paste', icon: 'paste', what: 'Paste JSON into an empty document and it is repaired, sorted and formatted for you.' },
  ],
  markdown: [
    { name: 'Table of Contents', icon: 'outline', action: 'contents', group: 1, what: 'Inserts a list of links to every heading, or updates the one already there.' },
    { name: 'Align Tables', icon: 'table', action: 'format', group: 1, what: 'Lines up the columns of every table, so the source is easy to read.' },
    DIFF,
    { ...OUTLINE, what: 'Lists the headings; click one to go to it.' },
    { name: 'Raw, Split and Preview', icon: 'preview', what: 'Choose between the source, the finished document, or both.', how: 'The three buttons are next to the document type.' },
    { name: 'Tasks', icon: 'validate', what: 'Tick a task in the preview and it is ticked in the document too.' },
    { name: 'Paste a table', icon: 'paste', what: 'Copy cells from Excel and paste them here: they become a table.' },
    { name: 'Paste a link', icon: 'link', what: 'Select some text and paste an address over it: the text becomes a link.' },
  ],
  yaml: [
    { name: 'Format', icon: 'format', action: 'format', group: 1, what: 'Evens out the indentation, keeping your comments and values.' },
    QUERY,
    convert('JSON'),
    DIFF,
    TREE,
    { ...OUTLINE, what: 'Lists the keys; click one to go to it.' },
  ],
  env: [
    { name: 'Hide Values', icon: 'hide', action: 'toggleSecrets', group: 1, what: 'Covers the values with dots, for when you share your screen.', how: 'The file does not change. Click again to show them.' },
    { name: 'Sort Variables', icon: 'sort', action: 'sortKeys', group: 1, what: 'Orders the variables from A to Z inside each group, along with their comments.', how: 'A blank line starts a new group.' },
    convert('JSON'),
    { ...DIFF, what: 'Compares two .env files by variable: which are missing, extra or different.', how: 'Click it and pick the other file. The order of the variables does not matter.' },
    { ...OUTLINE, what: 'Lists the variables; click one to go to it.' },
  ],
  text: [
    { name: 'Sort Lines', icon: 'sort', action: 'sortLines', group: 1, what: 'Orders the lines from A to Z.', how: 'Select some lines to change only those.' },
    { name: 'Remove Duplicates', icon: 'dedupe', action: 'uniqueLines', group: 1, what: 'Keeps the first of every repeated line.', how: 'Select some lines to change only those.' },
    { name: 'Remove Blank Lines', icon: 'minify', action: 'removeBlankLines', group: 1, what: 'Takes out the empty lines.', how: 'Select some lines to change only those.' },
    { name: 'Trim Spaces', icon: 'trim', action: 'trimLineEnds', group: 1, what: 'Removes the spaces left at the end of each line.', how: 'Select some lines to change only those.' },
    { name: 'Filter', icon: 'filter', tab: 'filter', group: 8, what: 'Lists only the lines that contain what you type; click one to go to it.', how: 'Put ! first for the lines without it, or write a /regular expression/.' },
    DIFF,
  ],
};

/** What works on every document. @type {Tool[]} */
export const COMMON_TOOLS = [
  { name: 'Find and replace', icon: 'query', what: 'Press Ctrl+F inside the document.' },
  { name: 'Document type', icon: 'convert', what: 'Doc Scout picks it from the file; the first selector of the tools bar changes it.', how: 'Each type has its own tools.' },
  { name: 'Split editor', icon: 'preview', what: 'Shows two documents at once, with the button at the end of the tabs.' },
  { name: 'Drag and drop', icon: 'paste', what: 'Drop a file on the window to open it, or drag a tab to move it.' },
  { name: 'Plugins', icon: 'repair', what: 'Turns on Azure Key Vault, to read and change the secrets of a vault.', how: 'It needs the Azure CLI, already signed in.' },
];

/**
 * The tool behind a panel tab for a kind of document.
 * @param {string} kind
 * @param {string} tab
 * @returns {Tool|undefined}
 */
export function panelTool(kind, tab) {
  return TOOLS[kind]?.find((tool) => tool.tab === tab);
}
