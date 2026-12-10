// Document projects: a folder with `.mdquill/project.yml`. No Electron here, so the tests can use it.
//
//   .mdquill/project.yml                     name, description, defaults, fields, code pattern
//   .mdquill/folders/<folder>/folder.yml     defaults of one folder (mirrors its path)
//   .mdquill/meta/<id>.yml                   one file per document: id, path, hash, doc, meta
//   .mdquill/cache/                          local only (excluded from git by .mdquill/.gitignore)
//
// Every YAML file is read with the failsafe schema (strings, lists and mappings only), like the
// front matter. Paths written in the files are relative to the project root with "/" separators;
// one that is absolute or leaves the root is ignored.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { load, dump, FAILSAFE_SCHEMA } from 'js-yaml';
import { blobHash } from './git.js';
import { resolveMeta } from '../shared/metadata.js';
import { metaText, splitFrontMatter } from '../shared/frontmatter.js';
import { statusDisplay } from '../shared/versions.js';

export const PROJECT_DIR = '.mdquill';
export const DEFAULT_CODE_PATTERN = '^[^ _]+';
const MD = /\.(md|markdown)$/i;
/** Images the folder view shows (with a thumbnail). */
export const IMAGE = /\.(png|jpe?g|gif|svg|webp)$/i;
const ID = /^[a-z0-9]{12}$/;
const DOC_FIELDS = ['code', 'owner', 'approver', 'status'];

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const posix = (rel) => rel.split(path.sep).join('/');
const ci = (s) => String(s).toLocaleLowerCase('en');

// ---------------------------------------------------------------------------------------------
// files

function readYaml(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return { value: null, error: null, missing: true }; }
  try {
    const value = load(text, { schema: FAILSAFE_SCHEMA });
    return { value: isMap(value) ? value : {}, error: null };
  } catch (e) {
    return { value: null, error: e.message.split('\n')[0] };
  }
}

/** Writes through a temporary file and a rename, so a reader never sees half a file. */
function writeYaml(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, dump(value, { schema: FAILSAFE_SCHEMA, lineWidth: -1, noRefs: true }));
  fs.renameSync(tmp, file);
}

