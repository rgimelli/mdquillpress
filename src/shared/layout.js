// Document composition shared by the preview and the PDF export: placeholder context,
// header/footer HTML for Chromium's print templates, and the body markup.
import { renderMarkdown, tocHtml, titleBlockHtml } from './render.js';
import { applyOverrides, pageSizeMm, toMm, localize } from './template-model.js';
import { expand, expandText, escapeHtml } from './placeholders.js';
import { parseFrontMatter, metaText } from './frontmatter.js';
import { makeT } from './i18n.js';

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

/** Effective layout for a document: the template manifest with the front matter overrides. */
export function layoutFor(markdown, template) {
  const { meta } = parseFrontMatter(markdown);
  return applyOverrides(template.manifest, meta);
}

/** Language of the document: front matter `lang` (e.g. it, en-GB), else the UI language. */
export function docLanguage(meta, uiLang) {
  return metaText(meta.lang).slice(0, 2).toLowerCase() || uiLang || 'en';
}

export function placeholderContext({ meta, title, template, filePath, lang, printing }) {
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
 *   tocPages: page number of each contents entry (PDF export, second pass)}
 */
export function composeDocument({ markdown, template, filePath, lang, mode, sanitize = (h) => h, tocPages = null }) {
  const { meta } = parseFrontMatter(markdown);
  const dl = docLanguage(meta, lang);
  const layout = applyOverrides(localize(template.manifest, dl), meta);
  const r = renderMarkdown(markdown, layout);
  const t = makeT(dl);
  const ctx = placeholderContext({ meta: r.meta, title: r.title, template, filePath, lang: dl, printing: mode === 'body' });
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
  if (layout.toc.enabled) {
    html += tocHtml(r.toc, layout.toc.title || t('toc.default'), layout.toc.pageNumbers === false ? null : tocPages);
    if (layout.toc.newPage) html += '<div class="qp-page-break"></div>';
  }
  html += sanitize(r.html) + '</main>';
  return { layout, page, ctx, result: r, html, watermark, coverHtml };
}

/**
 * PDF file name (without extension) from the template's `fileName` pattern, or the front matter
 * key `pdf-name`, e.g. "{{filestem}} - v{{version}}" or "{{isodate}} {{title}}".
 */
export function exportFileName({ markdown, template, filePath, lang }) {
  const { meta } = parseFrontMatter(markdown);
  const dl = docLanguage(meta, lang);
  const layout = applyOverrides(localize(template.manifest, dl), meta);
  const r = renderMarkdown(markdown, layout);
  const ctx = placeholderContext({ meta: r.meta, title: r.title, template, filePath, lang: dl, printing: false });
  const pattern = metaText(meta['pdf-name']) || template.manifest.fileName || '{{filestem}}';
  const name = expandText(pattern, ctx)
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim()
    .replace(/^[.\s-]+|[.\s]+$/g, '').slice(0, 150);
  return name || ctx.builtins.filestem || r.title.replace(/[\\/:*?"<>|]+/g, '-') || 'document';
}
