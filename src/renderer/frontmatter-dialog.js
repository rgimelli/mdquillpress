// Front matter editor: a dialog listing the keys mdQuillPress understands (empty when not set),
// the variables of the current template and any other key already in the document. Applying it
// rewrites only the keys that changed, so comments and the order of the others are kept.
import { dump, load, FAILSAFE_SCHEMA } from 'js-yaml';
import { splitFrontMatter, parseFrontMatter } from '../shared/frontmatter.js';

export const BOOL = [['', '—'], ['true', 'true'], ['false', 'false']];
const n = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => [String(a + i), String(a + i)]);

/** Field list: [key, kind, options]. kind: text | select | template */
export function fieldGroups(t) {
  return [
    [t('fm.document'), [
      ['title', 'text'], ['subtitle', 'text'], ['author', 'text'], ['date', 'text'], ['version', 'text'],
      ['lang', 'select', [['', '—'], ['en', 'English'], ['it', 'Italiano']]],
      ['subject', 'text'], ['keywords', 'text'], ['footer', 'text'], ['watermark', 'text'],
    ]],
    [t('fm.layout'), [
      ['template', 'template'],
      ['page-size', 'select', [['', '—'], ...['A3', 'A4', 'A5', 'B5', 'Letter', 'Legal', 'Tabloid'].map((s) => [s, s])]],
      ['orientation', 'select', [['', '—'], ['portrait', t('tpl.portrait')], ['landscape', t('tpl.landscape')]]],
      ['margin', 'text'],
      ['cover', 'select', BOOL], ['revisions', 'select', BOOL], ['title-block', 'select', BOOL],
      ['pdf-name', 'text'],
    ]],
    [t('fm.contents'), [
      ['toc', 'select', BOOL], ['toc-depth', 'select', [['', '—'], ...n(1, 4)]], ['toc-title', 'text'], ['toc-pages', 'select', BOOL],
    ]],
    [t('fm.numbering'), [
      ['number-sections', 'select', [['', '—'], ['true', 'true'], ['false', 'false'], ['auto', 'auto']]],
      ['number-depth', 'select', [['', '—'], ...n(1, 6)]],
      ['number-separator', 'text'], ['number-suffix', 'text'],
    ]],
  ];
}

/**
 * Keys where an empty value is a choice, not "not set": `watermark: ""` switches off the template's
 * watermark (placeholders.js). An empty field means "inherit" in the forms, so these keys get a
 * "None" box beside the field.
 */
export const NONE_KEYS = new Set(['watermark']);

/** The "None" box of a field: checked, the field is emptied and disabled; returns {el, box}. */
export function noneToggle(t, input, { checked = false, disabled = false, onChange = () => {} } = {}) {
  const el = document.createElement('label');
  el.className = 'fm-none';
  el.title = t('mf.noneHint');
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = checked;
  box.disabled = disabled;
  el.append(box, document.createTextNode(t('mf.none')));
  const sync = () => {
    if (box.checked) input.value = '';
    input.disabled = box.checked || disabled;
    onChange();
  };
  box.addEventListener('change', sync);
  sync();
  return { el, box };
}

const RAW = /^(true|false|auto|portrait|landscape|[1-6]|A[345]|B5|Letter|Legal|Tabloid|en|it)$/;

/** One YAML scalar line, quoted when YAML would read it differently. */
function scalarLine(key, value, kind) {
  if (kind === 'select' && RAW.test(value)) return `${key}: ${value}`;
  const plain = /^[^\s\-?:,[\]{}#&*!|>'"%@`][^#]*$/.test(value) && !/:\s|\s$/.test(value)
    && !/^(true|false|yes|no|on|off|null|~|[-+]?[\d.]+(e[-+]?\d+)?)$/i.test(value);
  return `${key}: ${plain ? value : JSON.stringify(value)}`;
}

/** Text for a value as the dialog shows it; mappings and lists as YAML. */
export function valueText(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return dump(v, { lineWidth: -1 }).trimEnd();
  return String(v);
}

/** Top-level key blocks of the YAML text: [{key, start, end}] in line indexes. */
function blocks(lines) {
  const out = [];
  lines.forEach((line, i) => {
    const m = line.match(/^([A-Za-z0-9_][\w.-]*)\s*:/);
    const open = out.length && out[out.length - 1].end === lines.length;
    if (m) { if (open) out[out.length - 1].end = i; out.push({ key: m[1], start: i, end: lines.length }); }
    else if (/^\S/.test(line) && open) out[out.length - 1].end = i;
  });
  return out;
}

/**
 * Returns the document with the changed keys rewritten.
 * @param {string} text the document
 * @param {Array<{key, value: string, kind, multiline: boolean, none?: boolean}>} changes value "" removes
 *   the key; none writes `key: ""`
 */
export function applyChanges(text, changes) {
  const fm = splitFrontMatter(text);
  let lines = fm.yaml === null ? [] : fm.yaml.split(/\r?\n/);
  for (const c of changes) {
    const b = blocks(lines).find((x) => x.key === c.key);
    let repl = [];
    if (c.none) repl = [`${c.key}: ""`];
    else if (c.value.trim() !== '') {
      if (c.multiline || /\n/.test(c.value)) {
        let parsed;
        try { parsed = load(c.value, { schema: FAILSAFE_SCHEMA }); } catch (e) { throw new Error(`${c.key}: ${e.message.split('\n')[0]}`); }
        repl = typeof parsed === 'object' && parsed !== null
          ? [`${c.key}:`, ...dump(parsed, { lineWidth: -1 }).trimEnd().split('\n').map((l) => `  ${l}`)]
          : [scalarLine(c.key, String(parsed ?? ''), c.kind)];
      } else {
        repl = [scalarLine(c.key, c.value.trim(), c.kind)];
      }
    }
    if (b) lines.splice(b.start, b.end - b.start, ...repl);
    else lines.push(...repl);
  }
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!lines.length) return fm.yaml === null ? text : fm.body.replace(/^\r?\n/, '');
  const head = `---\n${lines.join('\n')}\n---\n`;
  return fm.yaml === null ? `${head}\n${text}` : head + fm.body;
}

/** Keys of the document that are not in the field list nor template variables. */
export function otherKeys(meta, known) {
  return Object.keys(meta).filter((k) => !known.has(k));
}

export { parseFrontMatter };
