// Print template store (Electron side): built-in templates (read-only, shipped in templates/print),
// the user's global templates (<userData>/templates/print) and the project's templates
// (<project>/.mdquill/templates/print). Lookup order and folder layout: template-store.js.
// A template is a folder with template.json, style.css and, optionally, cover.html, header.html,
// footer.html and image assets. Functions take the project root of the window that asks (or null).
import { app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { defaultManifest } from '../shared/template-model.js';
import { loadTemplateFrom, readTemplateFilesFrom } from './template-files.js';
import { load, dump, FAILSAFE_SCHEMA } from 'js-yaml';
import { scopeDirs, scopeMatches, listIn, findIn, uniqueIdIn, migrateUserTemplates, readManifestOf, docTemplateText } from './template-store.js';
import { normalizeDocManifest } from '../shared/doc-template.js';
import { packTemplate, unpackTemplate } from './template-bundle.js';

const builtInRoot = () => path.join(app.getAppPath(), 'templates');
const userRoot = () => path.join(app.getPath('userData'), 'templates');
export const userDir = () => path.join(userRoot(), 'print');

// the shared libraries ({id, name, root}[]), set by main (libraries.js)
let libraryRoots = () => [];
export const setLibraryRoots = (fn) => { libraryRoots = fn; };
const roots = (projectRoot) => ({ builtInRoot: builtInRoot(), userRoot: userRoot(), projectRoot, libraries: libraryRoots() });
const dirs = (projectRoot) => scopeDirs(roots(projectRoot));
/** Folders of the document templates, in lookup order. */
export const docDirs = (projectRoot) => scopeDirs(roots(projectRoot), 'documents');

/** Moves templates saved by 1.4 and earlier into the new layout; call once at start. */
export function migrate() {
  try { return migrateUserTemplates(userRoot()); } catch (err) { console.error('template migration:', err); return []; }
}

export function listTemplates(lang, projectRoot = null) {
  return listIn(dirs(projectRoot), 'print', lang);
}

const find = (id, projectRoot, scope = null) => findIn(dirs(projectRoot), id, 'print', scope);

/** Everything a renderer needs to use the template; falls back to the first available one. */
export function loadTemplate(id, projectRoot = null) {
  const found = find(id, projectRoot) || find('modern', projectRoot) || find(listTemplates('en', projectRoot)[0]?.id, projectRoot);
  if (!found) throw new Error('No templates available');
  return loadTemplateFrom(found);
}

/** Raw files of a template, for the template editor. */
export function readTemplateFiles(id, projectRoot = null) {
  const f = find(id, projectRoot);
  return f ? readTemplateFilesFrom(f) : null;
}

/** Folder for a new template in `scope` ('user' or 'project'). */
function scopeDir(scope, projectRoot) {
  const d = dirs(projectRoot).find((x) => scopeMatches(x, scope) && scope !== 'builtin');
  if (!d) throw new Error(`No ${scope} templates here`);
  return d.dir;
}

const uniqueId = (base, projectRoot) => uniqueIdIn(dirs(projectRoot), base);

/** The template, if it can be changed (not built-in). */
function writable(id, projectRoot) {
  const f = find(id, projectRoot);
  if (!f) throw new Error(`Template not found: ${id}`);
  if (f.builtIn) throw new Error('Built-in templates are read-only');
  if (f.library && libraryRoots().find((l) => l.id === f.library)?.writable === false) throw new Error('This library is read-only');
  return f;
}

const STARTER_CSS = `/* Template style sheet: applies to the preview and the PDF.
   Document structure: see src/renderer/base.css in the mdQuillPress repository. */
:root {
  --qp-font: "Inter", "Helvetica Neue", Helvetica, Arial, sans-serif;
  --qp-accent: #2563eb;
}
.qp-document { font-size: 10.5pt; line-height: 1.5; }
.qp-document h1 { color: var(--qp-accent); }
`;
const STARTER_COVER = `<div style="padding: 90mm 25mm 0; text-align: center;">
  {{logo}}
  <h1 style="font-size: 26pt; margin: 12mm 0 4mm;">{{title}}</h1>
  {{#if subtitle}}<p style="font-size: 14pt;">{{subtitle}}</p>{{/if}}
  <p>{{author}}</p>
  <p>{{version | date | today}}</p>
</div>
`;

/** Creates a new user template from the defaults. */
export function createTemplate(name, { projectRoot = null, scope = 'user' } = {}) {
  const id = uniqueId(name, projectRoot);
  const dir = path.join(scopeDir(scope, projectRoot), id);
  fs.mkdirSync(dir, { recursive: true });
  const m = defaultManifest();
  m.name = name;
  m.header = { ...m.header, left: '{{title}}', right: '{{version | date}}', fontFamily: 'Inter, sans-serif', line: true };
  m.footer = { ...m.footer, fontFamily: 'Inter, sans-serif' };
  fs.writeFileSync(path.join(dir, 'template.json'), JSON.stringify(m, null, 2));
  fs.writeFileSync(path.join(dir, 'style.css'), STARTER_CSS);
  fs.writeFileSync(path.join(dir, 'cover.html'), STARTER_COVER);
  return id;
}

export function duplicateTemplate(id, name, { projectRoot = null, scope = 'user' } = {}) {
  const src = find(id, projectRoot);
  if (!src) throw new Error(`Template not found: ${id}`);
  const newId = uniqueId(name, projectRoot);
  const base = scopeDir(scope, projectRoot);
  fs.mkdirSync(base, { recursive: true });
  fs.cpSync(src.dir, path.join(base, newId), { recursive: true });
  const mf = path.join(base, newId, 'template.json');
  const raw = JSON.parse(fs.readFileSync(mf, 'utf8'));
  raw.name = name;
  fs.writeFileSync(mf, JSON.stringify(raw, null, 2));
  return newId;
}

/**
 * Copies the template into the project under the same id, so that the documents of the project
 * that name it use the copy, also for whoever shares the project without having the template.
 */
export function copyTemplateToProject(id, projectRoot) {
  const src = find(id, projectRoot);
  if (!src) throw new Error(`Template not found: ${id}`);
  if (src.scope === 'project') return id;
  const base = scopeDir('project', projectRoot);
  fs.mkdirSync(base, { recursive: true });
  fs.cpSync(src.dir, path.join(base, id), { recursive: true });
  return id;
}

export function saveTemplate(id, manifest, files, projectRoot = null) {
  const f = writable(id, projectRoot);
  const m = structuredClone(manifest);
  m.style ||= 'style.css';
  if (files.css !== undefined) fs.writeFileSync(path.join(f.dir, m.style), files.css);
  if (files.cover !== undefined) {
    m.cover.html ||= 'cover.html';
    fs.writeFileSync(path.join(f.dir, m.cover.html), files.cover);
  }
  if (files.revisions !== undefined) {
    m.revisions ||= {};
    // an empty page means "the built-in layout": no file needed
    if (files.revisions.trim() || m.revisions.html) {
      m.revisions.html ||= 'revisions.html';
      fs.writeFileSync(path.join(f.dir, m.revisions.html), files.revisions);
    }
  }
  // header/footer custom HTML is kept inline in the manifest
  fs.writeFileSync(path.join(f.dir, 'template.json'), JSON.stringify(m, null, 2));
}

export async function deleteTemplate(id, projectRoot = null) {
  const f = writable(id, projectRoot);
  await shell.trashItem(f.dir);
}

export function importTemplate(folder, { projectRoot = null, scope = 'user' } = {}) {
  const raw = JSON.parse(fs.readFileSync(path.join(folder, 'template.json'), 'utf8'));
  const id = uniqueId(raw.name || path.basename(folder), projectRoot);
  const base = scopeDir(scope, projectRoot);
  fs.mkdirSync(base, { recursive: true });
  fs.cpSync(folder, path.join(base, id), { recursive: true });
  return id;
}

export function setTemplateAsset(id, name, srcPath, projectRoot = null) {
  const f = writable(id, projectRoot);
  const mf = path.join(f.dir, 'template.json');
  const raw = JSON.parse(fs.readFileSync(mf, 'utf8'));
  raw.assets ||= {};
  if (raw.assets[name]) fs.rmSync(path.join(f.dir, raw.assets[name]), { force: true });
  if (srcPath) {
    const file = `${name}${path.extname(srcPath).toLowerCase()}`;
    fs.copyFileSync(srcPath, path.join(f.dir, file));
    raw.assets[name] = file;
  } else delete raw.assets[name];
  fs.writeFileSync(mf, JSON.stringify(raw, null, 2));
}

export function templateDir(id, projectRoot = null) {
  return find(id, projectRoot)?.dir;
}

// ---------------------------------------------------------------- document templates (manager)
// Same places and lookup order as the print templates, kind 'documents' (template.yml + template.md).
const kindDirs = (kind, projectRoot) => (kind === 'documents' ? docDirs(projectRoot) : dirs(projectRoot));
const findKind = (kind, id, projectRoot) => findIn(kindDirs(kind, projectRoot), id, kind);
const kindScopeDir = (kind, scope, projectRoot) => {
  const d = kindDirs(kind, projectRoot).find((x) => scopeMatches(x, scope) && scope !== 'builtin');
  if (!d) throw new Error(`No ${scope} templates here`);
  return d.dir;
};
function writableKind(kind, id, projectRoot) {
  const f = findKind(kind, id, projectRoot);
  if (!f) throw new Error(`Template not found: ${id}`);
  if (f.builtIn) throw new Error('Built-in templates are read-only');
  if (f.library && libraryRoots().find((l) => l.id === f.library)?.writable === false) throw new Error('This library is read-only');
  return f;
}

/** Files of a document template for the editor: manifest as written (not localized) and text. */
export function readDocTemplateFiles(id, projectRoot = null) {
  const f = findKind('documents', id, projectRoot);
  if (!f) return null;
  const variants = fs.readdirSync(f.dir).filter((n) => /^template\.[\w-]+\.md$/.test(n));
  return { ...f, manifest: readManifestOf('documents', f.dir), text: docTemplateText(f.dir, null), variants };
}

export function saveDocTemplateFiles(id, manifest, text, projectRoot = null) {
  const f = writableKind('documents', id, projectRoot);
  const m = normalizeDocManifest(manifest);
  const out = { name: m.name, description: m.description, title: m.title };
  if (m.fileName) out.fileName = m.fileName;
  if (m.inputLabel) out.inputLabel = m.inputLabel;
  if (m.fields.length) out.fields = m.fields.map((x) => ({ key: x.key, label: x.label, ...(x.required ? { required: true } : {}), ...(x.default ? { default: x.default } : {}) }));
  if (Object.keys(m.meta).length) out.meta = m.meta;
  if (!m.metaTitle) out.metaTitle = false;
  if (Object.keys(m.i18n).length) out.i18n = m.i18n;
  fs.writeFileSync(path.join(f.dir, 'template.yml'), dump(out, { lineWidth: -1 }));
  fs.writeFileSync(path.join(f.dir, 'template.md'), text);
}

export function createDocTemplate(name, { projectRoot = null, scope = 'user' } = {}) {
  const id = uniqueIdIn(docDirs(projectRoot), name);
  const dir = path.join(kindScopeDir('documents', scope, projectRoot), id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'template.yml'), dump({ name, description: '', title: '{{input}}' }, { lineWidth: -1 }));
  fs.writeFileSync(path.join(dir, 'template.md'), '');
  return id;
}

