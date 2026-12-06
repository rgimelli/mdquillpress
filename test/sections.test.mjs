// Section order of the PDF and the revision history page ("cartiglio").
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSections, normalizeManifest, SECTION_TYPES, applyOverrides } from '../src/shared/template-model.js';
import { composeDocument } from '../src/shared/layout.js';
import { revisionsData } from '../src/shared/render.js';
import { loadBuiltIn, freezeClock } from './helpers.mjs';

const BREAK = '<div class="qp-page-break"></div>';

/** The modern template with some manifest changes (and optionally its own revisions.html). */
function template(changes = {}, revisionsHtml = '') {
  const t = loadBuiltIn('modern');
  return { ...t, revisionsHtml, manifest: normalizeManifest({ ...structuredClone(t.manifest), ...changes }) };
}

const DOC = `---
title: Purchasing
code: PRC-004
status: Approved
owner: Head of Purchasing
approver: Board
cartiglio:
  version: "2.1"
  date: 2026-11-20
  history:
    - { version: "2.1", date: 2026-11-20, status: Approved, owner: Head of Purchasing, approver: Board, note: "Limits <script>alert(1)</script>" }
    - { version: "2.0", date: 2026-03-02, status: Approved, note: New procedure }
---

## First

Body text.
`;

const body = (markdown, tpl, lang = 'en') => composeDocument({ markdown, template: tpl, filePath: '/d/doc.md', lang, mode: 'body' }).html;
/** Positions of the markers in the html, in the order they appear. */
const order = (html, marks) => marks.map((m) => [m, html.indexOf(m)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]).map(([m]) => m);

test('normalizeSections: known types once, missing ones at the end, cover first', () => {
  assert.deepEqual(normalizeSections(undefined), SECTION_TYPES);
  assert.deepEqual(normalizeSections(['toc', 'document']), ['cover', 'toc', 'document', 'revisions']);
  assert.deepEqual(normalizeSections(['document', 'cover', 'toc', 'toc', 'bogus', 7]), ['cover', 'document', 'toc', 'revisions']);
  assert.deepEqual(normalizeSections('toc'), SECTION_TYPES);
});

test('a template without sections keeps today\'s order, revision page off', () => {
  const m = normalizeManifest({ name: 'Old', cover: true, toc: true });
  assert.deepEqual(m.sections, ['cover', 'revisions', 'toc', 'document']);
  assert.equal(m.revisions.enabled, false);
  assert.equal(normalizeManifest({ revisions: true }).revisions.enabled, true);
});

test('front matter revisions: true/false switches the page', () => {
  const m = normalizeManifest({});
  assert.equal(applyOverrides(m, { revisions: 'true' }).revisions.enabled, true);
  assert.equal(applyOverrides({ ...m, revisions: { ...m.revisions, enabled: true } }, { revisions: 'false' }).revisions.enabled, false);
});

test('revision page, contents and text follow the section order', (t) => {
  freezeClock(t);
  const tpl = template({ sections: ['cover', 'revisions', 'toc', 'document'],
                         revisions: { enabled: true, newPage: true }, toc: { enabled: true, newPage: true } });
  const html = body(DOC, tpl);
  assert.deepEqual(order(html, ['qp-revisions"', 'qp-toc"', 'Body text.']), ['qp-revisions"', 'qp-toc"', 'Body text.']);
  // a break between each of them, none at the end
  assert.equal(html.split(BREAK).length - 1, 2);
  assert.ok(!html.replace('</main>', '').trimEnd().endsWith(BREAK));
});

test('a section with newPage after the text starts on a new page', () => {
  const tpl = template({ sections: ['document', 'toc', 'revisions'],
                         revisions: { enabled: true, newPage: true }, toc: { enabled: true, newPage: true } });
  const html = body(DOC, tpl);
  assert.deepEqual(order(html, ['Body text.', 'qp-toc"', 'qp-revisions"']), ['Body text.', 'qp-toc"', 'qp-revisions"']);
  const afterText = html.slice(html.indexOf('Body text.'));
  assert.equal(afterText.split(BREAK).length - 1, 2);     // text | contents | revision page
  assert.ok(html.trimEnd().endsWith('</section>\n</main>'));
});

test('a working copy prints its last version as "working", in the page and as {{working}}', () => {
  const tpl = template({ revisions: { enabled: true, newPage: true }, watermark: '{{working ? "WORKING COPY"}}' });
  const doc = (working, lang = 'en') => composeDocument({ markdown: DOC, template: tpl, filePath: '/d/doc.md', lang, mode: 'body', working });
  const on = doc(true);
  assert.match(on.html, /<td class="qp-rev-version">2.1 · working<\/td>/);
  assert.match(on.html, /<td class="qp-rev-version">2.1<\/td>/);          // the history row keeps the number
  assert.equal(on.watermark, 'WORKING COPY');
  const off = doc(false);
  assert.ok(!off.html.includes('working'));
  assert.equal(off.watermark, '');
  assert.equal(composeDocument({ markdown: DOC, template: tpl, filePath: '/d/doc.md', lang: 'en', mode: 'body' }).html, off.html);
  // no version yet: the word alone
  const none = composeDocument({ markdown: '---\nstatus: Draft\n---\n\nText.\n', template: tpl, filePath: '/d/doc.md', lang: 'en', mode: 'body', working: true });
  assert.match(none.html, /<td class="qp-rev-version">working<\/td>/);
});

