// The user guide (help/<lang>.md, Help › User Guide): links to its own headings resolve, its pictures
// exist, and the languages have the same chapters and sections.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['en', 'it'];
// as in src/renderer/help.js
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const slugify = (s) => fold(s).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

function read(lang) {
  const text = fs.readFileSync(path.join(root, 'help', `${lang}.md`), 'utf8');
  const headings = [...text.matchAll(/^(#{1,2}) (.+)$/gm)].map((m) => ({ level: m[1].length, id: slugify(m[2].replace(/[*`]/g, '')) }));
  const links = [...text.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]);
  const images = [...text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]);
  return { headings, links, images };
}

for (const lang of LANGS) {
  test(`user guide ${lang}: links and pictures`, () => {
    const g = read(lang);
    const ids = new Set(g.headings.map((h) => h.id));
    for (const l of g.links) assert.ok(ids.has(l), `link to #${l}`);
    for (const src of g.images) assert.ok(fs.existsSync(path.join(root, 'help', src)), `picture ${src}`);
    assert.equal(ids.size, g.headings.length, 'headings are unique');
  });
}

test('user guide: the languages have the same chapters and sections', () => {
  const [a, b] = LANGS.map((l) => read(l));
  assert.deepEqual(a.headings.map((h) => h.level), b.headings.map((h) => h.level));
  assert.equal(a.images.length, b.images.length);
  assert.equal(a.links.length, b.links.length);
});