/** Copies a template of `kind` into `scope` under a new id, with a new name. */
export function duplicateKind(kind, id, name, { projectRoot = null, scope = 'user' } = {}) {
  if (kind === 'print') return duplicateTemplate(id, name, { projectRoot, scope });
  const src = findKind(kind, id, projectRoot);
  if (!src) throw new Error(`Template not found: ${id}`);
  const newId = uniqueIdIn(docDirs(projectRoot), name);
  const dest = path.join(kindScopeDir(kind, scope, projectRoot), newId);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src.dir, dest, { recursive: true });
  const m = load(fs.readFileSync(path.join(dest, 'template.yml'), 'utf8'), { schema: FAILSAFE_SCHEMA }) || {};
  m.name = name;
  if (m.i18n && typeof m.i18n === 'object') for (const l of Object.values(m.i18n)) if (l && typeof l === 'object') delete l.name;
  fs.writeFileSync(path.join(dest, 'template.yml'), dump(m, { lineWidth: -1 }));
  return newId;
}

export function copyKindToProject(kind, id, projectRoot) {
  if (kind === 'print') return copyTemplateToProject(id, projectRoot);
  const src = findKind(kind, id, projectRoot);
  if (!src) throw new Error(`Template not found: ${id}`);
  if (src.scope === 'project') return id;
  const base = kindScopeDir(kind, 'project', projectRoot);
  fs.mkdirSync(base, { recursive: true });
  fs.cpSync(src.dir, path.join(base, id), { recursive: true });
  return id;
}

