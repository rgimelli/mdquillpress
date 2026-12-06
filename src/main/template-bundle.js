// .mdqtemplate: one template (print or document) in one file, to send it to someone.
// JSON: {format: "mdqtemplate", version: 1, kind, id, files: {"<relative path>": "<base64>"}}.
// No Electron here, so the tests can use it.
import fs from 'node:fs';
import path from 'node:path';
import { MANIFEST, KINDS, uniqueIdIn } from './template-store.js';

export const BUNDLE_EXT = 'mdqtemplate';
const MAX_FILES = 200;
const MAX_BYTES = 20 * 1024 * 1024;

function filesOf(dir, base = dir, out = []) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) filesOf(p, base, out);
    else if (d.isFile()) out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

/** The bundle of the template in `dir`. */
export function packTemplate(dir, kind, id) {
  if (!KINDS.includes(kind)) throw new Error(`Unknown kind: ${kind}`);
  const files = {};
  for (const rel of filesOf(dir)) files[rel] = fs.readFileSync(path.join(dir, ...rel.split('/'))).toString('base64');
  return JSON.stringify({ format: 'mdqtemplate', version: 1, kind, id, files });
}

const safeRel = (rel) => typeof rel === 'string' && rel !== '' && !rel.startsWith('/') && !/^[a-z]:/i.test(rel)
  && !rel.split(/[\\/]/).some((p) => p === '' || p === '.' || p === '..' || p.startsWith('.'));

/**
 * Checks a bundle and writes it as a new template in `scopeDir` (an id free in `dirs`).
 * Returns {kind, id}. Throws on a file that is not a template bundle.
 */
export function unpackTemplate(text, { dirsFor, scopeDirFor }) {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error('Not a template file'); }
  if (!b || b.format !== 'mdqtemplate' || !KINDS.includes(b.kind) || !b.files || typeof b.files !== 'object') throw new Error('Not a template file');
  const entries = Object.entries(b.files);
  if (entries.length > MAX_FILES) throw new Error('Too many files in the template');
  let total = 0;
  const data = entries.map(([rel, b64]) => {
    if (!safeRel(rel) || typeof b64 !== 'string') throw new Error(`Bad file name in the template: ${rel}`);
    const buf = Buffer.from(b64, 'base64');
    total += buf.length;
    if (total > MAX_BYTES) throw new Error('The template is too large');
    return [rel, buf];
  });
  if (!data.some(([rel]) => rel === MANIFEST[b.kind])) throw new Error(`The template has no ${MANIFEST[b.kind]}`);
  const dirs = dirsFor(b.kind);
  const id = uniqueIdIn(dirs, String(b.id || 'template'));
  const dest = path.join(scopeDirFor(b.kind), id);
  for (const [rel, buf] of data) {
    const p = path.join(dest, ...rel.split(/[\\/]/));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, buf);
  }
  return { kind: b.kind, id };
}
