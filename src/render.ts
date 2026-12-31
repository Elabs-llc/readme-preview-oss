import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';

const md = new MarkdownIt({
  html: false,
  linkify: true,
  highlight(code, language): string {
    if (language && hljs.getLanguage(language)) {
      return hljs.highlight(code, { language, ignoreIllegals: true }).value;
    }
    return md.utils.escapeHtml(code);
  },
});
/** Resolve images on parsed tokens so parsing and highlighting run once per edit. */
export async function render(
  source: string,
  imageUri: (source: string) => Promise<string>,
  cancelled: () => boolean,
): Promise<string> {
  const images = new Map<string, string>();
  const tokens = md.parse(source, {});
  const ids = new Set<string>();
  for (const [index, token] of tokens.entries()) {
    // Top-level blocks provide scroll anchors. Nested elements can share a source line.
    if (token.map && token.level === 0 && token.type !== 'inline')
      token.attrSet('data-line', String(token.map[0]));
    if (token.type === 'heading_open') {
      // Duplicate headings need distinct targets in the table of contents.
      const base =
        tokens[index + 1].content
          .toLowerCase()
          .trim()
          .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '')
          .replace(/ /g, '-') || 'section';
      let id = base;
      for (let n = 1; ids.has(id); n++) id = base + '-' + n;
      ids.add(id);
      token.attrSet('id', id);
    }
    for (const child of token.children || []) {
      if (child.type !== 'image') continue;
      const path = String(child.attrGet('src') || '');
      if (cancelled()) return '';
      if (!images.has(path)) images.set(path, await imageUri(path));
      child.attrSet('src', images.get(path) || '');
    }
    // Only interpret task markers at the start of a list item.
    const first = token.children?.[0];
    if (
      first?.type === 'text' &&
      tokens[index - 2]?.type === 'list_item_open' &&
      /^\[[ xX]\] /.test(first.content)
    ) {
      first.content = (first.content[1] === ' ' ? '☐ ' : '☑ ') + first.content.slice(4);
    }
  }
  return md.renderer.render(tokens, md.options, {});
}
