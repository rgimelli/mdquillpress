// Placeholder language used in header, footer, cover and watermark templates.
//
//   {{title}}                      a value (front matter, template variable or built-in), HTML-escaped
//   {{version | date | "draft"}}   the first non-empty alternative; "..." is literal text
//                                  (a front matter key set to "" counts as given: `watermark: ""`)
//   {{version ? "Version" : "Date"}}  condition ? then : else (each side may use alternatives)
//   {{#if author}} ... {{else}} ... {{/if}}   conditional block (not nested)
//
// Lookup order for a name: front matter, template variables, built-ins.
// Built-ins: page, pages (header/footer only), today, isodate (YYYY-MM-DD), year, filename,
// filestem (file name without extension), logo (<img>), asset.NAME (data URI),
// revisions.table (history table, revision history page only), working ("working" when the text
// changed since its last version, else empty: {{working ? "WORKING COPY"}}).
// `meta.NAME` and `var.NAME` force the front matter or the template variable.
import { metaText } from './frontmatter.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

function tokenize(expr) {
  const tokens = [];
  const re = /\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([?:|])|([^\s?:|"']+))/gy;
  let m;
  while (re.lastIndex < expr.length && (m = re.exec(expr))) {
    if (m[1] !== undefined || m[2] !== undefined) {
      tokens.push({ t: 'str', v: (m[1] ?? m[2]).replace(/\\(.)/g, '$1') });
    } else if (m[3]) tokens.push({ t: m[3] });
    else if (m[4]) tokens.push({ t: 'name', v: m[4] });
  }
  return tokens;
}

/**
 * @param {object} ctx  { meta, vars, builtins } where builtins maps name -> {html} | string
 */
function evaluate(expr, ctx) {
  const tokens = tokenize(expr);
  let i = 0;
  // An atom is "set" when it has a value or the front matter sets it explicitly to "" (e.g.
  // `watermark: ""`): alternatives stop at the first set atom, so "" can switch a default off.
  const atom = () => {
    const tk = tokens[i++];
    if (!tk) return { value: '', set: false };
    if (tk.t === 'str') return { value: tk.v, set: true };   // literal: trusted template text
    if (tk.t === 'name') return lookup(tk.v, ctx);
    return { value: '', set: false };
  };
  const alternatives = () => {
    let r = atom();
    while (tokens[i] && tokens[i].t === '|') {
      i++;
      const next = atom();
      if (!r.set) r = next;
    }
    return r.value;
  };
  const cond = alternatives();
  if (tokens[i] && tokens[i].t === '?') {
    i++;
    const a = alternatives();
    let b = '';
    if (tokens[i] && tokens[i].t === ':') { i++; b = alternatives(); }
    return cond ? a : b;
  }
  return cond;
}

function lookup(name, ctx) {
  const { meta = {}, vars = {}, builtins = {} } = ctx;
  const esc = ctx.raw ? String : escapeHtml;
  let scope = null;
  let key = name;
  const dot = name.indexOf('.');
  if (dot > 0) {
    const head = name.slice(0, dot);
    if (head === 'meta' || head === 'var') { scope = head; key = name.slice(dot + 1); }
  }
  if (scope !== 'var') {
    const raw = getPath(meta, key);
    const v = metaText(raw);
    if (v) return { value: esc(v), set: true };
    if (raw === '') return { value: '', set: true };
  }
  if (scope !== 'meta') {
    const v = metaText(getPath(vars, key));
    if (v) return { value: esc(v), set: true };
  }
  if (!scope && Object.prototype.hasOwnProperty.call(builtins, key)) {
    const b = builtins[key];
    const value = typeof b === 'object' && b ? b.html : esc(b);
    return { value, set: !!value };
  }
  return { value: '', set: false };
}

function getPath(obj, key) {
  if (!obj) return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
  return key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
}

export function expand(template, ctx) {
  if (!template) return '';
  let s = String(template);
  // conditional blocks
  s = s.replace(/\{\{#if\s+([^}]*)\}\}([\s\S]*?)(?:\{\{else\}\}([\s\S]*?))?\{\{\/if\}\}/g,
    (_, expr, yes, no = '') => (evaluate(expr, ctx) ? yes : no));
  return s.replace(/\{\{\s*([^#/][^}]*?)\s*\}\}/g, (_, expr) => evaluate(expr, ctx));
}

/**
 * Expansion into plain text, values as they are (no HTML escaping), for documents created from a
 * template: `\{{` stays as a literal `{{`.
 */
export function expandRaw(template, ctx) {
  const KEEP = '\u0000LBRACE\u0000';
  return expand(String(template ?? '').split('\\{{').join(KEEP), { ...ctx, raw: true }).split(KEEP).join('{{');
}

/** Text value of an expansion, for places that take plain text (watermark, PDF metadata). */
export function expandText(template, ctx) {
  const html = expand(template, ctx);
  return html.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g,
    (m) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }[m]));
}

export const PLACEHOLDER_HELP = [
  ['{{title}}', 'title'],
  ['{{subtitle}}', 'subtitle'],
  ['{{author}}', 'author'],
  ['{{date}}', 'date'],
  ['{{version}}', 'version'],
  ['{{page}}', 'page'],
  ['{{pages}}', 'pages'],
  ['{{today}}', 'today'],
  ['{{isodate}}', 'isodate'],
  ['{{filestem}}', 'filestem'],
  ['{{filename}}', 'filename'],
  ['{{logo}}', 'logo'],
  ['{{revisions.table}}', 'revtable'],
  ['{{version | date}}', 'alternatives'],
  ['{{version ? "Version" : "Date"}}', 'condition'],
  ['{{#if author}}…{{/if}}', 'ifblock'],
];
