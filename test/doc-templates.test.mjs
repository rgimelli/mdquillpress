// Document templates: built-in ones, placeholders, creation in a project and outside, assets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { root as repo } from './helpers.mjs';
import { scopeDirs, projectTemplatesDir } from '../src/main/template-store.js';
import { listDocTemplates, createFromTemplate, readDocTemplate } from '../src/main/doc-templates.js';
import { createProject, recordFor, saveDocMeta } from '../src/main/project.js';
import { normalizeDocManifest, creationContext, composeNames, composeContent, missingField } from '../src/shared/doc-template.js';
import { expandRaw } from '../src/shared/placeholders.js';

const NOW = new Date(2026, 11, 6, 9, 5);
const builtInRoot = path.join(repo, 'templates');
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qp-dtpl-')));

function setup() {
  const base = tmp();
  const userRoot = path.join(base, 'user');
  const projectRoot = path.join(base, 'prj');
  fs.mkdirSync(projectRoot);
  createProject(projectRoot, { name: 'Qualità' });
  return { base, userRoot, projectRoot, dirs: scopeDirs({ builtInRoot, userRoot, projectRoot }, 'documents') };
}

function writeTemplate(dir, id, yml, md, assets = {}) {
  fs.mkdirSync(path.join(dir, id, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, id, 'template.yml'), yml);
  fs.writeFileSync(path.join(dir, id, 'template.md'), md);
  for (const [n, data] of Object.entries(assets)) fs.writeFileSync(path.join(dir, id, 'assets', n), data);
}

