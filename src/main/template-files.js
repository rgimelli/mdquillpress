// Reading a template folder (template.json, style sheet, cover and header/footer HTML, image
// assets). No Electron here, so the tests can load the built-in templates directly.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeManifest } from '../shared/template-model.js';

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
               '.svg': 'image/svg+xml', '.webp': 'image/webp' };

export const readOpt = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

export function dataUri(p) {
  const mime = MIME[path.extname(p).toLowerCase()];
  if (!mime) return '';
  try { return `data:${mime};base64,${fs.readFileSync(p).toString('base64')}`; } catch { return ''; }
}

export const readManifest = (dir) => normalizeManifest(JSON.parse(fs.readFileSync(path.join(dir, 'template.json'), 'utf8')));

/** Header/footer `html` that names a file (e.g. "header.html") is replaced by the file's content. */
function inlineSlotHtml(manifest, dir) {
  for (const k of ['header', 'footer']) {
    if (manifest[k].html && /\.html?$/i.test(manifest[k].html.trim())) {
      manifest[k].html = readOpt(path.join(dir, manifest[k].html.trim()));
    }
  }
}

/** Everything a renderer needs to use the template in folder `dir`. */
export function loadTemplateFrom({ id, dir, builtIn }) {
  const manifest = readManifest(dir);
  const assets = {};
  for (const [name, file] of Object.entries(manifest.assets || {})) {
    const uri = dataUri(path.join(dir, file));
    if (uri) assets[name] = uri;
  }
  inlineSlotHtml(manifest, dir);
  return {
    id, builtIn, dir,
    cssUrl: pathToFileURL(path.join(dir, manifest.style || 'style.css')).href,
    css: readOpt(path.join(dir, manifest.style || 'style.css')),
    coverHtml: manifest.cover.enabled || manifest.cover.html ? readOpt(path.join(dir, manifest.cover.html || 'cover.html')) : '',
    revisionsHtml: readOpt(path.join(dir, manifest.revisions.html || 'revisions.html')),
    manifest, assets,
  };
}

/** Raw files of the template in folder `dir`, for the template editor. */
export function readTemplateFilesFrom({ id, dir, builtIn }) {
  const manifest = readManifest(dir);
  const files = { css: readOpt(path.join(dir, manifest.style || 'style.css')), cover: readOpt(path.join(dir, manifest.cover.html || 'cover.html')),
                  revisions: readOpt(path.join(dir, manifest.revisions.html || 'revisions.html')) };
  inlineSlotHtml(manifest, dir);
  const assets = {};
  for (const [name, file] of Object.entries(manifest.assets || {})) assets[name] = dataUri(path.join(dir, file));
  return { id, builtIn, dir, manifest, files, assets };
}
