// Markdown -> HTML, shared by the live preview and the PDF export so both look the same.
import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import taskLists from 'markdown-it-task-lists';
import anchor from 'markdown-it-anchor';
import deflist from 'markdown-it-deflist';
import container from 'markdown-it-container';
import texmath from 'markdown-it-texmath';
import katex from 'katex';
import hljs from 'highlight.js/lib/common';
import { parseFrontMatter, metaText } from './frontmatter.js';
import { escapeHtml } from './placeholders.js';

export const ADMONITIONS = ['note', 'tip', 'info', 'important', 'warning', 'caution', 'danger'];

let mdInstance = null;

function createMarkdown() {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: true, breaks: false });
  md.use(footnote).use(deflist).use(taskLists, { enabled: true, label: true });
  md.use(anchor, { tabIndex: false, slugify: slugify });
  md.use(texmath, { engine: katex, delimiters: ['dollars', 'beg_end'], katexOptions: { throwOnError: false } });
  for (const name of ADMONITIONS) {
    md.use(container, name, {
      render(tokens, idx, _o, env) {
        const t = tokens[idx];
        if (t.nesting !== 1) return '</div>\n';
        const title = t.info.trim().slice(name.length).trim();
        return `<div class="admonition ${name}"${lineAttr(t, env)}>`
          + (title ? `<p class="admonition-title">${md.utils.escapeHtml(title)}</p>\n` : '');
      },
    });
  }
  md.core.ruler.after('block', 'qp_page_break', pageBreakRule);
  md.core.ruler.after('block', 'qp_github_alerts', githubAlertsRule);

  md.renderer.rules.fence = (tokens, idx, _o, env) => {
    const t = tokens[idx];
    const lang = t.info.trim().split(/\s+/)[0].toLowerCase();
    const line = lineAttr(t, env);
    if (lang === 'mermaid') return `<pre class="mermaid"${line}>${escapeHtml(t.content)}</pre>\n`;
    let code;
    if (lang && hljs.getLanguage(lang)) {
      try { code = hljs.highlight(t.content, { language: lang, ignoreIllegals: true }).value; } catch { /* plain */ }
    }
    code ??= escapeHtml(t.content);
    return `<pre class="qp-code"${line}><code class="hljs${lang ? ` language-${escapeHtml(lang)}` : ''}">${code}</code></pre>\n`;
  };
  md.renderer.rules.code_block = (tokens, idx, _o, env) =>
    `<pre class="qp-code"${lineAttr(tokens[idx], env)}><code class="hljs">${escapeHtml(tokens[idx].content)}</code></pre>\n`;
  return md;
}

export function slugify(s) {
  return encodeURIComponent(String(s).trim().toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s-]/g, '').replace(/\s+/g, '-'));
}

function lineAttr(t, env) {
  return t.map ? ` data-line="${t.map[0] + (env.qpLineOffset || 0)}"` : '';
}

/** A paragraph that is only `\newpage` or `\pagebreak` becomes a page break. */
function pageBreakRule(state) {
  const tk = state.tokens;
  for (let i = 0; i < tk.length - 2; i++) {
    if (tk[i].type === 'paragraph_open' && tk[i + 1].type === 'inline' && /^\\(newpage|pagebreak)$/.test(tk[i + 1].content.trim())) {
      const t = new state.Token('html_block', '', 0);
      t.content = '<div class="qp-page-break"></div>\n';
      t.map = tk[i].map;
      tk.splice(i, 3, t);
    }
  }
}