test('the revision page is left out without version or history', () => {
  const tpl = template({ revisions: { enabled: true, newPage: true } });
  const html = body('---\ntitle: No data\n---\n\nText.\n', tpl);
  assert.ok(!html.includes('qp-revisions'));
  assert.ok(!html.includes(BREAK));
});

test('default revision page: data, history newest first, values escaped, no heading element', () => {
  const tpl = template({ revisions: { enabled: true, newPage: true } });
  const html = body(DOC, tpl);
  const page = html.slice(html.indexOf('<section class="qp-revisions">'), html.indexOf('</section>') + 10);
  assert.match(page, /<div class="qp-revisions-title" role="heading" aria-level="1">Revision history<\/div>/);
  assert.ok(!/<h\d/.test(page));
  assert.match(page, /<td class="qp-rev-code">PRC-004<\/td>/);
  assert.match(page, /<td class="qp-rev-version">2.1<\/td>/);
  assert.match(page, /<td class="qp-rev-owner">Head of Purchasing<\/td>/);
  assert.ok(page.indexOf('>2.1<', page.indexOf('qp-revisions-history')) < page.indexOf('>2.0<'));
  assert.ok(!page.includes('<script>'));
  assert.match(page, /Limits &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('labels follow the document language', () => {
  const tpl = template({ revisions: { enabled: true, newPage: true } });
  const html = body(DOC.replace('title: Purchasing', 'title: Acquisti\nlang: it'), tpl, 'en');
  assert.match(html, />Cartiglio</);
  assert.match(html, /<th class="qp-rev-version">Versione<\/th>/);
});

test('the template title of the page wins over the default', () => {
  const tpl = template({ revisions: { enabled: true, title: 'Document control' } });
  assert.match(body(DOC, tpl), />Document control</);
});

test('custom revisions.html with placeholders and {{revisions.table}}', () => {
  const tpl = template({ revisions: { enabled: true } },
    '<p class="box">{{code}} v{{cartiglio.version}} {{title}}</p>{{revisions.table}}');
  const html = body(DOC, tpl);
  assert.match(html, /<section class="qp-revisions"><p class="box">PRC-004 v2.1 Purchasing<\/p><table class="qp-revisions-history">/);
  assert.ok(!html.includes('<script>'));
});

test('revisionsData: doc mapping (project) or plain keys (lone document)', () => {
  const fromDoc = revisionsData({ doc: { code: 'A-1', status: 'Draft' }, code: 'ignored', cartiglio: { version: '1.0' } }, 'T');
  assert.equal(fromDoc.info.code, 'A-1');
  assert.equal(fromDoc.info.status, 'Draft');
  const plain = revisionsData({ code: 'B-2', cartiglio: { history: [{ version: '3.0', date: '2026-01-01' }] } }, 'T');
  assert.equal(plain.info.code, 'B-2');
  assert.equal(plain.info.version, '3.0');
  assert.equal(plain.info.date, '2026-01-01');
  assert.equal(revisionsData({ cartiglio: { history: 'x' } }, 'T'), null);
  assert.equal(revisionsData({}, 'T'), null);
  const plainVersion = revisionsData({ version: '1.3', doc: { code: 'WI-001' } }, 'T');
  assert.equal(plainVersion.info.version, '1.3');
  assert.equal(plainVersion.info.code, 'WI-001');
  assert.equal(revisionsData({ doc: { status: 'Approved' } }, 'T').info.status, 'Approved');
});

test('a status stored as a state key prints in the document language; other values as written', () => {
  const tpl = template({ revisions: { enabled: true, newPage: true }, watermark: '{{status}}' });
  const doc = (status, lang) => composeDocument({ markdown: DOC.replace('status: Approved', `status: ${status}`).replace('status: Approved, owner', `status: ${status}, owner`),
                                                  template: tpl, filePath: '/d/doc.md', lang, mode: 'body' });
  const it = doc('approved', 'it');
  assert.match(it.html, /<td class="qp-rev-status">Approvato<\/td>/);
  assert.equal(it.watermark, 'Approvato');
  assert.match(doc('review', 'en').html, /<td class="qp-rev-status">In review<\/td>/);
  assert.match(doc('Bozza', 'en').html, /<td class="qp-rev-status">Draft<\/td>/);       // a label of older files too
  assert.equal(doc('Sospeso', 'it').watermark, 'Sospeso');
});
