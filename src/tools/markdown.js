import { Marked } from 'marked';
import DOMPurify from 'dompurify';

const marked = new Marked({ gfm: true, breaks: false });

/**
 * Render Markdown to sanitized HTML for the preview pane. Raw HTML in the
 * document is kept but scripts, event handlers and the like are stripped,
 * since the preview lives inside the app window. So are styles, classes and
 * ids, which could restyle the app or stand in for its own elements.
 * @param {string} text
 * @returns {string}
 */
export function renderMarkdown(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const header = frontMatterLines(lines);
  // Shown as the data it is; Markdown would read it as a rule and a heading.
  const front = header === 0 ? '' : `<pre><code>${escapeHtml(lines.slice(1, header - 1).join('\n'))}</code></pre>`;
  const html = front + marked.parse(lines.slice(header).join('\n'), { async: false });
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    // An image map or a form would take the app window to another page.
    FORBID_TAGS: ['style', 'map', 'area', 'form'],
    FORBID_ATTR: ['style', 'class', 'id'],
  });
}

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * How many lines the front matter takes: YAML between `---` at the very top.
 * @param {string[]} lines
 * @returns {number} 0 when there is none
 */
export function frontMatterLines(lines) {
  if (!/^---\s*$/.test(lines[0] ?? '') || !/^[^\s:#][^:]*:(\s|$)/.test(lines[1] ?? '')) return 0;
  return lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line)) + 1;
}

/**
 * For each line, whether it is not Markdown: front matter or a fenced code
 * block, its marks included.
 * @param {string[]} lines
 * @returns {boolean[]}
 */
export function literalLines(lines) {
  const header = frontMatterLines(lines);
  /** @type {{ marker: string, quoted: boolean }|null} */
  let fence = null;
  let inList = false;
  return lines.map((line, i) => {
    if (i < header) return true;
    const quoted = /^\s*>/.test(line);
    // A quote that ends takes its open block with it.
    if (fence?.quoted && !quoted) fence = null;
    const [, indent, marker, rest] = /^(\s*)(?:>\s*)*(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (fence !== null) {
      if (quoted === fence.quoted && marker?.[0] === fence.marker[0] && marker.length >= fence.marker.length && rest.trim() === '') fence = null;
      return true;
    }
    if (/^\s*(?:[-*+]|\d+[.)])\s/.test(line)) inList = true;
    else if (/^\S/.test(line)) inList = false;
    // Outside a list, four spaces are a code block of their own.
    if (indent?.length > 3 && !inList) return false;
    // Backticks closed on the same line are inline code.
    if (!marker || (marker[0] === '`' && rest.includes('`'))) return false;
    fence = { marker, quoted };
    return true;
  });
}

/**
 * The ATX (`# Title`) and setext (`Title` over `===`/`---`) headings of a
 * Markdown document, skipping front matter and fenced code blocks.
 * @param {string} text
 * @returns {{ level: number, text: string, line: number }[]} `line` is 1-based
 */
export function markdownOutline(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const headings = [];
  const literal = literalLines(lines);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (literal[i]) continue;
    const atx = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+\s*)?$/.exec(line);
    if (atx) {
      headings.push({ level: atx[1].length, text: plainHeading(atx[2]), line: i + 1 });
      continue;
    }
    const next = lines[i + 1];
    if (next !== undefined && line.trim() !== '' && !/^\s{0,3}[-*+>]\s/.test(line)) {
      const setext = /^\s{0,3}(=+|-+)\s*$/.exec(next);
      if (setext) {
        headings.push({ level: setext[1][0] === '=' ? 1 : 2, text: plainHeading(line.trim()), line: i + 1 });
        i++;
      }
    }
  }
  return headings.filter((h) => h.text !== '');
}

/** `_text_`, but not the underscores of `MAX_SIZE`. */
const UNDERSCORE_EMPHASIS = /(?<![\p{L}\p{N}_])(_{1,3})(?=[^\s_])(.*?[^\s_])\1(?![\p{L}\p{N}_])/gu;

/** Heading text without the inline Markdown marks people see as formatting. */
function plainHeading(text) {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .split(/(`[^`]+`)/)
    .map((part, i) => (i % 2 === 1 ? part.slice(1, -1) : part.replace(/[*`~]/g, '').replace(UNDERSCORE_EMPHASIS, '$2')))
    .join('')
    .trim();
}

/**
 * Word, line and heading counts for the status bar.
 * @param {string} text
 */
export function markdownStats(text) {
  const source = String(text ?? '');
  const words = source.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)?.length ?? 0;
  const lines = source === '' ? 0 : source.split(/\r?\n/).length;
  return { words, lines };
}
