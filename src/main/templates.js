// Template store: built-in templates (read-only, shipped in templates/) and user templates
// (in <userData>/templates). A template is a folder with template.json, style.css and,
// optionally, cover.html, header.html, footer.html and image assets.
import { app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeManifest, defaultManifest, localize } from '../shared/template-model.js';

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
               '.svg': 'image/svg+xml', '.webp': 'image/webp' };

export const builtInDir = () => path.join(app.getAppPath(), 'templates');
export const userDir = () => path.join(app.getPath('userData'), 'templates');

function readDir(dir, builtIn) {
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); }
  catch { return []; }
  const out = [];
  for (const id of names) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, id, 'template.json'), 'utf8'));
      out.push({ id, builtIn, dir: path.join(dir, id), manifest: normalizeManifest(raw) });
    } catch { /* not a template */ }
  }
  return out;
}

export function listTemplates(lang) {
  const user = readDir(userDir(), false);
  const ids = new Set(user.map((t) => t.id));
  const all = [...readDir(builtInDir(), true).filter((t) => !ids.has(t.id)), ...user];
  return all.map(({ id, builtIn, dir, manifest }) => {
    const m = localize(manifest, lang);
    return { id, builtIn, dir, name: m.name, description: m.description };
  });
}

function find(id) {
  for (const [dir, builtIn] of [[userDir(), false], [builtInDir(), true]]) {
    const p = path.join(dir, id);
    if (id && !id.includes('/') && !id.includes('\\') && fs.existsSync(path.join(p, 'template.json'))) return { id, dir: p, builtIn };
  }
  return null;
}

const readOpt = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

function dataUri(p) {
  const mime = MIME[path.extname(p).toLowerCase()];
  if (!mime) return '';
  try { return `data:${mime};base64,${fs.readFileSync(p).toString('base64')}`; } catch { return ''; }
}

/** Everything a renderer needs to use the template; falls back to the first available one. */
export function loadTemplate(id) {
  const found = find(id) || find('modern') || find(listTemplates()[0]?.id);
  if (!found) throw new Error('No templates available');
  const manifest = normalizeManifest(JSON.parse(fs.readFileSync(path.join(found.dir, 'template.json'), 'utf8')));
  const assets = {};
  for (const [name, file] of Object.entries(manifest.assets || {})) {
    const uri = dataUri(path.join(found.dir, file));
    if (uri) assets[name] = uri;
  }
  for (const k of ['header', 'footer']) {
    if (manifest[k].html && /\.html?$/i.test(manifest[k].html.trim())) {
      manifest[k].html = readOpt(path.join(found.dir, manifest[k].html.trim()));
    }
  }
  return {
    id: found.id, builtIn: found.builtIn, dir: found.dir,
    cssUrl: pathToFileURL(path.join(found.dir, manifest.style || 'style.css')).href,
    css: readOpt(path.join(found.dir, manifest.style || 'style.css')),
    coverHtml: manifest.cover.enabled || manifest.cover.html ? readOpt(path.join(found.dir, manifest.cover.html || 'cover.html')) : '',
    manifest, assets,
  };
}

/** Raw files of a template, for the template editor. */
export function readTemplateFiles(id) {
  const f = find(id);
  if (!f) return null;
  const raw = JSON.parse(fs.readFileSync(path.join(f.dir, 'template.json'), 'utf8'));
  const manifest = normalizeManifest(raw);
  const files = { css: readOpt(path.join(f.dir, manifest.style || 'style.css')), cover: readOpt(path.join(f.dir, manifest.cover.html || 'cover.html')) };
  for (const k of ['header', 'footer']) {
    if (manifest[k].html && /\.html?$/i.test(manifest[k].html.trim())) {
      manifest[k].html = readOpt(path.join(f.dir, manifest[k].html.trim()));
    }
  }
  const assets = {};
  for (const [name, file] of Object.entries(manifest.assets || {})) assets[name] = dataUri(path.join(f.dir, file));
  return { id: f.id, builtIn: f.builtIn, dir: f.dir, manifest, files, assets };
}

function uniqueId(base) {
  const slug = (String(base).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'template').slice(0, 40);
  let id = slug;
  for (let n = 2; find(id); n++) id = `${slug}-${n}`;
  return id;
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
export function createTemplate(name) {
  const id = uniqueId(name);
  const dir = path.join(userDir(), id);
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

export function duplicateTemplate(id, name) {
  const src = find(id);
  if (!src) throw new Error(`Template not found: ${id}`);
  const newId = uniqueId(name);
  const dest = path.join(userDir(), newId);
  fs.mkdirSync(userDir(), { recursive: true });
  fs.cpSync(src.dir, dest, { recursive: true });
  const mf = path.join(dest, 'template.json');
  const raw = JSON.parse(fs.readFileSync(mf, 'utf8'));
  raw.name = name;
  fs.writeFileSync(mf, JSON.stringify(raw, null, 2));
  return newId;
}

export function saveTemplate(id, manifest, files) {
  const f = find(id);
  if (!f || f.builtIn) throw new Error('Built-in templates are read-only');
  const m = structuredClone(manifest);
  m.style ||= 'style.css';
  if (files.css !== undefined) fs.writeFileSync(path.join(f.dir, m.style), files.css);
  if (files.cover !== undefined) {
    m.cover.html ||= 'cover.html';
    fs.writeFileSync(path.join(f.dir, m.cover.html), files.cover);
  }
  // header/footer custom HTML is kept inline in the manifest
  fs.writeFileSync(path.join(f.dir, 'template.json'), JSON.stringify(m, null, 2));
}

export async function deleteTemplate(id) {
  const f = find(id);
  if (!f || f.builtIn) throw new Error('Built-in templates cannot be deleted');
  await shell.trashItem(f.dir);
}

export function importTemplate(folder) {
  const raw = JSON.parse(fs.readFileSync(path.join(folder, 'template.json'), 'utf8'));
  const id = uniqueId(raw.name || path.basename(folder));
  fs.mkdirSync(userDir(), { recursive: true });
  fs.cpSync(folder, path.join(userDir(), id), { recursive: true });
  return id;
}

export function setTemplateAsset(id, name, srcPath) {
  const f = find(id);
  if (!f || f.builtIn) throw new Error('Built-in templates are read-only');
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

export function templateDir(id) {
  return find(id)?.dir;
}
