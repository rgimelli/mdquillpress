// Document composition shared by the preview and the PDF export: placeholder context,
// header/footer HTML for Chromium's print templates, and the body markup.
import { renderMarkdown, tocHtml, titleBlockHtml, revisionsData, revisionsHtml, revisionsTableHtml } from './render.js';
import { applyOverrides, pageSizeMm, toMm, localize } from './template-model.js';
import { expand, expandText, escapeHtml } from './placeholders.js';
import { metaText } from './frontmatter.js';
import { resolveMeta } from './metadata.js';
import { makeT } from './i18n.js';
import { statusDisplay } from './versions.js';

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The metadata with the status (stored as a state key) in the document's language, for printing. */
function shownMeta(meta, lang) {
  const out = { ...meta };
  if (meta.status !== undefined && meta.status !== null && !isMap(meta.status)) out.status = statusDisplay(meta.status, lang);
  if (isMap(meta.doc) && meta.doc.status !== undefined && meta.doc.status !== null) out.doc = { ...meta.doc, status: statusDisplay(meta.doc.status, lang) };
  return out;
}

export function fileUrl(p) {
  if (!p) return '';
  let s = String(p).replace(/\\/g, '/');
  if (!s.startsWith('/')) s = '/' + s;          // Windows drive letter
  return 'file://' + encodeURI(s).replace(/#/g, '%23').replace(/\?/g, '%3F');
}

export function dirUrl(p) {
  if (!p) return '';
  const u = fileUrl(p);
  return u.slice(0, u.lastIndexOf('/') + 1);
}

/** Effective layout for a document: the template manifest with the metadata overrides. */
export function layoutFor(markdown, template, layers = []) {
  return applyOverrides(template.manifest, resolveMeta(markdown, layers).meta);
}

/** Language of the document: front matter `lang` (e.g. it, en-GB), else the UI language. */
export function docLanguage(meta, uiLang) {
  return metaText(meta.lang).slice(0, 2).toLowerCase() || uiLang || 'en';
}

export function placeholderContext({ meta, title, template, filePath, lang, printing, working = false }) {
  const vars = localize(template.manifest, lang).variables || {};
  const now = new Date();
  const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const name = filePath ? String(filePath).split(/[\\/]/).pop() : '';
  const builtins = {
    title, filename: name, filestem: name.replace(/\.[^.]+$/, ''),
    today: now.toLocaleDateString(lang || undefined, { year: 'numeric', month: 'long', day: 'numeric' }),
    isodate: iso, year: String(now.getFullYear()),
    page: { html: printing ? '<span class="pageNumber"></span>' : '' },
    pages: { html: printing ? '<span class="totalPages"></span>' : '' },
    working: working ? makeT(lang)('rev.workingWord') : '',
    logo: { html: template.assets?.logo ? `<img class="qp-logo" src="${template.assets.logo}" alt="">` : '' },
  };
  for (const [k, uri] of Object.entries(template.assets || {})) builtins[`asset.${k}`] = { html: uri };
  return { meta: { ...meta, title: title || metaText(meta.title) }, vars, builtins };
}

/** HTML for Chromium's headerTemplate / footerTemplate. */
export function headerFooterHtml(kind, def, ctx, page) {
  if (!def || !def.enabled) return '<span></span>';
  const m = page.margin;
  const k = `qp-${kind}`;      // header and footer share one document in Chromium: keep class names apart
  const inner = def.html
    ? expand(def.html, ctx)
    : `<div class="${k}-row"><div class="${k}-l">${expand(def.left, ctx)}</div>`
      + `<div class="${k}-c">${expand(def.center, ctx)}</div><div class="${k}-r">${expand(def.right, ctx)}</div></div>`;
  if (!inner.replace(/<span class="(pageNumber|totalPages)"><\/span>/g, 'x').replace(/<[^>]*>/g, '').trim()
      && !/<img/.test(inner)) return '<span></span>';
  const isHeader = kind === 'header';
  const height = isHeader ? m.top : m.bottom;
  const gap = Math.min(8, height / 3);
  const line = def.line ? `${isHeader ? 'border-bottom' : 'border-top'}: 0.5pt solid currentColor;` : '';
  return `<style>
  .${k} { box-sizing: border-box; width: 100%; height: ${height}mm; margin: 0; padding: ${isHeader ? `0 ${m.right}mm ${gap}mm ${m.left}mm` : `${gap}mm ${m.right}mm 0 ${m.left}mm`};
          display: flex; flex-direction: column; justify-content: ${isHeader ? 'flex-end' : 'flex-start'};
          font-family: ${def.fontFamily || '"Helvetica Neue", Helvetica, Arial'}, "Helvetica Neue", Helvetica, Arial; font-size: ${def.fontSize || '8pt'};
          color: ${def.color || '#555'}; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .${k} * { box-sizing: border-box; }
  .${k}-row { display: flex; align-items: ${isHeader ? 'flex-end' : 'flex-start'}; gap: 4mm; padding-${isHeader ? 'bottom' : 'top'}: ${def.line ? '1.5mm' : '0'}; ${line} }
  .${k}-l, .${k}-c, .${k}-r { flex: 1 1 0; min-width: 0; }
  .${k}-c { text-align: center; } .${k}-r { text-align: right; }
  .${k} img { max-height: ${Math.max(4, height - gap - 4)}mm; vertical-align: bottom; }
</style><div class="${k}" style="${escapeHtml(def.style || '')}">${inner}</div>`;
}

/** Page geometry in mm. */
export function pageGeometry(layout) {
  const { width, height } = pageSizeMm(layout.page);
  const mg = layout.page.margin || {};
  return { width, height, margin: { top: toMm(mg.top), right: toMm(mg.right), bottom: toMm(mg.bottom), left: toMm(mg.left) } };
}

/**
 * Renders the document body.
 * @param {object} opts {markdown, template, filePath, lang, mode: 'preview'|'body'|'cover', sanitize(html),
 *   tocPages: page number of each contents entry (PDF export, second pass),
 *   layers: metadata from outside the file (see metadata.js),
 *   working: the text changed since its last version (the cartiglio prints "1.0 · working")}
 */
export function composeDocument({ markdown, template, filePath, lang, mode, sanitize = (h) => h, tocPages = null, layers = [], working = false }) {
  const resolved = resolveMeta(markdown, layers);
  const { meta } = resolved;
  const dl = docLanguage(meta, lang);
  const layout = applyOverrides(localize(template.manifest, dl), meta);
  const rendered = renderMarkdown(markdown, layout, resolved);
  const r = { ...rendered, meta: shownMeta(rendered.meta, dl) };
  const t = makeT(dl);
  const ctx = placeholderContext({ meta: r.meta, title: r.title, template, filePath, lang: dl, printing: mode === 'body', working });
  const page = pageGeometry(layout);

  if (mode === 'cover') {
    return { layout, page, ctx, result: r, html: `<div class="qp-cover">${expand(template.coverHtml, ctx)}</div>` };
  }

  let html = '';
  const watermark = expandText(layout.watermark, ctx).trim();
  if (watermark && mode === 'body') html += `<div class="qp-watermark" aria-hidden="true"><span>${escapeHtml(watermark)}</span></div>`;
  html += '<main class="qp-document">';
  // preview: the cover page is shown as its own sheet (see coverHtml); without one, the title block
  const coverHtml = mode === 'preview' && layout.cover.enabled && template.coverHtml?.trim() ? expand(template.coverHtml, ctx) : '';
  if (layout.titleBlock || (mode === 'preview' && !coverHtml)) html += titleBlockHtml(r.title, r.meta);
  html += bodySections({ layout, template, result: r, ctx, t, sanitize, tocPages, working, lang: dl });
  html += '</main>';
  return { layout, page, ctx, result: r, html, watermark, coverHtml };
}

const PAGE_BREAK = '<div class="qp-page-break"></div>';

/**
 * Revision history page, contents and text in the order of layout.sections (the cover is laid out
 * on its own). A section with `newPage` stands on its own pages: a break before it, unless it comes
 * first, and after it, unless it comes last.
 */
function bodySections({ layout, template, result: r, ctx, t, sanitize, tocPages, working, lang }) {
  const parts = [];
  for (const type of layout.sections) {
    if (type === 'toc' && layout.toc.enabled) {
      parts.push({ html: tocHtml(r.toc, layout.toc.title || t('toc.default'), layout.toc.pageNumbers === false ? null : tocPages),
                   newPage: layout.toc.newPage });
    } else if (type === 'revisions' && layout.revisions.enabled) {
      const html = revisionsPage(layout, template, r, ctx, t, working, lang);
      if (html) parts.push({ html, newPage: layout.revisions.newPage });
    } else if (type === 'document') {
      parts.push({ html: sanitize(r.html), newPage: false });
    }
  }
  let html = '';
  parts.forEach((p, i) => {
    if (p.newPage && i > 0 && !parts[i - 1].newPage) html += PAGE_BREAK;
    html += p.html;
    if (p.newPage && i < parts.length - 1) html += PAGE_BREAK;
  });
  return html;
}

/** The revision history page: the template's own HTML (revisions.html) or the built-in layout. */
function revisionsPage(layout, template, r, ctx, t, working, lang) {
  const data = revisionsData(r.meta, r.title);
  if (!data) return '';
  for (const h of data.history) h.status = statusDisplay(h.status, lang);
  // changed since its last version: the version printed is that one, marked as a working copy
  if (working) data.info.version = data.info.version ? t('rev.working', { version: data.info.version }) : t('rev.workingWord');
  const label = (k) => t(`rev.${k}`);
  if (template.revisionsHtml?.trim()) {
    const table = revisionsTableHtml(data, label);
    const c = { ...ctx, builtins: { ...ctx.builtins, 'revisions.table': { html: table } } };
    return `<section class="qp-revisions">${expand(template.revisionsHtml, c)}</section>\n`;
  }
  return revisionsHtml(data, layout.revisions.title || t('rev.heading'), label);
}

/**
 * PDF file name (without extension) from the template's `fileName` pattern, or the front matter
 * key `pdf-name`, e.g. "{{filestem}} - v{{version}}" or "{{isodate}} {{title}}".
 */
export function exportFileName({ markdown, template, filePath, lang, layers = [] }) {
  const resolved = resolveMeta(markdown, layers);
  const { meta } = resolved;
  const dl = docLanguage(meta, lang);
  const layout = applyOverrides(localize(template.manifest, dl), meta);
  const r = renderMarkdown(markdown, layout, resolved);
  const ctx = placeholderContext({ meta: shownMeta(r.meta, dl), title: r.title, template, filePath, lang: dl, printing: false });
  const pattern = metaText(meta['pdf-name']) || template.manifest.fileName || '{{filestem}}';
  const name = expandText(pattern, ctx)
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim()
    .replace(/^[.\s-]+|[.\s]+$/g, '').slice(0, 150);
  return name || ctx.builtins.filestem || r.title.replace(/[\\/:*?"<>|]+/g, '-') || 'document';
}