export async function deleteKind(kind, id, projectRoot = null) {
  if (kind === 'print') return deleteTemplate(id, projectRoot);
  await shell.trashItem(writableKind(kind, id, projectRoot).dir);
}

/**
 * Copies a template of either kind into a library ("library:<id>") or the project, keeping its
 * id when that place does not have it yet. Returns the id in the new place.
 */
export function copyKindTo(kind, id, scope, projectRoot = null) {
  const src = findKind(kind, id, projectRoot);
  if (!src) throw new Error(`Template not found: ${id}`);
  const base = kindScopeDir(kind, scope, projectRoot);
  if (path.resolve(path.dirname(src.dir)) === path.resolve(base)) return id;
  let nid = id;
  for (let n = 2; fs.existsSync(path.join(base, nid)); n++) nid = `${id}-${n}`;
  fs.mkdirSync(base, { recursive: true });
  fs.cpSync(src.dir, path.join(base, nid), { recursive: true });
  return nid;
}

export const kindDir = (kind, id, projectRoot = null) => findKind(kind, id, projectRoot)?.dir;

/** The .mdqtemplate text of a template. */
export function exportKind(kind, id, projectRoot = null) {
  const f = findKind(kind, id, projectRoot);
  if (!f) throw new Error(`Template not found: ${id}`);
  return packTemplate(f.dir, kind, id);
}

/** Imports a .mdqtemplate text into `scope`; returns {kind, id}. */
export function importBundle(text, { projectRoot = null, scope = 'user' } = {}) {
  return unpackTemplate(text, { dirsFor: (kind) => kindDirs(kind, projectRoot), scopeDirFor: (kind) => kindScopeDir(kind, scope, projectRoot) });
}
