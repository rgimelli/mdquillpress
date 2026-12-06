// .mdqtemplate: pack a template folder, unpack it as a new template, refuse what is not safe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { root } from './helpers.mjs';
import { scopeDirs, findIn } from '../src/main/template-store.js';
import { packTemplate, unpackTemplate } from '../src/main/template-bundle.js';

const builtInRoot = path.join(root, 'templates');
function target() {
  const userRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'qp-bundle-'));
  const dirsFor = (kind) => scopeDirs({ builtInRoot, userRoot }, kind);
  return { userRoot, dirsFor, scopeDirFor: (kind) => path.join(userRoot, kind) };
}

test('a print template goes round: same files, a free id', () => {
  const t = target();
  const bundle = packTemplate(path.join(builtInRoot, 'print', 'corporate'), 'print', 'corporate');
  const r = unpackTemplate(bundle, t);
  assert.deepEqual(r, { kind: 'print', id: 'corporate-2' });   // "corporate" is taken by the built-in one
  const dir = path.join(t.userRoot, 'print', 'corporate-2');
  for (const f of fs.readdirSync(path.join(builtInRoot, 'print', 'corporate'))) {
    assert.deepEqual(fs.readFileSync(path.join(dir, f)), fs.readFileSync(path.join(builtInRoot, 'print', 'corporate', f)));
  }
  assert.equal(findIn(t.dirsFor('print'), 'corporate-2').scope, 'user');
});

test('a document template with assets in a subfolder', () => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'qp-bundle-src-'));
  fs.mkdirSync(path.join(src, 'assets'));
  fs.writeFileSync(path.join(src, 'template.yml'), 'name: Offer\n');
  fs.writeFileSync(path.join(src, 'template.md'), '![](assets/a.png)');
  fs.writeFileSync(path.join(src, 'assets', 'a.png'), Buffer.from([0, 1, 2, 255]));
  fs.writeFileSync(path.join(src, '.DS_Store'), 'x');
  const t = target();
  const r = unpackTemplate(packTemplate(src, 'documents', 'offer'), t);
  assert.deepEqual(r, { kind: 'documents', id: 'offer' });
  const dir = path.join(t.userRoot, 'documents', 'offer');
  assert.deepEqual(fs.readFileSync(path.join(dir, 'assets', 'a.png')), Buffer.from([0, 1, 2, 255]));
  assert.ok(!fs.existsSync(path.join(dir, '.DS_Store')));
});

test('refused: not a bundle, no manifest, paths that climb out', () => {
  const t = target();
  const b = (files, kind = 'documents') => JSON.stringify({ format: 'mdqtemplate', version: 1, kind, id: 'x', files });
  const yml = Buffer.from('name: X').toString('base64');
  assert.throws(() => unpackTemplate('{"a":1}', t), /Not a template/);
  assert.throws(() => unpackTemplate('nope', t), /Not a template/);
  assert.throws(() => unpackTemplate(b({ 'template.md': yml }), t), /no template.yml/);
  for (const bad of ['../evil.md', '/etc/x', 'a/../../x', 'C:/x', '.hidden', 'a//b']) {
    assert.throws(() => unpackTemplate(b({ 'template.yml': yml, [bad]: yml }), t), /Bad file name/, bad);
  }
  assert.throws(() => unpackTemplate(b({ 'template.yml': yml }, 'other'), t), /Not a template/);
  assert.deepEqual(fs.readdirSync(t.userRoot), []);
});