/** GitHub alerts: `> [!NOTE]` ... become admonitions. */
function githubAlertsRule(state) {
  const tk = state.tokens;
  for (let i = 0; i < tk.length - 3; i++) {
    if (tk[i].type !== 'blockquote_open' || tk[i + 1].type !== 'paragraph_open') continue;
    const inline = tk[i + 2];
    const m = inline.content.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/i);
    if (!m) continue;
    const kind = m[1].toLowerCase();
    let depth = 0;
    for (let j = i; j < tk.length; j++) {
      if (tk[j].type === 'blockquote_open') depth++;
      if (tk[j].type === 'blockquote_close' && --depth === 0) { tk[j].tag = 'div'; break; }
    }
    tk[i].tag = 'div';
    tk[i].attrJoin('class', `admonition ${kind}`);
    inline.content = inline.content.slice(m[0].length);
    const title = new state.Token('html_block', '', 0);
    title.content = `<p class="admonition-title">${kind[0].toUpperCase()}${kind.slice(1)}</p>\n`;
    tk.splice(i + 1, 0, title);
    if (!inline.content.trim()) tk.splice(i + 2, 3);  // marker alone on its paragraph
  }
}

function inlineText(token) {
  return (token.children || []).filter((c) => c.type === 'text' || c.type === 'code_inline')
    .map((c) => c.content).join('') || token.content;
}

/**
 * @param {string} source  the whole Markdown file
 * @param {object} layout  effective template layout (normalized manifest + overrides), may be partial
 * @param {object} [resolved]  resolveMeta(source, layers): metadata already combined with the
 *   project and folder layers; without it, the front matter alone
 * @returns {{meta, title, html, toc, headings, error, lineOffset}}
 */
export function renderMarkdown(source, layout = {}, resolved = null) {
  mdInstance ??= createMarkdown();
  const md = mdInstance;
  const { meta, body, lineOffset, error } = resolved || parseFrontMatter(source);
  const env = { qpLineOffset: lineOffset };
  const tokens = md.parse(body, env);

  let title = metaText(meta.title);
  const h1 = tokens.filter((t) => t.type === 'heading_open' && t.tag === 'h1');
  let shift = 0;
  if (!title && h1.length === 1 && layout.headings !== 'keep') {
    const i = tokens.indexOf(h1[0]);
    title = inlineText(tokens[i + 1]);
    tokens.splice(i, 3);
    shift = 1;
  }

  const headings = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'heading_open' && t.type !== 'heading_close') continue;
    const level = Math.max(1, parseInt(t.tag.slice(1), 10) - shift);
    t.tag = `h${level}`;
    if (t.type === 'heading_open') {
      headings.push({ level, id: t.attrGet('id'), text: inlineText(tokens[i + 1]), inline: tokens[i + 1],
                      line: t.map ? t.map[0] + lineOffset : 0 });
    }
  }

  let numbering = layout.numberSections ?? false;
  if (numbering === 'auto') {
    numbering = !headings.some((h) => h.level <= 3 && /^\d+(\.\d+)*[.)]?\s/.test(h.text));
  }
  if (numbering) {
    const depth = layout.numberDepth || 3;
    const counters = [0, 0, 0, 0, 0, 0];
    for (const h of headings) {
      if (h.level > depth) continue;
      counters[h.level - 1]++;
      counters.fill(0, h.level);
      const sep = layout.numberSeparator ?? '.';
      const num = counters.slice(0, h.level).join(sep) + (layout.numberSuffix ?? '');
      h.number = num;
      const t = new h.inline.constructor('html_inline', '', 0);
      t.content = `<span class="qp-secnum">${num}</span> `;
      h.inline.children.unshift(t);
    }
  }

  // data-line on block openers, for the editor <-> preview scroll sync
  for (const t of tokens) {
    if (t.nesting === 1 && t.map && t.block && !t.attrGet('data-line')) t.attrSet('data-line', String(t.map[0] + lineOffset));
  }

  let html = md.renderer.render(tokens, md.options, env);

  const tocDepth = layout.toc?.depth || 2;
  const toc = headings.filter((h) => h.level <= tocDepth);
  return { meta, title, html, toc, headings, error, lineOffset };
}

