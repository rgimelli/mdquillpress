// Document templates: list and create documents from them, save a document as a template.
// No Electron here, so the tests can use it; folders and lookup order in template-store.js.
import fs from 'node:fs';
import path from 'node:path';
import { dump } from 'js-yaml';
import { listIn, findIn, readManifestOf, docTemplateText, uniqueIdIn } from './template-store.js';
import { localizeDoc, creationContext, composeNames, composeContent, missingField } from '../shared/doc-template.js';
import { splitFrontMatter, setFrontMatterKey } from '../shared/frontmatter.js';
import * as project from './project.js';

export const listDocTemplates = (dirs, lang) => listIn(dirs, 'documents', lang);

/** The template `id`: {id, scope, dir, manifest (localized), text}, or null. */
export function readDocTemplate(dirs, id, lang) {
  const f = findIn(dirs, id, 'documents');
  if (!f) return null;
  return { ...f, manifest: localizeDoc(readManifestOf('documents', f.dir), lang), text: docTemplateText(f.dir, lang) };
}

/**
 * Copies the template's `assets/` next to the new document (assets/<file>); a file already there
 * with other content gets a free name, and the links in the text follow. Returns the text.
 */
export function copyAssets(templateDir, docDir, text) {
  const src = path.join(templateDir, 'assets');
  let names = [];
  try { names = fs.readdirSync(src, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name); } catch { return text; }
  if (!names.length) return text;
  const dest = path.join(docDir, 'assets');
  fs.mkdirSync(dest, { recursive: true });
  for (const name of names) {
    const data = fs.readFileSync(path.join(src, name));
    let target = name;
    const ext = path.extname(name);
    for (let n = 2; ; n++) {
      const p = path.join(dest, target);
      if (!fs.existsSync(p)) { fs.writeFileSync(p, data); break; }
      if (fs.readFileSync(p).equals(data)) break;
      target = `${path.basename(name, ext)}-${n}${ext}`;
    }
    if (target !== name) text = text.split(`assets/${name}`).join(`assets/${target}`);
  }
  return text;
}

/** Metadata of the template as front matter keys of the new text (for a file outside a project). */
function withFrontMatter(text, meta) {
  const entries = Object.entries(meta).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (!entries.length) return text;
  if (splitFrontMatter(text).yaml === null) return `---\n${dump(Object.fromEntries(entries), { lineWidth: -1 }).trimEnd()}\n---\n${text}`;
  let out = text;
  for (const [k, v] of entries) if (typeof v !== 'object') out = setFrontMatterKey(out, k, String(v));
  return out;
}

/**
 * Creates a document from the template `id`.
 *  - in a project (projectRoot): the file in `folder`, with the next code and its record; returns {rel}
 *  - elsewhere: returns {content, fileName} for a new unsaved window
 * Values: {input, fields}. Errors: Error with code MISSING (key in `key`), NOT_FOUND, or a ProjectError.
 */
export function createFromTemplate({ dirs, id, lang = 'en', now = new Date(), values = {}, author = '', projectRoot = null, folder = '' }) {
  const tpl = readDocTemplate(dirs, id, lang);
  if (!tpl) throw Object.assign(new Error(`Template not found: ${id}`), { code: 'NOT_FOUND' });
  const m = tpl.manifest;
  const missing = missingField(m, values);
  if (missing) throw Object.assign(new Error(`Missing value: ${missing}`), { code: 'MISSING', key: missing });
  const inProject = !!projectRoot;
  const code = inProject ? project.nextCode(projectRoot, folder) : '';
  const projectName = inProject ? project.readProject(projectRoot).name : '';
  const ctx = creationContext({ input: values.input, fields: values.fields, now, lang, code, author, project: projectName,
                                folder: folder ? folder.split('/').pop() : '' });
  const { title, fileName, ctx: full } = composeNames(m, ctx, { inProject });
  if (!fileName) throw Object.assign(new Error('Missing value: input'), { code: 'MISSING', key: 'input' });
  let content = composeContent(tpl.text, full);
  const meta = Object.fromEntries(Object.entries(m.meta).map(([k, v]) => [k, typeof v === 'string' ? composeContent(v, full) : v]));
  if (inProject) {
    const docDir = path.join(projectRoot, ...(folder ? folder.split('/') : []));
    content = copyAssets(tpl.dir, docDir, content);
    const rel = project.createDocument(projectRoot, folder, { code, title, name: fileName, content, meta, metaTitle: m.metaTitle });
    return { rel, title };
  }
  content = withFrontMatter(content, { ...(m.metaTitle && title ? { title } : {}), ...meta });
  return { content, fileName, title, templateDir: tpl.dir };
}

/**
 * Copies the images a document links to (relative paths that exist, next to `docDir`) into
 * `<templateDir>/assets/` and points the links there. Returns the text.
 */
export function collectImages(text, docDir, templateDir) {
  const used = new Map();   // source path -> assets name
  const take = (ref) => {
    if (!ref || /^([a-z][\w+.-]*:|\/|#|assets\/)/i.test(ref)) return null;
    let file;
    try { file = path.resolve(docDir, decodeURIComponent(ref)); } catch { return null; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
    if (!used.has(file)) {
      const dest = path.join(templateDir, 'assets');
      fs.mkdirSync(dest, { recursive: true });
      const ext = path.extname(file);
      let name = path.basename(file);
      for (let n = 2; fs.existsSync(path.join(dest, name)); n++) name = `${path.basename(file, ext)}-${n}${ext}`;
      fs.copyFileSync(file, path.join(dest, name));
      used.set(file, name);
    }
    return `assets/${used.get(file)}`;
  };
  return text
    .replace(/(!\[[^\]]*\]\()(<[^>]+>|[^)\s]+)((?:\s+"[^"]*")?\))/g, (m, a, ref, b) => {
      const r = take(ref.replace(/^<|>$/g, ''));
      return r ? `${a}${r}${b}` : m;
    })
    .replace(/(<img\b[^>]*\bsrc=")([^"]+)(")/gi, (m, a, ref, b) => { const r = take(ref); return r ? `${a}${r}${b}` : m; });
}

/**
 * Writes a new document template in `scopeDir` and returns its id.
 * t: {name, description, title, fileName, inputLabel, fields, meta, metaTitle}; text: template.md;
 * docDir: the folder of the document it comes from, for its images (null: none).
 */
export function saveDocTemplate({ dirs, scopeDir, t, text, docDir = null }) {
  const id = uniqueIdIn(dirs, t.name);
  const dir = path.join(scopeDir, id);
  fs.mkdirSync(dir, { recursive: true });
  const manifest = {
    name: String(t.name).trim(), description: String(t.description || '').trim(), title: t.title || '{{input}}',
    ...(t.fileName ? { fileName: t.fileName } : {}), ...(t.inputLabel ? { inputLabel: t.inputLabel } : {}),
    ...(t.fields?.length ? { fields: t.fields } : {}), ...(t.meta && Object.keys(t.meta).length ? { meta: t.meta } : {}),
    ...(t.metaTitle === false ? { metaTitle: false } : {}),
  };
  fs.writeFileSync(path.join(dir, 'template.yml'), dump(manifest, { lineWidth: -1 }));
  fs.writeFileSync(path.join(dir, 'template.md'), docDir ? collectImages(text, docDir, dir) : text);
  return id;
}

/** A new template id (folder name) from `name`, free in every scope. */
export const newDocTemplateId = (dirs, name) => uniqueIdIn(dirs, name);
