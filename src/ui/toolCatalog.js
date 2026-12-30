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

import { t } from '../i18n.js';

const DIFF = {
  name: t('Diff'),
  icon: 'diff',
  action: 'diffToggle',
  tab: 'diff',
  group: 9,
  what: t('Compares this document with another tab or file, side by side.'),
  how: t('Click it, pick the other document, and what changed shows in colour in both and as a list in the Diff panel.'),
};

const OUTLINE = { name: t('Outline'), icon: 'outline', tab: 'outline' };

const TREE = {
  name: t('Tree'),
  icon: 'tree',
  tab: 'tree',
  what: t('Shows the document as folders you can open and close.'),
  how: t('Click a value to copy its path.'),
};

const QUERY = {
  name: t('Query'),
  icon: 'query',
  tab: 'query',
  group: 8,
  what: t('Finds values inside the document.'),
  how: t('Write a path such as items[0].name, or a filter such as { "status": "active" }.'),
};

const convert = (to) => ({
  name: t('Convert'),
  icon: 'convert',
  tab: 'convert',
  group: 8,
  what: t('Turns this document into {0}.', to),
  how: t('Your document stays as it is: copy the result or open it in a new tab.'),
});

/** @type {Record<import('./docKind.js').DocKind, Tool[]>} */
export const TOOLS = {
  json: [
    { name: t('Format'), icon: 'format', action: 'format', group: 1, what: t('Spreads the JSON over several lines so it is easy to read.'), how: t('The selector at the end of the tools bar sets the indentation.') },
    { name: t('Minify'), icon: 'minify', action: 'minify', group: 1, what: t('Puts the JSON on one line, without spaces, so it takes less room.') },
    { name: t('Validate'), icon: 'validate', action: 'validate', group: 1, what: t('Checks the JSON and points to the first error.') },
    { name: t('Repair'), icon: 'repair', action: 'repair', group: 1, what: t('Fixes broken JSON: missing quotes or commas, trailing commas, comments.') },
    { name: t('Sort Keys'), icon: 'sort', action: 'sortKeys', group: 1, what: t('Orders the keys of every object from A to Z.') },
    { name: t('Escape'), icon: 'escape', action: 'escape', group: 2, what: t('Turns the text into a JSON string, ready to paste inside another JSON.'), how: t('For example, {"a":1} becomes {\\"a\\":1}.') },
    { name: t('Unescape'), icon: 'unescape', action: 'unescape', group: 2, what: t('Does the opposite of Escape: takes the backslashes out.') },
    QUERY,
    convert(t('YAML, CSV or .env')),
    DIFF,
    TREE,
    { name: t('Stats'), icon: 'stats', tab: 'stats', what: t('Counts keys, values and depth, and shows the size.') },
    { name: t('Clean on paste'), icon: 'paste', what: t('Paste JSON into an empty document and it is repaired, sorted and formatted for you.') },
  ],
  markdown: [
    { name: t('Table of Contents'), icon: 'outline', action: 'contents', group: 1, what: t('Inserts a list of links to every heading, or updates the one already there.') },
    { name: t('Align Tables'), icon: 'table', action: 'format', group: 1, what: t('Lines up the columns of every table, so the source is easy to read.') },
    DIFF,
    { ...OUTLINE, what: t('Lists the headings; click one to go to it.') },
    { name: t('Raw, Split and Preview'), icon: 'preview', what: t('Choose between the source, the finished document, or both.'), how: t('The three buttons are next to the document type.') },
    { name: t('Tasks'), icon: 'validate', what: t('Tick a task in the preview and it is ticked in the document too.') },
    { name: t('Paste a table'), icon: 'paste', what: t('Copy cells from Excel and paste them here: they become a table.') },
    { name: t('Paste a link'), icon: 'link', what: t('Select some text and paste an address over it: the text becomes a link.') },
  ],
  yaml: [
    { name: t('Format'), icon: 'format', action: 'format', group: 1, what: t('Evens out the indentation, keeping your comments and values.') },
    QUERY,
    convert('JSON'),
    DIFF,
    TREE,
    { ...OUTLINE, what: t('Lists the keys; click one to go to it.') },
  ],
  env: [
    { name: t('Hide Values'), icon: 'hide', action: 'toggleSecrets', group: 1, what: t('Covers the values with dots, for when you share your screen.'), how: t('The file does not change. Click again to show them.') },
    { name: t('Sort Variables'), icon: 'sort', action: 'sortKeys', group: 1, what: t('Orders the variables from A to Z inside each group, along with their comments.'), how: t('A blank line starts a new group.') },
    convert('JSON'),
    { ...DIFF, what: t('Compares two .env files by variable: which are missing, extra or different.'), how: t('Click it and pick the other file. The order of the variables does not matter.') },
    { ...OUTLINE, what: t('Lists the variables; click one to go to it.') },
  ],
  text: [
    { name: t('Sort Lines'), icon: 'sort', action: 'sortLines', group: 1, what: t('Orders the lines from A to Z.'), how: t('Select some lines to change only those.') },
    { name: t('Remove Duplicates'), icon: 'dedupe', action: 'uniqueLines', group: 1, what: t('Keeps the first of every repeated line.'), how: t('Select some lines to change only those.') },
    { name: t('Remove Blank Lines'), icon: 'minify', action: 'removeBlankLines', group: 1, what: t('Takes out the empty lines.'), how: t('Select some lines to change only those.') },
    { name: t('Trim Spaces'), icon: 'trim', action: 'trimLineEnds', group: 1, what: t('Removes the spaces left at the end of each line.'), how: t('Select some lines to change only those.') },
    { name: t('Filter'), icon: 'filter', tab: 'filter', group: 8, what: t('Lists only the lines that contain what you type; click one to go to it.'), how: t('Put ! first for the lines without it, or write a /regular expression/.') },
    DIFF,
  ],
};

/** What works on every document. @type {Tool[]} */
export const COMMON_TOOLS = [
  { name: t('Find and replace'), icon: 'query', what: t('Press Ctrl+F inside the document.') },
  { name: t('Document type'), icon: 'convert', what: t('Doc Scout picks it from the file; the first selector of the tools bar changes it.'), how: t('Each type has its own tools.') },
  { name: t('Split editor'), icon: 'preview', what: t('Shows two documents at once, with the button at the end of the tabs.') },
  { name: t('Drag and drop'), icon: 'paste', what: t('Drop a file on the window to open it, or drag a tab to move it.') },
  { name: 'Plugins', icon: 'repair', what: t('Turns on Azure Key Vault, to read and change the secrets of a vault. Extras has a small game.'), how: t('It needs the Azure CLI, already signed in.') },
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