test('built-in document templates, localized', () => {
  const list = listDocTemplates(scopeDirs({ builtInRoot, userRoot: tmp() }, 'documents'), 'it');
  assert.deepEqual(list.map((x) => x.id).sort(), ['nota-datata', 'procedura', 'relazione', 'verbale']);
  const nota = list.find((x) => x.id === 'nota-datata');
  assert.equal(nota.name, 'Nota datata');
  assert.equal(nota.title, '{{isodate}} {{input}}');
  assert.equal(list.find((x) => x.id === 'verbale').fields[0].label, 'Partecipanti');
  assert.match(list.find((x) => x.id === 'procedura').preview, /## Scopo/);
});

test('raw expansion: values as they are, \\{{ stays literal', () => {
  const ctx = { meta: {}, vars: {}, builtins: { title: 'R&D <draft>' } };
  assert.equal(expandRaw('# {{title}} \\{{page}}', ctx), '# R&D <draft> {{page}}');
});

test('title and file name: the dated note, in a project and outside', () => {
  const m = normalizeDocManifest({ title: '{{isodate}} {{input}}' });
  const ctx = creationContext({ input: ' Prova ', now: NOW, code: 'MQ-015' });
  assert.deepEqual((({ title, fileName }) => ({ title, fileName }))(composeNames(m, ctx, { inProject: false })),
    { title: '2026-12-06 Prova', fileName: '2026-12-06 Prova' });
  assert.equal(composeNames(m, ctx, { inProject: true }).fileName, 'MQ-015 2026-12-06 Prova');
  const noCode = creationContext({ input: 'Prova', now: NOW });
  assert.equal(composeNames(m, noCode, { inProject: true }).fileName, '2026-12-06 Prova');
  assert.equal(composeNames(normalizeDocManifest({ title: '{{input}}: a/b' }), noCode).fileName, 'Prova- a-b');
});

test('fields, dates and the final title in the content', () => {
  const m = normalizeDocManifest({ title: '{{input}} – {{input.client}}', fields: [{ key: 'client', label: 'Client', required: 'true' }] });
  assert.equal(missingField(m, { input: 'Offer', fields: {} }), 'client');
  assert.equal(missingField(m, { input: '', fields: { client: 'X' } }), 'input');
  assert.equal(missingField(m, { input: 'Offer', fields: { client: 'ACME' } }), null);
  const { ctx } = composeNames(m, creationContext({ input: 'Offer', fields: { client: 'ACME' }, now: NOW, author: 'Ada' }));
  assert.equal(composeContent('# {{title}}\n{{isodate}} {{time}} {{year}}-{{month}}-{{day}} {{author}} {{input.client}}', ctx),
    '# Offer – ACME\n2026-12-06 09:05 2026-12-06 Ada ACME');
});

test('create in a project: next code, file, record with title and template metadata', () => {
  const { projectRoot, dirs } = setup();
  fs.mkdirSync(path.join(projectRoot, 'Note'));
  fs.writeFileSync(path.join(projectRoot, 'Note', 'NT-001 Old.md'), 'x');
  saveDocMeta(projectRoot, 'Note/NT-001 Old.md', { doc: { code: 'NT-001' } });
  writeTemplate(projectTemplatesDir(projectRoot, 'documents'), 'minutes',
    'name: Minutes\ntitle: "{{isodate}} {{input}}"\nmeta:\n  author: "{{author}}"\n  kind: minutes\n', '# Minutes of {{project}}\n\nBy {{author}}, folder {{folder}}.\n');
  const r = createFromTemplate({ dirs, id: 'minutes', now: NOW, values: { input: 'Riesame' }, author: 'Ada', projectRoot, folder: 'Note' });
  assert.equal(r.rel, 'Note/NT-002 2026-12-06 Riesame.md');
  assert.equal(fs.readFileSync(path.join(projectRoot, r.rel), 'utf8'), '# Minutes of Qualità\n\nBy Ada, folder Note.\n');
  const rec = recordFor(projectRoot, r.rel);
  assert.equal(rec.doc.code, 'NT-002');
  assert.deepEqual(rec.meta, { author: 'Ada', kind: 'minutes', title: '2026-12-06 Riesame' });
  // the same title again: the next code makes another name
  const r2 = createFromTemplate({ dirs, id: 'minutes', now: NOW, values: { input: 'Riesame' }, author: 'Ada', projectRoot, folder: 'Note' });
  assert.equal(r2.rel, 'Note/NT-003 2026-12-06 Riesame.md');
});

test('a file name that exists is refused', () => {
  const { projectRoot, dirs } = setup();
  writeTemplate(projectTemplatesDir(projectRoot, 'documents'), 'fixed', 'name: Fixed\nfileName: Same\n', 'x');
  createFromTemplate({ dirs, id: 'fixed', now: NOW, values: { input: 'A' }, projectRoot });
  assert.throws(() => createFromTemplate({ dirs, id: 'fixed', now: NOW, values: { input: 'B' }, projectRoot }), { code: 'EXISTS' });
  assert.throws(() => createFromTemplate({ dirs, id: 'fixed', now: NOW, values: { input: '' }, projectRoot }), { code: 'MISSING', key: 'input' });
  assert.throws(() => createFromTemplate({ dirs, id: 'nope', values: { input: 'A' }, projectRoot }), { code: 'NOT_FOUND' });
});

test('outside a project: text with front matter and a suggested name', () => {
  const { userRoot } = setup();
  const dirs = scopeDirs({ builtInRoot, userRoot }, 'documents');
  const r = createFromTemplate({ dirs, id: 'relazione', lang: 'it', now: NOW, values: { input: 'Collaudo', fields: { subtitle: 'Linea 2' } }, author: 'Ada' });
  assert.equal(r.fileName, 'Collaudo');
  assert.match(r.content, /^---\ntitle: Collaudo\nsubtitle: Linea 2\nauthor: Ada\ndate: '?2026-12-06'?\n---\n## Premessa/);
  const nota = createFromTemplate({ dirs, id: 'nota-datata', lang: 'it', now: NOW, values: { input: 'Prova' } });
  assert.equal(nota.fileName, '2026-12-06 Prova');
  assert.match(nota.content, /^---\ntitle: 2026-12-06 Prova\n---\n/);
});

test('assets go next to the new document; a different file of the same name is renamed', () => {
  const { projectRoot, dirs } = setup();
  writeTemplate(projectTemplatesDir(projectRoot, 'documents'), 'pic', 'name: Pic\n', '![logo](assets/logo.png)\n', { 'logo.png': 'NEW' });
  fs.mkdirSync(path.join(projectRoot, 'assets'));
  fs.writeFileSync(path.join(projectRoot, 'assets', 'logo.png'), 'OLD');
  const r = createFromTemplate({ dirs, id: 'pic', now: NOW, values: { input: 'With picture' }, projectRoot });
  assert.equal(fs.readFileSync(path.join(projectRoot, r.rel), 'utf8'), '![logo](assets/logo-2.png)\n');
  assert.equal(fs.readFileSync(path.join(projectRoot, 'assets', 'logo-2.png'), 'utf8'), 'NEW');
  assert.equal(fs.readFileSync(path.join(projectRoot, 'assets', 'logo.png'), 'utf8'), 'OLD');
  // the same file again is reused, not copied a third time
  createFromTemplate({ dirs, id: 'pic', now: NOW, values: { input: 'Again' }, projectRoot });
  assert.deepEqual(fs.readdirSync(path.join(projectRoot, 'assets')).sort(), ['logo-2.png', 'logo.png']);
});

test('a project template replaces a built-in one with the same id', () => {
  const { projectRoot, dirs } = setup();
  writeTemplate(projectTemplatesDir(projectRoot, 'documents'), 'verbale', 'name: Verbale QA\n', 'QA');
  assert.equal(readDocTemplate(dirs, 'verbale', 'it').manifest.name, 'Verbale QA');
  assert.equal(listDocTemplates(dirs, 'it').find((x) => x.id === 'verbale').scope, 'project');
});

test('save as template: manifest, text, images; a document made from it', async () => {
  const { projectRoot, dirs } = setup();
  const { saveDocTemplate } = await import('../src/main/doc-templates.js');
  fs.mkdirSync(path.join(projectRoot, 'img'));
  fs.writeFileSync(path.join(projectRoot, 'img', 'logo.png'), 'PNG');
  const text = '# {{title}}\n\n![a](img/logo.png) ![b](<img/logo.png> "t") ![c](https://x/y.png) <img src="img/logo.png">\n\\{{kept}}\n';
  const scopeDir = dirs.find((d) => d.scope === 'project').dir;
  const id = saveDocTemplate({ dirs, scopeDir, docDir: projectRoot,
    t: { name: 'Verbale QA', description: 'Mensile', title: '{{isodate}} {{input}}', fileName: '', meta: { reparto: 'Qualità' }, metaTitle: false }, text });
  assert.equal(id, 'verbale-qa');
  const md = fs.readFileSync(path.join(scopeDir, id, 'template.md'), 'utf8');
  assert.equal(md, '# {{title}}\n\n![a](assets/logo.png) ![b](assets/logo.png "t") ![c](https://x/y.png) <img src="assets/logo.png">\n\\{{kept}}\n');
  assert.deepEqual(fs.readdirSync(path.join(scopeDir, id, 'assets')), ['logo.png']);
  const tpl = readDocTemplate(dirs, id, 'it');
  assert.equal(tpl.manifest.metaTitle, false);
  // a second template with the same name gets another id
  assert.equal(saveDocTemplate({ dirs, scopeDir, t: { name: 'Verbale QA' }, text: '' }), 'verbale-qa-2');

  const r = createFromTemplate({ dirs, id, now: NOW, values: { input: 'Riesame' }, projectRoot, folder: '' });
  assert.equal(r.rel, '2026-12-06 Riesame.md');
  assert.equal(fs.readFileSync(path.join(projectRoot, r.rel), 'utf8'),
    '# 2026-12-06 Riesame\n\n![a](assets/logo.png) ![b](assets/logo.png "t") ![c](https://x/y.png) <img src="assets/logo.png">\n{{kept}}\n');
  assert.deepEqual(recordFor(projectRoot, r.rel).meta, { reparto: 'Qualità' });
  assert.equal(fs.readFileSync(path.join(projectRoot, 'assets', 'logo.png'), 'utf8'), 'PNG');
});

test('forgetDocument and savedVersions', async () => {
  const { projectRoot } = setup();
  const { forgetDocument, savedVersions, updateRecord } = await import('../src/main/project.js');
  fs.writeFileSync(path.join(projectRoot, 'a.md'), 'x');
  saveDocMeta(projectRoot, 'a.md', { meta: { title: 'A' } });
  assert.deepEqual(savedVersions(projectRoot, 'a.md'), []);
  updateRecord(projectRoot, 'a.md', (rec) => { rec.extra.versions = [{ version: '1.0' }]; });
  assert.equal(savedVersions(projectRoot, 'a.md').length, 1);
  assert.equal(forgetDocument(projectRoot, 'a.md'), true);
  assert.equal(recordFor(projectRoot, 'a.md'), null);
  assert.equal(forgetDocument(projectRoot, 'a.md'), false);
});