/** Drops empty strings, empty maps and undefined values (a cleared field in a form). */
function compact(v) {
  if (Array.isArray(v)) return v;
  if (!isMap(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    const c = compact(x);
    if (c === undefined || c === null || c === '' || (isMap(c) && !Object.keys(c).length)) continue;
    out[k] = c;
  }
  return out;
}

/** Keys of a level's metadata where "" is a value: none (`watermark: ""` switches the template's off). */
const NONE_KEYS = new Set(['watermark']);

/** compact() for the metadata of a level: keeps "" of NONE_KEYS at the top. */
function compactMeta(v) {
  const out = compact(v);
  if (isMap(v)) for (const k of NONE_KEYS) if (v[k] === '') out[k] = '';
  return out;
}

/** A relative path from a project file, or null when it is absolute or leaves the root. */
export function safeRel(rel) {
  if (typeof rel !== 'string' || !rel.trim()) return null;
  const s = rel.replace(/\\/g, '/');
  if (s.startsWith('/') || /^[a-zA-Z]:/.test(s)) return null;
  const parts = s.split('/').filter((p) => p && p !== '.');
  if (!parts.length || parts.includes('..')) return null;
  return parts.join('/');
}

const dirOf = (root) => path.join(root, PROJECT_DIR);
const projectFile = (root) => path.join(dirOf(root), 'project.yml');
const metaFile = (root, id) => path.join(dirOf(root), 'meta', `${id}.yml`);
const folderFile = (root, rel) => path.join(dirOf(root), 'folders', ...rel.split('/'), 'folder.yml');
const abs = (root, rel) => path.join(root, ...rel.split('/'));

export const newId = () => {
  const bytes = crypto.randomBytes(12);
  return [...bytes].map((b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
};

// ---------------------------------------------------------------------------------------------
// project

/** The project root that holds `file` (a file or a folder), or null. */
export function findProjectRoot(file) {
  let dir = path.resolve(file);
  try { if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir); } catch { dir = path.dirname(dir); }
  for (;;) {
    if (fs.existsSync(projectFile(dir))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/** Makes `dir` a project. An existing project is left as it is. */
export function createProject(dir, { name, description } = {}) {
  if (fs.existsSync(projectFile(dir))) return dir;
  writeYaml(projectFile(dir), compact({ name: name || path.basename(dir), description, 'version-scheme': 'major.minor', defaults: {} }));
  fs.mkdirSync(path.join(dirOf(dir), 'meta'), { recursive: true });
  fs.writeFileSync(path.join(dirOf(dir), '.gitignore'), 'cache/\n');
  return dir;
}

function normalizeFields(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.filter(isMap).map((f) => ({
    key: String(f.key || '').trim(),
    label: String(f.label || f.key || '').trim(),
    type: ['text', 'select', 'date'].includes(f.type) ? f.type : 'text',
    options: Array.isArray(f.options) ? f.options.map(String) : [],
    inherit: f.inherit === undefined ? true : !['false', 'no', 'off', '0'].includes(String(f.inherit).toLowerCase()),
    required: ['true', 'yes', 'on', '1'].includes(String(f.required ?? '').toLowerCase()),
  })).filter((f) => /^[A-Za-z][\w-]*$/.test(f.key) && !seen.has(f.key) && seen.add(f.key));
}

/** project.yml, completed with defaults. `error` is set when the file is not valid YAML. */
export function readProject(root) {
  const { value, error } = readYaml(projectFile(root));
  const v = value || {};
  let codePattern = typeof v['code-pattern'] === 'string' && v['code-pattern'] ? v['code-pattern'] : DEFAULT_CODE_PATTERN;
  try { new RegExp(codePattern); } catch { codePattern = DEFAULT_CODE_PATTERN; }
  return {
    root,
    name: typeof v.name === 'string' && v.name.trim() ? v.name.trim() : path.basename(root),
    description: typeof v.description === 'string' ? v.description : '',
    versionScheme: typeof v['version-scheme'] === 'string' ? v['version-scheme'] : 'major.minor',
    codePattern,
    defaults: isMap(v.defaults) ? v.defaults : {},
    fields: normalizeFields(v.fields),
    // on approval a PDF of the version is kept in .mdquill/archive/<id>/<version>.pdf
    archivePdf: v['archive-pdf'] === true || ['true', 'yes', 'on', '1'].includes(String(v['archive-pdf'] ?? '').toLowerCase()),
    // the shared repository the project was first linked to (a reference: git's own remote is what syncs)
    syncRemote: isMap(v.sync) && typeof v.sync.remote === 'string' ? v.sync.remote : '',
    error,
  };
}

/** Changes name, description, defaults, fields, code pattern or PDF archive; other keys of the file stay. */
export function saveProject(root, { name, description, defaults, fields, codePattern, archivePdf, syncRemote } = {}) {
  const current = readYaml(projectFile(root));
  if (current.error) throw new Error(`project.yml: ${current.error}`);
  const v = { ...(current.value || {}) };
  if (name !== undefined) v.name = name;
  if (description !== undefined) v.description = description;
  if (defaults !== undefined) v.defaults = compactMeta(defaults);
  if (fields !== undefined) v.fields = normalizeFields(fields).map((f) => compact({ ...f, options: f.options.length ? f.options : undefined, inherit: f.inherit ? undefined : 'false', required: f.required ? 'true' : undefined }));
  if (codePattern !== undefined) v['code-pattern'] = codePattern === DEFAULT_CODE_PATTERN ? undefined : codePattern;
  if (archivePdf !== undefined) v['archive-pdf'] = archivePdf ? 'true' : undefined;
  if (syncRemote !== undefined) v.sync = { ...(isMap(v.sync) ? v.sync : {}), remote: syncRemote || undefined };
  writeYaml(projectFile(root), { ...compact(v), ...(v.defaults && Object.keys(v.defaults).length ? { defaults: v.defaults } : {}) });
}

// ---------------------------------------------------------------------------------------------
// folders

/** Defaults of the folder `rel` ("" is the root: the project defaults). */
export function readFolder(root, rel) {
  const r = rel === '' ? '' : safeRel(rel);
  if (r === null) return { defaults: {}, error: null };
  if (r === '') return { defaults: readProject(root).defaults, error: null };
  const { value, error } = readYaml(folderFile(root, r));
  return { defaults: isMap(value?.defaults) ? value.defaults : {}, error };
}

export function saveFolder(root, rel, defaults) {
  const r = safeRel(rel);
  if (r === null) throw new Error(`Not a folder of the project: ${rel}`);
  const file = folderFile(root, r);
  const clean = compactMeta(defaults || {});
  if (!Object.keys(clean).length) { fs.rmSync(file, { force: true }); return; }
  writeYaml(file, { defaults: clean });
}

// ---------------------------------------------------------------------------------------------
// documents

/** Every meta/<id>.yml: {records: Map id → record, errors: [{file, error}]} */
export function readMetaRecords(root) {
  const dir = path.join(dirOf(root), 'meta');
  const records = new Map();
  const errors = [];
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* no meta yet */ }
  for (const name of names.sort()) {
    const m = /^([a-z0-9]{12})\.yml$/.exec(name);
    if (!m) continue;
    const { value, error } = readYaml(path.join(dir, name));
    if (error) { errors.push({ file: `meta/${name}`, error }); continue; }
    const rel = safeRel(value.path);
    if (!rel) { errors.push({ file: `meta/${name}`, error: 'path missing or outside the project' }); continue; }
    records.set(m[1], {
      id: m[1], path: rel, hash: typeof value.hash === 'string' ? value.hash : '',
      doc: isMap(value.doc) ? value.doc : {}, meta: isMap(value.meta) ? value.meta : {},
      extra: value,
    });
  }
  return { records, errors };
}

function writeRecord(root, rec) {
  const { extra = {}, id, path: rel, hash, doc, meta } = rec;
  const out = compact({ ...extra, id, path: rel, hash, doc, meta });
  const m = compactMeta(meta || {});   // keeps watermark: "" (none)
  if (Object.keys(m).length) out.meta = m;
  writeYaml(metaFile(root, id), out);
}

const skipName = (name) => name.startsWith('.') || name.startsWith('_') || name === 'node_modules';

/** The Markdown files, images and folders of the project (relative paths), following decision P7. */
export function listFiles(root) {
  const docs = [];
  const folders = [];
  const images = [];
  const walk = (dir, rel) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (skipName(e.name)) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { folders.push(r); walk(path.join(dir, e.name), r); }
      else if (e.isFile() && MD.test(e.name)) docs.push(r);
      else if (e.isFile() && IMAGE.test(e.name)) images.push(r);
    }
  };
  walk(root, '');
  return { docs, folders, images };
}

const stemOf = (rel) => path.posix.basename(rel).replace(MD, '');

/** The code proposed from a file name with the project's pattern, or "" (a proposal needs a digit). */
export function proposeCode(fileName, pattern = DEFAULT_CODE_PATTERN) {
  let m;
  try { m = new RegExp(pattern).exec(stemOf(fileName)); } catch { return ''; }
  const code = (m?.[1] ?? m?.[0] ?? '').trim();
  return /\d/.test(code) ? code : '';
}

/** Whether the file name no longer starts with the code (followed by the end, a space, "_" or "-"). */
export function codeMismatch(rel, code) {
  if (!code) return false;
  const stem = ci(stemOf(rel));
  const c = ci(code);
  return !(stem === c || (stem.startsWith(c) && /[ _-]/.test(stem[c.length])));
}

/**
 * Everything the project window shows: documents with their records, folders, warnings.
 * Moved documents are linked back to their records here (decision: same content hash, one
 * candidate only); that is the only write a scan makes.
 */
export function scanProject(root) {
  const project = readProject(root);
  const { docs, folders, images } = listFiles(root);
  const { records, errors } = readMetaRecords(root);
  const warnings = [];
  if (project.error) warnings.push({ kind: 'yaml', file: 'project.yml', message: project.error });
  for (const e of errors) warnings.push({ kind: 'yaml', file: e.file, message: e.error });

  const byPath = new Map();
  for (const rec of records.values()) {
    const key = ci(rec.path);
    if (byPath.has(key)) warnings.push({ kind: 'duplicate-record', path: rec.path, ids: [byPath.get(key).id, rec.id] });
    else byPath.set(key, rec);
  }
  const present = new Set(docs.map(ci));
  const orphans = [...records.values()].filter((r) => !present.has(ci(r.path)));

  const items = docs.map((rel) => {
    const file = abs(root, rel);
    let stat = null;
    try { stat = fs.statSync(file); } catch { /* removed meanwhile */ }
    return { path: rel, record: byPath.get(ci(rel)) || null, mtime: stat?.mtimeMs || 0, size: stat?.size || 0 };
  });

  if (orphans.length) {
    const hashes = new Map();
    for (const it of items.filter((i) => !i.record)) {
      let h;
      try { h = blobHash(fs.readFileSync(abs(root, it.path))); } catch { continue; }
      hashes.set(h, [...(hashes.get(h) || []), it]);
    }
    for (const rec of orphans) {
      const cands = rec.hash ? hashes.get(rec.hash) || [] : [];
      const twin = orphans.filter((o) => o.hash && o.hash === rec.hash).length > 1;
      if (cands.length === 1 && !twin) {
        const it = cands[0];
        rec.path = it.path;
        writeRecord(root, rec);
        it.record = rec;
        hashes.delete(rec.hash);
        warnings.push({ kind: 'relinked', path: it.path, id: rec.id });
      } else {
        warnings.push({ kind: cands.length > 1 || twin ? 'ambiguous' : 'orphan', id: rec.id, path: rec.path });
      }
    }
  }

  const codes = new Map();
  for (const it of items) {
    const code = it.record?.doc?.code;
    if (!code) continue;
    const key = ci(code);
    codes.set(key, [...(codes.get(key) || []), it.path]);
    if (codeMismatch(it.path, code)) warnings.push({ kind: 'code-mismatch', path: it.path, code });
  }
  for (const [, paths] of codes) if (paths.length > 1) warnings.push({ kind: 'duplicate-code', code: items.find((i) => i.path === paths[0]).record.doc.code, paths });

  const pictures = images.map((rel) => {
    let stat = null;
    try { stat = fs.statSync(abs(root, rel)); } catch { /* removed meanwhile */ }
    return { path: rel, mtime: stat?.mtimeMs || 0, size: stat?.size || 0 };
  });
  return { project, docs: items, folders, images: pictures, warnings };
}

/** The record of the document at `rel`, or null. */
export function recordFor(root, rel) {
  const r = safeRel(rel);
  if (!r) return null;
  for (const rec of readMetaRecords(root).records.values()) if (ci(rec.path) === ci(r)) return rec;
  return null;
}

/** The document that already uses `code` (case ignored), other than `exceptRel`; or null. */
export function codeOwner(root, code, exceptRel = null) {
  if (!code) return null;
  const except = exceptRel ? ci(safeRel(exceptRel) || '') : null;
  for (const rec of readMetaRecords(root).records.values()) {
    if (rec.doc?.code && ci(rec.doc.code) === ci(code) && ci(rec.path) !== except && fs.existsSync(abs(root, rec.path))) return rec.path;
  }
  return null;
}

export class ProjectError extends Error {
  constructor(message, code, data = {}) { super(message); this.code = code; Object.assign(this, data); }
}

/**
 * Saves the metadata of the document at `rel` (its record is created on the first save,
 * decision P3). `doc` and `meta` replace the stored ones; empty values are dropped.
 * Throws ProjectError DUPLICATE_CODE when another document has the code.
 */
export function saveDocMeta(root, rel, { doc = {}, meta = {} } = {}) {
  const r = safeRel(rel);
  if (!r || !MD.test(r)) throw new ProjectError(`Not a document of the project: ${rel}`, 'BAD_PATH');
  const cleanDoc = compact(doc);
  if (cleanDoc.code) {
    const other = codeOwner(root, cleanDoc.code, r);
    if (other) throw new ProjectError(`Code ${cleanDoc.code} is already used by ${other}`, 'DUPLICATE_CODE', { other });
  }
  const rec = recordFor(root, r) || { id: newId(), path: r, extra: {} };
  let hash = rec.hash || '';
  try { hash = blobHash(fs.readFileSync(abs(root, r))); } catch { /* not written yet */ }
  writeRecord(root, { ...rec, path: r, hash, doc: cleanDoc, meta: compactMeta(meta) });
  return recordFor(root, r);
}

/**
 * Changes the record of the document at `rel` with `mutate(rec)`, creating the record if needed;
 * rec has {id, path, hash, doc, meta, extra} and may be changed in place (extra keeps the other
 * keys of the file, such as `versions`). The content hash is refreshed. Returns the new record.
 */
export function updateRecord(root, rel, mutate) {
  const r = safeRel(rel);
  if (!r || !MD.test(r)) throw new ProjectError(`Not a document of the project: ${rel}`, 'BAD_PATH');
  const old = recordFor(root, r);
  const rec = old ? { ...old, doc: { ...old.doc }, meta: { ...old.meta }, extra: { ...old.extra } }
    : { id: newId(), path: r, hash: '', doc: {}, meta: {}, extra: {} };
  try { rec.hash = blobHash(fs.readFileSync(abs(root, r))); } catch { /* not written yet */ }
  mutate(rec);
  writeRecord(root, { ...rec, path: r, doc: compact(rec.doc), meta: compactMeta(rec.meta) });
  return recordFor(root, r);
}

/** The record file of a document, relative to the project root (for git). */
export const recordRel = (id) => `${PROJECT_DIR}/meta/${id}.yml`;
/** Where the PDF of an approved version is archived (relative to the project root). */
export const archiveRel = (id, version) => `${PROJECT_DIR}/archive/${id}/${String(version).replace(/[\\/:*?"<>|\s]+/g, '-')}.pdf`;

/** Whether the PDF of an approved version is in the archive. */
export const archiveExists = (root, id, version) => fs.existsSync(path.join(root, archiveRel(id, version)));

/** Refreshes the content hash after the app saved the document (used to find it after a move). */
export function touchDoc(root, rel, bytes) {
  const rec = recordFor(root, rel);
  if (!rec) return;
  const hash = blobHash(bytes);
  if (hash !== rec.hash) writeRecord(root, { ...rec, hash });
}

/** After the app moved or renamed a document or a folder: records and folder files follow. */
export function movedInProject(root, fromRel, toRel) {
  const from = safeRel(fromRel);
  const to = safeRel(toRel);
  if (!from || !to) return;
  const f = ci(from);
  for (const rec of readMetaRecords(root).records.values()) {
    const p = ci(rec.path);
    if (p === f) writeRecord(root, { ...rec, path: to });
    else if (p.startsWith(`${f}/`)) writeRecord(root, { ...rec, path: to + rec.path.slice(from.length) });
  }
  const src = path.join(dirOf(root), 'folders', ...from.split('/'));
  if (fs.existsSync(src) && fs.statSync(src).isDirectory()) {
    const dst = path.join(dirOf(root), 'folders', ...to.split('/'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.renameSync(src, dst);
  }
}

// ---------------------------------------------------------------------------------------------
// metadata layers

const docLayerValues = (rec) => {
  const values = { ...rec.meta };
  if (Object.keys(rec.doc).length) values.doc = { ...rec.doc };
  return values;
};

/** Fields that are not inherited (P5) are taken only from the document's own record. */
function dropNotInherited(values, fields) {
  const keep = { ...values };
  for (const f of fields) if (!f.inherit) delete keep[f.key];
  return keep;
}

/**
 * Layers for shared/metadata.js, lowest priority first: project defaults, each folder from the
 * root down, the document's record. The front matter is added by the resolver and wins.
 * Each layer: {source, label, values}; source is "project", "folder:<rel>" or "document".
 */
export function layersFor(root, file) {
  const rel = posix(path.relative(root, path.resolve(file)));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return [];
  return relLayers(root, rel, { project: readProject(root), record: recordFor(root, rel) });
}

function relLayers(root, rel, { project, record, folderCache = new Map() }) {
  const layers = [{ source: 'project', label: project.name, values: dropNotInherited(project.defaults, project.fields) }];
  const parts = rel.split('/').slice(0, -1);
  for (let i = 1; i <= parts.length; i++) {
    const folder = parts.slice(0, i).join('/');
    if (!folderCache.has(folder)) folderCache.set(folder, readFolder(root, folder).defaults);
    const defaults = folderCache.get(folder);
    if (Object.keys(defaults).length) layers.push({ source: `folder:${folder}`, label: parts[i - 1], values: dropNotInherited(defaults, project.fields) });
  }
  if (record) layers.push({ source: 'document', label: '', values: docLayerValues(record) });
  return layers;
}

/**
 * What a metadata form needs for one level: its own values, what it inherits from the levels
 * above (with the source of each value), the labels of those sources and the project's settings.
 * target: {kind: 'project'} | {kind: 'folder', rel} | {kind: 'doc', rel}
 */
export function editContext(root, { kind, rel = '' }) {
  const project = readProject(root);
  let layers = [];
  let own = {};
  let r = '';
  if (kind === 'folder' || kind === 'doc') {
    r = safeRel(rel);
    if (!r) throw new ProjectError(`Not in the project: ${rel}`, 'BAD_PATH');
  }
  if (kind === 'project') own = project.defaults;
  else if (kind === 'folder') {
    layers = relLayers(root, `${r}/_.md`, { project, record: null }).filter((l) => l.source !== `folder:${r}`);
    own = readFolder(root, r).defaults;
  } else {
    const rec = recordFor(root, r);
    layers = relLayers(root, r, { project, record: null });
    own = rec ? docLayerValues(rec) : {};
  }
  const { meta: inherited, origins } = resolveMeta('', layers);
  return {
    kind, rel: r, own, inherited, origins,
    labels: Object.fromEntries(layers.map((l) => [l.source, l.label])),
    project: { name: project.name, description: project.description, fields: project.fields, codePattern: project.codePattern,
               archivePdf: project.archivePdf },
    proposal: kind === 'doc' ? proposeCode(r, project.codePattern) : '',
  };
}

/** The file name for `rel` that starts with `code`: the old code (or proposal) is replaced. */
export function nameWithCode(rel, code, pattern = DEFAULT_CODE_PATTERN) {
  const base = path.posix.basename(rel);
  const ext = (base.match(MD) || ['.md'])[0];
  const stem = base.slice(0, base.length - ext.length);
  let rest = stem;
  try {
    const m = new RegExp(pattern).exec(stem);
    if (m && m.index === 0 && /\d/.test(m[0])) rest = stem.slice(m[0].length);
  } catch { /* keep the whole stem */ }
  rest = rest.replace(/^[ _-]+/, '');
  return `${code}${rest ? ` ${rest}` : ''}${ext}`;
}

/** The title shown for a document: metadata `title`, else its only "#" heading, else the file name. */
function titleOf(meta, body, rel) {
  const t = metaText(meta.title).trim();
  if (t) return t;
  const h1 = [...body.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').matchAll(/^# +(.+?)\s*#*\s*$/gm)];
  return h1.length === 1 ? h1[0][1] : stemOf(rel);
}

/**
 * The project as the project window shows it: every document with the values it resolves to
 * (project, folders, record and front matter), the folders with their document counts, warnings.
 */
export function projectListing(root) {
  const scan = scanProject(root);
  const folderCache = new Map();
  const mismatched = new Set(scan.warnings.filter((w) => w.kind === 'code-mismatch').map((w) => w.path));
  const dupCodes = new Set(scan.warnings.filter((w) => w.kind === 'duplicate-code').flatMap((w) => w.paths));
  const docs = scan.docs.map((d) => {
    let text = '';
    try { text = fs.readFileSync(abs(root, d.path), 'utf8'); } catch { /* removed meanwhile */ }
    const { meta, body, error } = resolveMeta(text, relLayers(root, d.path, { project: scan.project, record: d.record, folderCache }));
    const doc = isMap(meta.doc) ? meta.doc : {};
    const folder = d.path.includes('/') ? d.path.slice(0, d.path.lastIndexOf('/')) : '';
    return {
      path: d.path, folder, name: path.posix.basename(d.path), title: titleOf(meta, body, d.path),
      code: metaText(doc.code), status: metaText(doc.status), owner: metaText(doc.owner), approver: metaText(doc.approver),
      version: metaText(meta.cartiglio?.version ?? meta.version), mtime: d.mtime, size: d.size,
      id: d.record?.id || null, isNew: !d.record, hasFrontMatter: /^\uFEFF?---[ \t]*\r?\n/.test(text),
      codeMismatch: mismatched.has(d.path), duplicateCode: dupCodes.has(d.path), yamlError: error || null,
      fields: Object.fromEntries(scan.project.fields.map((f) => [f.key, metaText(meta[f.key])])),
    };
  });
  const images = scan.images.map((im) => ({
    ...im, name: path.posix.basename(im.path), folder: im.path.includes('/') ? im.path.slice(0, im.path.lastIndexOf('/')) : '',
  }));
  const inside = (rel) => (x) => x.folder === rel || x.folder.startsWith(`${rel}/`);
  const folders = scan.folders.map((rel) => ({
    path: rel, name: path.posix.basename(rel), parent: rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '',
    docs: docs.filter(inside(rel)).length, images: images.filter(inside(rel)).length,
  }));
  return { project: scan.project, docs, folders, images, warnings: scan.warnings };
}

export { DOC_FIELDS, ID };

// ---------------------------------------------------------------------------------------------
// files and folders created, renamed or moved from the project window

/** A file or folder name typed by the user; ProjectError BAD_NAME when it cannot be one. */
export function cleanName(name) {
  const n = String(name ?? '').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-');
  if (!n || n === '.' || n === '..' || skipName(n)) throw new ProjectError(`Not a valid name: ${name}`, 'BAD_NAME');
  return n;
}

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const join = (dir, name) => (dir ? `${dir}/${name}` : name);

function folderRel(rel) {
  const r = rel === '' ? '' : safeRel(rel);
  if (r === null) throw new ProjectError(`Not a folder of the project: ${rel}`, 'BAD_PATH');
  return r;
}

/** The next free code like the ones of the folder (PRC-004, PRC-012 → PRC-013); '' when none fits. */
export function nextCode(root, folder = '') {
  const f = folderRel(folder);
  const { docs, project } = scanProject(root);
  const codeOf = (d) => d.record?.doc?.code || proposeCode(path.posix.basename(d.path), project.codePattern);
  const all = docs.map((d) => ({ code: codeOf(d), folder: path.posix.dirname(d.path) === '.' ? '' : path.posix.dirname(d.path) })).filter((d) => d.code);
  const used = new Set(all.map((d) => ci(d.code)));
  const pick = (list) => {
    const groups = new Map();
    for (const { code } of list) {
      const m = /^(.*?)(\d+)$/.exec(code);
      if (!m) continue;
      const g = groups.get(m[1]) || { n: 0, max: -1, width: 0 };
      groups.set(m[1], { n: g.n + 1, max: Math.max(g.max, Number(m[2])), width: Math.max(g.width, m[2].length) });
    }
    const best = [...groups].sort((a, b) => b[1].n - a[1].n)[0];
    if (!best) return '';
    const [prefix, g] = best;
    for (let i = g.max + 1; ; i++) {
      const code = `${prefix}${String(i).padStart(g.width, '0')}`;
      if (!used.has(ci(code))) return code;
    }
  };
  return pick(all.filter((d) => d.folder === f)) || pick(all);
}

/**
 * Creates "<code> <title>.md" in `folder`, with its record (code and title); returns its path.
 * From a document template: `name` is the file name (without .md), `content` the text, `meta` more
 * metadata for the record, and `metaTitle: false` keeps the title out of it.
 * ProjectError: BAD_NAME, EXISTS, DUPLICATE_CODE (with `other`).
 */
export function createDocument(root, folder, { code = '', title = '', name = null, content = '', meta = {}, metaTitle = true } = {}) {
  const f = folderRel(folder);
  code = String(code).trim();
  title = String(title).trim();
  if (!isDir(abs(root, f || '.'))) throw new ProjectError(`Not a folder of the project: ${folder}`, 'BAD_PATH');
  const file = `${cleanName(name ?? [code, title].filter(Boolean).join(' '))}.md`;
  const rel = join(f, file);
  if (fs.existsSync(abs(root, rel))) throw new ProjectError(`${rel} already exists`, 'EXISTS', { other: rel });
  const other = codeOwner(root, code);
  if (other) throw new ProjectError(`Code ${code} is already used by ${other}`, 'DUPLICATE_CODE', { other });
  fs.writeFileSync(abs(root, rel), content, { flag: 'wx' });
  saveDocMeta(root, rel, { doc: { code }, meta: { ...meta, ...(metaTitle && title ? { title } : {}) } });
  return rel;
}

/** Removes the record of the document at `rel` (its file is gone, or is going); true if there was one. */
export function forgetDocument(root, rel) {
  const rec = recordFor(root, rel);
  if (!rec) return false;
  fs.rmSync(metaFile(root, rec.id), { force: true });
  return true;
}

/** The versions saved for the document at `rel` (its record's `versions`), [] when none. */
export function savedVersions(root, rel) {
  const v = recordFor(root, rel)?.extra?.versions;
  return Array.isArray(v) ? v : [];
}

/** Creates the folder `name` inside `parent`; returns its path. ProjectError BAD_NAME, EXISTS. */
export function createFolder(root, parent, name) {
  const rel = join(folderRel(parent), cleanName(name));
  if (fs.existsSync(abs(root, rel))) throw new ProjectError(`${rel} already exists`, 'EXISTS', { other: rel });
  fs.mkdirSync(abs(root, rel));
  return rel;
}

/**
 * Where `rel` goes when renamed to `name` (a document keeps its extension when none is typed)
 * or moved into `folder`. Checks only; ProjectError BAD_NAME, BAD_PATH, EXISTS, INTO_ITSELF.
 */
export function targetOf(root, rel, { name, folder } = {}) {
  const from = safeRel(rel);
  if (!from || !fs.existsSync(abs(root, from))) throw new ProjectError(`Not in the project: ${rel}`, 'BAD_PATH');
  const dir = path.posix.dirname(from) === '.' ? '' : path.posix.dirname(from);
  let base = path.posix.basename(from);
  if (name !== undefined) {
    base = cleanName(name);
    if (!isDir(abs(root, from)) && !MD.test(base)) base += (from.match(MD) || ['.md'])[0];
  }
  const toDir = folder === undefined ? dir : folderRel(folder);
  if (toDir !== '' && !isDir(abs(root, toDir))) throw new ProjectError(`Not a folder of the project: ${folder}`, 'BAD_PATH');
  if (isDir(abs(root, from)) && (ci(toDir) === ci(from) || ci(toDir).startsWith(`${ci(from)}/`))) {
    throw new ProjectError(`${from} cannot go inside itself`, 'INTO_ITSELF');
  }
  const to = join(toDir, base);
  // a change of case only is the same file on macOS and Windows, but still a rename
  if (to !== from && ci(to) !== ci(from) && fs.existsSync(abs(root, to))) throw new ProjectError(`${to} already exists`, 'EXISTS', { other: to });
  return to;
}

/** Renames or moves a file or folder of the project; records and folder files follow. Returns the new path. */
export function moveEntry(root, rel, to) {
  const from = safeRel(rel);
  if (to === from) return to;
  fs.renameSync(abs(root, from), abs(root, to));
  movedInProject(root, from, to);
  return to;
}

// ---------------------------------------------------------------------------------------------
// search

/** Lower case without accents, with the index in `s` of each character of the result. */
function folded(s) {
  let out = '';
  const map = [];
  for (let i = 0; i < s.length;) {
    const ch = String.fromCodePoint(s.codePointAt(i));
    for (const c of ch.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('en')) { out += c; map.push(i); }
    i += ch.length;
  }
  map.push(s.length);
  return { out, map };
}
const fold = (s) => folded(String(s)).out;

/** Ranges [start, end) of `terms` in `text`, merged and sorted. */
function rangesOf(text, terms) {
  const { out, map } = folded(text);
  const ranges = [];
  for (const term of terms) {
    for (let i = out.indexOf(term); i !== -1; i = out.indexOf(term, i + term.length)) ranges.push([map[i], map[i + term.length]]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else merged.push([...r]);
  }
  return merged;
}

/** A line cut to about `width` characters around its first match; ranges moved to match. */
function snippet(line, ranges, width = 160) {
  let start = 0;
  if (line.length > width) start = Math.max(0, Math.min(ranges[0][0] - 40, line.length - width));
  const end = Math.min(line.length, start + width);
  let text = line.slice(start, end);
  let shift = start;
  const lead = text.length - text.trimStart().length;
  text = text.trim();
  shift += lead;
  const pre = start > 0 ? '…' : '';
  const post = end < line.length ? '…' : '';
  return {
    text: pre + text + post,
    ranges: ranges.map(([a, b]) => [a - shift + pre.length, b - shift + pre.length]).filter(([a, b]) => a >= pre.length && b <= pre.length + text.length),
  };
}

/**
 * Documents with every word of `query` (case and accents ignored) in their text, code, title,
 * status, owner, project fields or path. Each result: the listing entry plus `score` and
 * `hits` [{line (1-based, in the file), text, ranges}] from the text, at most `perDoc`.
 */
export function searchProject(root, query, { limit = 200, perDoc = 5 } = {}) {
  const terms = [...new Set(fold(query).split(/\s+/).filter(Boolean))];
  if (!terms.length) return { results: [], total: 0 };
  const results = [];
  for (const d of projectListing(root).docs) {
    let text = '';
    try { text = fs.readFileSync(abs(root, d.path), 'utf8'); } catch { continue; }
    const fm = splitFrontMatter(text);
    const body = fold(fm.body);
    const fields = { code: d.code, title: d.title, path: d.path, other: [d.status, statusDisplay(d.status, 'it'), statusDisplay(d.status, 'en'), d.owner, d.approver, d.version, ...Object.values(d.fields)].join(' ') };
    const f = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fold(v || '')]));
    if (!terms.every((term) => body.includes(term) || Object.values(f).some((v) => v.includes(term)))) continue;
    let score = 0;
    const hits = [];
    let count = 0;
    for (const term of terms) {
      if (f.code.includes(term)) score += f.code === term ? 40 : 20;
      if (f.title.includes(term)) score += 10;
      if (f.path.includes(term)) score += 4;
      if (f.other.includes(term)) score += 3;
    }
    const lines = fm.body.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const ranges = rangesOf(lines[i], terms);
      if (!ranges.length) continue;
      count += ranges.length;
      if (hits.length < perDoc) hits.push({ line: fm.lineOffset + i + 1, ...snippet(lines[i], ranges) });
    }
    score += Math.min(count, 20);
    results.push({ ...d, score, hits, more: Math.max(0, count - hits.reduce((n, h) => n + h.ranges.length, 0)),
                   titleRanges: rangesOf(d.title, terms), codeRanges: rangesOf(d.code, terms) });
  }
  results.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  return { results: results.slice(0, limit), total: results.length };
}
