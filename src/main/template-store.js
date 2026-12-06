// Where templates live and which one an id names. No Electron here, so the tests can use it.
//
// Two kinds of template, each in up to three places ("scopes"), searched in this order:
//
//   scope     print templates (PDF and preview)        document templates (phase 3)
//   project   <project>/.mdquill/templates/print/<id>   <project>/.mdquill/templates/documents/<id>
//   library   <library>/print/<id>                      <library>/documents/<id>   (one per shared library)
//   user      <userData>/templates/print/<id>          <userData>/templates/documents/<id>
//   builtin   <app>/templates/print/<id>               <app>/templates/documents/<id>
//
// The first scope that has the id wins, so a project can redefine a global or built-in template
// under the same id, and every document of the project then uses the project's copy.
import fs from 'node:fs';
import path from 'node:path';
import { load, FAILSAFE_SCHEMA } from 'js-yaml';
import { normalizeManifest, localize } from '../shared/template-model.js';
import { normalizeDocManifest, localizeDoc } from '../shared/doc-template.js';
import { PROJECT_DIR } from './project.js';

export const KINDS = ['print', 'documents'];
export const SCOPES = ['project', 'library', 'user', 'builtin'];
export const MANIFEST = { print: 'template.json', documents: 'template.yml' };

/** The manifest of the template in `dir`, normalized. Throws when it is missing or not valid. */
export function readManifestOf(kind, dir) {
  const text = fs.readFileSync(path.join(dir, MANIFEST[kind]), 'utf8');
  return kind === 'print' ? normalizeManifest(JSON.parse(text)) : normalizeDocManifest(load(text, { schema: FAILSAFE_SCHEMA }));
}

/** The text of a document template in `lang` (template.<lang>.md, else template.md). */
export function docTemplateText(dir, lang) {
  for (const f of [lang && `template.${lang}.md`, 'template.md'].filter(Boolean)) {
    try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { /* next */ }
  }
  return '';
}

/** Folder of the project's templates of `kind`. */
export const projectTemplatesDir = (root, kind = 'print') => path.join(root, PROJECT_DIR, 'templates', kind);

/**
 * The folders to search, in order: [{scope, dir}].
 * @param {{builtInRoot: string, userRoot: string, projectRoot?: string|null, libraries?: {id, name, root}[]}} roots
 *   builtInRoot and userRoot are the `templates` folders (of the app and of the user data);
 *   libraries: the shared libraries (git clones), each with print/ and documents/ at its top.
 */
export function scopeDirs({ builtInRoot, userRoot, projectRoot = null, libraries = [] }, kind = 'print') {
  return [
    ...(projectRoot ? [{ scope: 'project', dir: projectTemplatesDir(projectRoot, kind) }] : []),
    ...libraries.map((l) => ({ scope: 'library', dir: path.join(l.root, kind), library: l.id, libraryName: l.name })),
    { scope: 'user', dir: path.join(userRoot, kind) },
    { scope: 'builtin', dir: path.join(builtInRoot, kind) },
  ];
}

const validId = (id) => typeof id === 'string' && id !== '' && !/[\\/]/.test(id) && id !== '.' && id !== '..';

function readScope({ scope, dir, library, libraryName }, kind) {
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); }
  catch { return []; }
  const out = [];
  for (const id of names) {
    try {
      out.push({ id, scope, builtIn: scope === 'builtin', dir: path.join(dir, id), manifest: readManifestOf(kind, path.join(dir, id)),
                 ...(library ? { library, libraryName } : {}) });
    } catch { /* not a template */ }
  }
  return out;
}

/**
 * The templates an id can name, one per id (the first scope wins), ordered by scope and then by name.
 * Each: {id, scope, builtIn, dir, name, description, shadows} — shadows: the scopes it hides.
 */
