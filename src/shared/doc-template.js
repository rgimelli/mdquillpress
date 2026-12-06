// Document templates: the manifest (template.yml) and what a new document gets from it. Shared by
// the main process (creation) and the windows (live preview of title and file name).
//
//   template.yml   name, description, title, fileName, inputLabel, fields, meta, metaTitle, i18n
//   template.md    the content (template.<lang>.md wins for that language)
//
// Placeholders, the same language as the print templates (shared/placeholders.js), with:
//   {{input}}            the title typed in the dialog        {{input.<key>}}  a field of `fields`
//   {{title}}            the final title (from `title`)       {{code}}         the next project code
//   {{isodate}}          today, always YYYY-MM-DD             {{today}}        today, in words
//   {{year}} {{month}} {{day}} {{time}}                       {{author}} {{project}} {{folder}}
//   \{{ … }}             a literal {{ … }} in the new document
import { expandRaw } from './placeholders.js';
import { asBool } from './frontmatter.js';

const str = (v) => (v === undefined || v === null ? '' : String(v));

/** template.yml, completed with defaults; unknown keys are kept. */
export function normalizeDocManifest(raw) {
  const m = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
  m.name = str(m.name) || 'Template';
  m.description = str(m.description);
  m.title = str(m.title) || '{{input}}';
  m.fileName = str(m.fileName);               // '' = '{{code}} {{title}}' in a project, '{{title}}' outside
  m.inputLabel = str(m.inputLabel);
  m.fields = (Array.isArray(m.fields) ? m.fields : [])
    .filter((f) => f && typeof f === 'object' && /^[\w-]+$/.test(str(f.key)))
    .map((f) => ({ key: str(f.key), label: str(f.label) || str(f.key), required: asBool(f.required, false), default: str(f.default) }));
  m.meta = m.meta && typeof m.meta === 'object' && !Array.isArray(m.meta) ? m.meta : {};
  m.metaTitle = asBool(m.metaTitle, true);    // the title goes in the metadata (`title:`)
  m.i18n = m.i18n && typeof m.i18n === 'object' ? m.i18n : {};
  return m;
}

/** Name, description, input label and field labels in `lang`, when the manifest has them. */
export function localizeDoc(m, lang) {
  const l = (lang && m.i18n?.[lang]) || {};
  const labels = l.fields && typeof l.fields === 'object' ? l.fields : {};
  return {
    ...m,
    name: str(l.name) || m.name,
    description: str(l.description) || m.description,
    inputLabel: str(l.inputLabel) || m.inputLabel,
    fields: m.fields.map((f) => ({ ...f, label: str(labels[f.key]) || f.label })),
  };
}

const pad = (n) => String(n).padStart(2, '0');

/** The placeholder context of a new document. */
export function creationContext({ input = '', fields = {}, now = new Date(), lang = 'en', code = '', author = '', project = '', folder = '' }) {
  const builtins = {
    input: str(input).trim(), code: str(code), author: str(author), project: str(project), folder: str(folder),
    isodate: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    today: now.toLocaleDateString(lang || undefined, { year: 'numeric', month: 'long', day: 'numeric' }),
    year: String(now.getFullYear()), month: pad(now.getMonth() + 1), day: pad(now.getDate()),
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
  const values = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, str(v).trim()]));
  // {{input.key}} is looked up in the "front matter" scope, {{input}} falls through to the built-in
  return { meta: { input: values }, vars: {}, builtins };
}

const oneLine = (s) => str(s).replace(/\s+/g, ' ').trim();

/** {title, fileName (without .md)} of a new document. */
export function composeNames(manifest, ctx, { inProject = false } = {}) {
  const title = oneLine(expandRaw(manifest.title || '{{input}}', ctx));
  const withTitle = { ...ctx, builtins: { ...ctx.builtins, title } };
  const pattern = manifest.fileName || (inProject ? '{{code}} {{title}}' : '{{title}}');
  const fileName = oneLine(expandRaw(pattern, withTitle)).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-');
  return { title, fileName, ctx: withTitle };
}

/** The content of a new document: the template text with its placeholders filled in. */
export function composeContent(text, ctx) {
  return expandRaw(text, ctx);
}

/** The first error of the values typed in the dialog (a required field left empty), or null. */
export function missingField(manifest, { input = '', fields = {} }) {
  if (!str(input).trim() && /\{\{\s*input\s*[}|?]/.test(`${manifest.title} ${manifest.fileName}`)) return 'input';
  for (const f of manifest.fields) if (f.required && !str(fields[f.key]).trim()) return f.key;
  return null;
}
