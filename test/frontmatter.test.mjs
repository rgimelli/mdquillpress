// setFrontMatterKey: the key's line is replaced, added, or a front matter block is added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setFrontMatterKey as set } from '../src/shared/frontmatter.js';

test('adds a front matter block when there is none', () => {
  assert.equal(set('# A\n', 'template', 'modern'), '---\ntemplate: modern\n---\n# A\n');
});

test('replaces the line of the key and keeps the others', () => {
  assert.equal(set('---\ntitle: X\ntemplate: old\nauthor: Y\n---\n# A\n', 'template', 'qa'),
    '---\ntitle: X\ntemplate: qa\nauthor: Y\n---\n# A\n');
});

test('adds the key at the end of the block', () => {
  assert.equal(set('---\ntitle: X\n---\nbody', 'template', 'qa'), '---\ntitle: X\ntemplate: qa\n---\nbody');
});

test('a multi-line value goes with its key; CRLF kept', () => {
  assert.equal(set('---\r\ntemplate:\r\n  x\r\ntags: [a]\r\n---\r\nb', 'template', 'm'), '---\r\ntemplate: m\r\ntags: [a]\r\n---\r\nb');
});

test('values YAML would misread are quoted', () => {
  assert.equal(set('x', 'template', 'a: b'), '---\ntemplate: "a: b"\n---\nx');
});

test('front matter dialog: a "None" change writes key: "", an empty value removes the key', async () => {
  const { applyChanges } = await import('../src/renderer/frontmatter-dialog.js');
  const doc = '---\ntitle: T\nwatermark: Draft\n---\n\nBody\n';
  assert.equal(applyChanges(doc, [{ key: 'watermark', value: '', kind: 'text', none: true }]), '---\ntitle: T\nwatermark: ""\n---\n\nBody\n');
  assert.equal(applyChanges(doc, [{ key: 'watermark', value: '', kind: 'text' }]), '---\ntitle: T\n---\n\nBody\n');
});