export function listIn(dirs, kind = 'print', lang = 'en') {
  const byId = new Map();
  for (const d of dirs) {
    for (const tp of readScope(d, kind)) {
      const seen = byId.get(tp.id);
      if (seen) seen.shadows.push(tp.scope);
      else byId.set(tp.id, { ...tp, shadows: [] });
    }
  }
  const rank = (s) => SCOPES.indexOf(s);
  return [...byId.values()].map(({ manifest, ...tp }) => {
    if (kind === 'documents') {
      const m = localizeDoc(manifest, lang);
      return { ...tp, name: m.name, description: m.description, title: m.title, fileName: m.fileName, inputLabel: m.inputLabel,
               fields: m.fields, preview: docTemplateText(tp.dir, lang).slice(0, 600) };
    }
    const m = localize(manifest, lang);
    return { ...tp, name: m.name, description: m.description, ...printSummary(manifest) };
  }).sort((a, b) => rank(a.scope) - rank(b.scope) || (a.libraryName || '').localeCompare(b.libraryName || '', lang)
    || a.name.localeCompare(b.name, lang) || a.id.localeCompare(b.id));
}

/** What the picker draws on a print template's card. */
function printSummary(m) {
  const slot = (x) => !!x?.enabled && !!(x.left || x.center || x.right || x.html);
  return { landscape: m.page?.orientation === 'landscape', cover: !!m.cover?.enabled, header: slot(m.header), toc: !!m.toc?.enabled };
}

/** Whether the folder entry `d` is the place `scope` names: a scope, or "library:<id>" for one library. */
export const scopeMatches = (d, scope) => d.scope === scope || (d.scope === 'library' && scope === `library:${d.library}`);

/**
 * {id, scope, builtIn, dir, library?} of the template `id` names, or null. `scope` limits the
 * search to one place ("library:<id>" to one library).
 */
export function findIn(dirs, id, kind = 'print', scope = null) {
  if (!validId(id)) return null;
  for (const d of dirs) {
    if (scope && !scopeMatches(d, scope)) continue;
    const dir = path.join(d.dir, id);
    if (fs.existsSync(path.join(dir, MANIFEST[kind]))) {
      return { id, scope: d.scope, builtIn: d.scope === 'builtin', dir, ...(d.library ? { library: d.library, libraryName: d.libraryName } : {}) };
    }
  }
  return null;
}

/** A folder name from `base` that no scope uses yet. */
export function uniqueIdIn(dirs, base) {
  const slug = (String(base).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'template').slice(0, 40);
  const used = (id) => dirs.some((d) => fs.existsSync(path.join(d.dir, id)));
  let id = slug;
  for (let n = 2; used(id); n++) id = `${slug}-${n}`;
  return id;
}

/**
 * Up to 1.4 the user's print templates were straight in <userData>/templates/<id>: moves them
 * into <userData>/templates/print/<id>. A template that was itself called "print" or "documents"
 * moves too, under a free name. Returns the ids moved ({from, to}); safe to run every start.
 */
export function migrateUserTemplates(userRoot) {
  let entries = [];
  try { entries = fs.readdirSync(userRoot, { withFileTypes: true }).filter((d) => d.isDirectory()); }
  catch { return []; }
  const legacy = entries.map((d) => d.name).filter((id) => fs.existsSync(path.join(userRoot, id, 'template.json')));
  if (!legacy.length) return [];
  const printDir = path.join(userRoot, 'print');
  const moved = [];
  // a legacy template named like a kind folder goes out of the way first
  for (const id of legacy.filter((x) => KINDS.includes(x))) {
    const tmp = path.join(userRoot, `.${id}-${process.pid}-${Date.now()}`);
    fs.renameSync(path.join(userRoot, id), tmp);
    legacy[legacy.indexOf(id)] = path.basename(tmp);
  }
  fs.mkdirSync(printDir, { recursive: true });
  for (const name of legacy) {
    const from = name.startsWith('.') ? name.slice(1).replace(/-\d+-\d+$/, '') : name;
    let to = from;
    for (let n = 2; fs.existsSync(path.join(printDir, to)); n++) to = `${from}-${n}`;
    fs.renameSync(path.join(userRoot, name), path.join(printDir, to));
    moved.push({ from, to });
  }
  return moved;
}
