// Template manifest (template.json): defaults, normalization and per-document overrides
// from the front matter.
import { asBool } from './frontmatter.js';

export const PAGE_SIZES = {          // millimetres, portrait
  A3: [297, 420], A4: [210, 297], A5: [148, 210], B5: [176, 250],
  Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8],
};

/**
 * Parts of the PDF, in the order a template can arrange them. The cover is always first: it is
 * printed on its own, without margins, header and footer, and put in front of the other pages.
 */
export const SECTION_TYPES = ['cover', 'revisions', 'toc', 'document'];

/** A valid section order: known types once each, missing ones added at the end, cover first. */
export function normalizeSections(list) {
  const seen = new Set();
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (SECTION_TYPES.includes(s) && !seen.has(s)) { seen.add(s); out.push(s); }
  }
  for (const s of SECTION_TYPES) if (!seen.has(s)) out.push(s);
  return ['cover', ...out.filter((s) => s !== 'cover')];
}

const slotDefaults = () => ({
  enabled: true, left: '', center: '', right: '', html: '',
  fontFamily: '', fontSize: '8pt', color: '#555555', line: false, style: '',
});

export function defaultManifest() {
  return {
    name: 'Untitled template',
    description: '',
    page: { size: 'A4', orientation: 'portrait', margin: { top: '25mm', right: '20mm', bottom: '25mm', left: '20mm' } },
    style: 'style.css',
    titleBlock: true,
    sections: [...SECTION_TYPES],
    cover: { enabled: false, html: 'cover.html' },
    // revision history page ("cartiglio"): document data, version and history from the metadata
    revisions: { enabled: false, html: '', title: '', newPage: true },
    toc: { enabled: false, depth: 2, title: '', newPage: true, pageNumbers: true },
    headings: 'auto',          // auto: a lone "#" without `title:` becomes the title; keep: never
    numberSections: 'auto',    // auto: number unless headings are numbered by hand; true; false
    numberDepth: 3,            // deepest numbered level (1 = only "#")
    numberSeparator: '.',      // between levels: 1.2.3
    numberSuffix: '',          // after the number: "1.2." with "."
    watermark: '{{watermark}}',
    fileName: '{{filestem}}',  // PDF file name (without .pdf), with placeholders
    header: slotDefaults(),
    footer: { ...slotDefaults(), center: '{{page}} / {{pages}}' },
    variables: {},
    assets: {},
    i18n: {},                  // per language: { it: { name, description, variables, toc: { title }, revisions: { title } } }
  };
}

/** Name, description, variables and contents title in the given language, when the template has them. */
export function localize(manifest, lang) {
  const tr = manifest.i18n?.[lang];
  if (!tr) return manifest;
  const m = { ...manifest, variables: { ...manifest.variables, ...(tr.variables || {}) } };
  if (tr.name) m.name = tr.name;
  if (tr.description) m.description = tr.description;
  if (tr.toc?.title) m.toc = { ...m.toc, title: tr.toc.title };
  if (tr.revisions?.title) m.revisions = { ...m.revisions, title: tr.revisions.title };
  return m;
}

function merge(base, over) {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return over === undefined ? base : over;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(over)) {
    out[k] = base && typeof base[k] === 'object' && base[k] && !Array.isArray(base[k]) ? merge(base[k], v) : v;
  }
  return out;
}

export function normalizeManifest(raw) {
  const m = merge(defaultManifest(), raw || {});
  if (typeof m.cover === 'boolean') m.cover = { enabled: m.cover, html: 'cover.html' };
  if (typeof m.toc === 'boolean') m.toc = { ...defaultManifest().toc, enabled: m.toc };
  if (typeof m.revisions === 'boolean') m.revisions = { ...defaultManifest().revisions, enabled: m.revisions };
  for (const k of ['header', 'footer']) if (typeof m[k] === 'boolean') m[k] = { ...slotDefaults(), enabled: m[k] };
  m.sections = normalizeSections(m.sections);
  return m;
}

/** Page width/height in millimetres, honouring orientation. */
export function pageSizeMm(page) {
  let w, h;
  if (page.width && page.height) { w = toMm(page.width); h = toMm(page.height); }
  else [w, h] = PAGE_SIZES[page.size] || PAGE_SIZES.A4;
  if (page.orientation === 'landscape') [w, h] = [Math.max(w, h), Math.min(w, h)];
  return { width: w, height: h };
}

export function toMm(v) {
  if (typeof v === 'number') return v;
  const m = String(v ?? '').trim().match(/^(-?[\d.]+)\s*(mm|cm|in|pt|px)?$/);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  return { mm: n, cm: n * 10, in: n * 25.4, pt: n * 25.4 / 72, px: n * 25.4 / 96, undefined: n }[m[2]];
}

/**
 * Applies the front matter keys that change the layout:
 *   toc: true/false, toc-depth, toc-title, cover: true/false, revisions: true/false, title-block,
 *   number-sections (true/false/auto), number-depth (1-6), number-separator, number-suffix,
 *   header / footer: false, or a mapping {left, center, right}, watermark (text, used by {{watermark}}),
 *   page-size, orientation, margin (e.g. "20mm" or {top, right, bottom, left}).
 * A plain string `footer:` (or `header:`) is left alone: it is a value for placeholders.
 */
export function applyOverrides(manifest, meta) {
  const m = structuredClone(manifest);
  const tocOn = asBool(meta.toc, undefined);
  if (tocOn !== undefined) m.toc.enabled = tocOn;
  if (meta['toc-depth']) m.toc.depth = parseInt(meta['toc-depth'], 10) || m.toc.depth;
  if (meta['toc-title']) m.toc.title = String(meta['toc-title']);
  const tocPages = asBool(meta['toc-pages'], undefined);
  if (tocPages !== undefined) m.toc.pageNumbers = tocPages;
  const cover = asBool(meta.cover, undefined);
  if (cover !== undefined) m.cover.enabled = cover;
  const revisions = asBool(meta.revisions, undefined);
  if (revisions !== undefined) m.revisions.enabled = revisions;
  const tb = asBool(meta['title-block'], undefined);
  if (tb !== undefined) m.titleBlock = tb;
  if (meta['number-depth']) m.numberDepth = Math.min(6, Math.max(1, parseInt(meta['number-depth'], 10) || m.numberDepth));
  if (meta['number-separator'] !== undefined) m.numberSeparator = String(meta['number-separator']);
  if (meta['number-suffix'] !== undefined) m.numberSuffix = String(meta['number-suffix']);
  if (meta['number-sections'] !== undefined) {
    const v = asBool(meta['number-sections'], undefined);
    m.numberSections = v === undefined ? 'auto' : v;
  }
  for (const k of ['header', 'footer']) {
    const v = meta[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      m[k] = { ...m[k], enabled: true, html: '' };
      for (const s of ['left', 'center', 'right', 'html']) if (v[s] !== undefined) m[k][s] = String(v[s]);
      if (v.enabled !== undefined) m[k].enabled = asBool(v.enabled, true);
    } else if (asBool(v, undefined) === false && /^(false|no|off)$/i.test(String(v))) {
      m[k] = { ...m[k], enabled: false };
    }
  }
  if (meta['page-size']) m.page.size = String(meta['page-size']);
  if (meta.orientation) m.page.orientation = String(meta.orientation);
  if (meta.margin) {
    if (typeof meta.margin === 'object') Object.assign(m.page.margin, meta.margin);
    else for (const s of ['top', 'right', 'bottom', 'left']) m.page.margin[s] = String(meta.margin);
  }
  return m;
}
