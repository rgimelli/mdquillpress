// The metadata of a document: one place that combines the values coming from outside the file
// (project and folder defaults, kept by the project manager) with the front matter.
//
// `layers` lists the outside sources from the lowest priority to the highest, e.g.
//   [{ source: 'project', values: {...} }, { source: 'folder:procedures', values: {...} }]
// The front matter is always applied last, so it wins. Without layers the result is exactly the
// front matter, as before.
import { parseFrontMatter, metaText } from './frontmatter.js';

export const FRONT_MATTER = 'frontmatter';

/** Keys whose mappings are combined field by field instead of replaced as a whole. */
const MERGED = new Set(['header', 'footer', 'margin', 'doc']);

/** Fields of the document group that a lone file writes as plain keys (code: PRC-004). */
export const DOC_KEYS = ['code', 'owner', 'approver', 'status'];

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * @param {string} markdown the whole file
 * @param {{source: string, values: object}[]} layers
 * @returns {{meta: object, origins: Record<string, string>, body: string, lineOffset: number, error: string|null}}
 *   origins: the source of each key (and of each field of a combined mapping, as "key.field")
 */
export function resolveMeta(markdown, layers = []) {
  const fm = parseFrontMatter(markdown);
  const meta = {};
  const origins = {};
  for (const { source, values } of [...layers, { source: FRONT_MATTER, values: fm.meta }]) {
    if (!isMap(values)) continue;
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) continue;
      if (MERGED.has(key) && isMap(value) && isMap(meta[key])) {
        meta[key] = { ...meta[key], ...value };
      } else {
        meta[key] = value;
        for (const k of Object.keys(origins)) if (k.startsWith(`${key}.`)) delete origins[k];
      }
      origins[key] = source;
      if (MERGED.has(key) && isMap(value)) for (const field of Object.keys(value)) origins[`${key}.${field}`] = source;
    }
  }
  // With outside layers (a project), plain keys of the front matter are also fields of `doc`, so
  // that `owner:` written in the file wins over an owner inherited from a folder.
  if (layers.length && isMap(fm.meta)) {
    for (const k of DOC_KEYS) {
      const v = fm.meta[k];
      if (v === undefined || (isMap(fm.meta.doc) && fm.meta.doc[k] !== undefined)) continue;
      meta.doc = { ...(isMap(meta.doc) ? meta.doc : {}), [k]: v };
      origins[`doc.${k}`] = FRONT_MATTER;
    }
  }
  return { meta, origins, body: fm.body, lineOffset: fm.lineOffset, error: fm.error };
}

/** Template named by the metadata (`template:`), else the fallback. */
export function templateIdOf(meta, fallback) {
  return metaText(meta?.template) || fallback;
}