export function tocHtml(toc, title, pages = null) {
  if (!toc.length) return '';
  let out = `<nav class="qp-toc">${title ? `<h1 class="qp-toc-title">${escapeHtml(title)}</h1>` : ''}<ul>`;
  toc.forEach((h, i) => {
    out += `<li class="qp-toc-l${h.level}"><a href="#${escapeHtml(h.id || '')}">`
      + (h.number ? `<span class="qp-secnum">${h.number}</span>` : '')
      + `<span class="qp-toc-text">${escapeHtml(h.text)}</span>`
      + (pages?.[i] ? `<span class="qp-toc-page">${pages[i]}</span>` : '')
      + '</a></li>';
  });
  return out + '</ul></nav>\n';
}

export function titleBlockHtml(title, meta) {
  if (!title) return '';
  const row = (cls, v) => (metaText(v) ? `<p class="${cls}">${escapeHtml(metaText(v))}</p>` : '');
  return `<header class="qp-titleblock" data-line="0"><h1 class="qp-title">${escapeHtml(title)}</h1>`
    + row('qp-subtitle', meta.subtitle) + row('qp-author', meta.author)
    + row('qp-date', meta.version || meta.date) + '</header>\n';
}

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Data of the revision history page ("cartiglio"), from the metadata: the `cartiglio` mapping
 * (version, date, history) and the document fields, either in the `doc` mapping (project) or as
 * plain keys (front matter of a lone document); a plain `version:` stands in for cartiglio.version.
 * null when the document has no history and none of version, code, status, owner, approver.
 */
export function revisionsData(meta, title) {
  const c = isMap(meta.cartiglio) ? meta.cartiglio : {};
  const history = (Array.isArray(c.history) ? c.history : []).filter(isMap).map((h) => ({
    version: metaText(h.version), date: metaText(h.date), status: metaText(h.status),
    owner: metaText(h.owner), approver: metaText(h.approver), note: metaText(h.note),
  }));
  const version = metaText(c.version) || history[0]?.version || metaText(meta.version);
  const doc = isMap(meta.doc) ? meta.doc : {};
  const field = (k) => metaText(doc[k]) || metaText(meta[k]);
  const info = { code: field('code'), title: title || '', version, status: field('status'),
                 owner: field('owner'), approver: field('approver'), date: metaText(c.date) || history[0]?.date || '' };
  if (!history.length && !['version', 'code', 'status', 'owner', 'approver'].some((k) => info[k])) return null;
  return { info, history };
}

const REVISION_INFO = ['code', 'title', 'version', 'status', 'owner', 'approver', 'date'];
const REVISION_COLUMNS = ['version', 'date', 'status', 'owner', 'approver', 'note'];

/** The history table alone (also the {{revisions.table}} placeholder of a custom page). */
export function revisionsTableHtml(data, label) {
  if (!data?.history.length) return '';
  const head = REVISION_COLUMNS.map((k) => `<th class="qp-rev-${k}">${escapeHtml(label(k))}</th>`).join('');
  const rows = data.history.map((h) => `<tr>${REVISION_COLUMNS.map((k) => `<td class="qp-rev-${k}">${escapeHtml(h[k])}</td>`).join('')}</tr>`).join('');
  return `<table class="qp-revisions-history"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

/**
 * The revision history page: a title (not a heading element, so it stays out of the PDF bookmarks
 * and of the contents), the document data and the history table.
 * @param {object} data revisionsData()
 * @param {string} heading page title
 * @param {(key: string) => string} label column and field names
 */
export function revisionsHtml(data, heading, label) {
  if (!data) return '';
  const info = REVISION_INFO.filter((k) => data.info[k])
    .map((k) => `<tr><th>${escapeHtml(label(k))}</th><td class="qp-rev-${k}">${escapeHtml(data.info[k])}</td></tr>`).join('');
  return `<section class="qp-revisions">`
    + (heading ? `<div class="qp-revisions-title" role="heading" aria-level="1">${escapeHtml(heading)}</div>` : '')
    + (info ? `<table class="qp-revisions-info"><tbody>${info}</tbody></table>` : '')
    + revisionsTableHtml(data, label) + '</section>\n';
}
