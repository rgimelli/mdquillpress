import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMeta, templateIdOf, FRONT_MATTER } from '../src/shared/metadata.js';
import { parseFrontMatter } from '../src/shared/frontmatter.js';
import { expand } from '../src/shared/placeholders.js';

const doc = (yaml, body = '# Title\n\nText.\n') => `---\n${yaml}\n---\n${body}`;

test('without layers the metadata is the front matter', () => {
  const md = doc('title: A\nversion: "1.0"\ntoc: false\nkeywords: [x, y]\nempty:');
  const r = resolveMeta(md);
  const fm = parseFrontMatter(md);
  assert.deepEqual(r.meta, fm.meta);
  assert.deepEqual(Object.keys(r.meta), Object.keys(fm.meta));
  assert.equal(r.body, fm.body);
  assert.equal(r.lineOffset, fm.lineOffset);
  assert.equal(r.error, null);
  assert.equal(r.origins.title, FRONT_MATTER);
});

test('no front matter, no layers: empty metadata', () => {
  const r = resolveMeta('# Only text\n');
  assert.deepEqual(r.meta, {});
  assert.deepEqual(r.origins, {});
  assert.equal(r.lineOffset, 0);
});

test('a broken front matter gives its error and the layers still apply', () => {
  const r = resolveMeta(doc('title: [unclosed'), [{ source: 'project', values: { author: 'P' } }]);
  assert.match(r.error, /./);
  assert.deepEqual(r.meta, { author: 'P' });
});

test('later layers win, the front matter wins over all', () => {
  const layers = [
    { source: 'project', values: { author: 'Project', lang: 'it', template: 'corporate' } },
    { source: 'folder:proc', values: { author: 'Folder', toc: 'true' } },
  ];
  const r = resolveMeta(doc('author: Document'), layers);
  assert.deepEqual(r.meta, { author: 'Document', lang: 'it', template: 'corporate', toc: 'true' });
  assert.deepEqual(r.origins, { author: FRONT_MATTER, lang: 'project', template: 'project', toc: 'folder:proc' });
});

test('an explicit empty string overrides a default', () => {
  const r = resolveMeta(doc('watermark: ""'), [{ source: 'project', values: { watermark: 'DRAFT' } }]);
  assert.equal(r.meta.watermark, '');
  assert.equal(r.origins.watermark, FRONT_MATTER);
});

test('header, footer, margin and doc mappings combine field by field', () => {
  const layers = [{ source: 'project', values: {
    header: { left: '{{title}}', right: '{{version}}' },
    margin: { top: '30mm', bottom: '20mm' },
    doc: { owner: 'Quality', approver: 'Board' },
  } }];
  const r = resolveMeta(doc('header:\n  right: "{{author}}"\nmargin:\n  top: 10mm\ndoc:\n  code: PRC-1'), layers);
  assert.deepEqual(r.meta.header, { left: '{{title}}', right: '{{author}}' });
  assert.deepEqual(r.meta.margin, { top: '10mm', bottom: '20mm' });
  assert.deepEqual(r.meta.doc, { owner: 'Quality', approver: 'Board', code: 'PRC-1' });
  assert.equal(r.origins['header.left'], 'project');
  assert.equal(r.origins['header.right'], FRONT_MATTER);
  assert.equal(r.origins['doc.code'], FRONT_MATTER);
});

test('a scalar replaces a mapping and drops the mapping fields from origins', () => {
  const r = resolveMeta(doc('footer: false'), [{ source: 'project', values: { footer: { center: 'x' } } }]);
  assert.equal(r.meta.footer, 'false');
  assert.equal(r.origins.footer, FRONT_MATTER);
  assert.equal(r.origins['footer.center'], undefined);
});

test('other mappings, cartiglio included, are replaced whole', () => {
  const layers = [{ source: 'project', values: { cartiglio: { version: '1.0', history: [{ version: '1.0' }] } } }];
  const r = resolveMeta(doc('cartiglio:\n  version: "2.0"'), layers);
  assert.deepEqual(r.meta.cartiglio, { version: '2.0' });
});

test('layers that are not mappings are ignored', () => {
  const r = resolveMeta('text', [{ source: 'x', values: null }, { source: 'y', values: ['a'] }, { source: 'z', values: 'a' }]);
  assert.deepEqual(r.meta, {});
});

test('templateIdOf', () => {
  assert.equal(templateIdOf({ template: 'corporate' }, 'modern'), 'corporate');
  assert.equal(templateIdOf({ template: '' }, 'modern'), 'modern');
  assert.equal(templateIdOf({}, 'modern'), 'modern');
  assert.equal(templateIdOf(undefined, 'modern'), 'modern');
});

test('nested values reach the placeholders', () => {
  const { meta } = resolveMeta(doc('doc:\n  code: PRC-004\ncartiglio:\n  version: "2.1"'));
  const ctx = { meta, vars: {}, builtins: {} };
  assert.equal(expand('{{doc.code}} · v{{cartiglio.version}}', ctx), 'PRC-004 · v2.1');
  assert.equal(expand('{{doc.missing | "none"}}', ctx), 'none');
});

test('in a project, plain code/owner/approver/status of the front matter are doc fields too', () => {
  const md = '---\ncode: PRC-1\nowner: Head\ndoc: { status: Draft }\nstatus: ignored\n---\nText\n';
  const { meta, origins } = resolveMeta(md, [{ source: 'project', values: { doc: { owner: 'Quality', approver: 'Board' } } }]);
  assert.deepEqual(meta.doc, { owner: 'Head', approver: 'Board', status: 'Draft', code: 'PRC-1' });
  assert.equal(origins['doc.owner'], 'frontmatter');
  assert.equal(origins['doc.approver'], 'project');
  assert.equal(meta.code, 'PRC-1');
  // a lone file is left as it is
  assert.equal(resolveMeta(md).meta.doc.owner, undefined);
});
