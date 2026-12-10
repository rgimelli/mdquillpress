// Projects: .mdquill files, scan, linking moved documents back, codes, metadata layers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createProject, findProjectRoot, readProject, saveProject, saveFolder, readFolder, saveDocMeta,
  scanProject, layersFor, proposeCode, codeMismatch, safeRel, movedInProject, recordFor, touchDoc,
  PROJECT_DIR, projectListing, editContext, nameWithCode,
} from '../src/main/project.js';
import * as project from '../src/main/project.js';
import { resolveMeta } from '../src/shared/metadata.js';

function tmpProject() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qp-project-')));
  createProject(root, { name: 'Quality' });
  const write = (rel, text) => {
    const p = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
    return p;
  };
  return { root, write };
}

test('createProject writes project.yml, meta/ and a .gitignore for the cache', () => {
  const { root } = tmpProject();
  assert.ok(fs.existsSync(path.join(root, PROJECT_DIR, 'project.yml')));
  assert.ok(fs.statSync(path.join(root, PROJECT_DIR, 'meta')).isDirectory());
  assert.equal(fs.readFileSync(path.join(root, PROJECT_DIR, '.gitignore'), 'utf8'), 'cache/\n');
  const p = readProject(root);
  assert.equal(p.name, 'Quality');
  assert.equal(p.versionScheme, 'major.minor');
  assert.deepEqual(p.defaults, {});
});

test('findProjectRoot walks up from a file or a folder', () => {
  const { root, write } = tmpProject();
  const f = write('Procedures/Purchasing/PRC-004 Purchasing.md', '# P\n');
  assert.equal(findProjectRoot(f), root);
  assert.equal(findProjectRoot(path.dirname(f)), root);
  assert.equal(findProjectRoot(path.join(path.dirname(f), 'not-yet.md')), root);
  assert.equal(findProjectRoot(os.tmpdir()), null);
});

test('scan lists Markdown files and folders, skipping dot, underscore and node_modules', () => {
  const { root, write } = tmpProject();
  write('a.md', 'A');
  write('Sub/b.markdown', 'B');
  write('Sub/image.png', 'x');
  write('_drafts/c.md', 'C');
  write('.hidden/d.md', 'D');
  write('node_modules/e.md', 'E');
  const s = scanProject(root);
  assert.deepEqual(s.docs.map((d) => d.path), ['a.md', 'Sub/b.markdown']);
  assert.deepEqual(s.folders, ['Sub']);
  assert.deepEqual(s.warnings, []);
});

test('a record is created on the first save and keeps its id', () => {
  const { root, write } = tmpProject();
  write('PRC-004 Purchasing.md', '# Purchasing\n');
  assert.equal(recordFor(root, 'PRC-004 Purchasing.md'), null);
  const rec = saveDocMeta(root, 'PRC-004 Purchasing.md', { doc: { code: 'PRC-004', owner: 'Head of Purchasing', approver: '' }, meta: { title: 'Purchasing' } });
  assert.match(rec.id, /^[a-z0-9]{12}$/);
  assert.deepEqual(rec.doc, { code: 'PRC-004', owner: 'Head of Purchasing' });
  const again = saveDocMeta(root, 'PRC-004 Purchasing.md', { doc: { code: 'PRC-004' } });
  assert.equal(again.id, rec.id);
  assert.deepEqual(again.meta, {});
});

test('codes are unique in the project, case ignored', () => {
  const { root, write } = tmpProject();
  write('PRC-004 A.md', 'A');
  write('PRC-005 B.md', 'B');
  saveDocMeta(root, 'PRC-004 A.md', { doc: { code: 'PRC-004' } });
  assert.throws(() => saveDocMeta(root, 'PRC-005 B.md', { doc: { code: 'prc-004' } }), { code: 'DUPLICATE_CODE', other: 'PRC-004 A.md' });
  saveDocMeta(root, 'PRC-004 A.md', { doc: { code: 'PRC-004', owner: 'Q' } });   // its own code is fine
});

test('duplicate codes written by hand and codes that differ from the file name are reported', () => {
  const { root, write } = tmpProject();
  write('PRC-004 A.md', 'A');
  write('PRC-005 B.md', 'B');
  saveDocMeta(root, 'PRC-004 A.md', { doc: { code: 'PRC-004' } });
  const b = saveDocMeta(root, 'PRC-005 B.md', { doc: { code: 'PRC-009' } });
  const file = path.join(root, PROJECT_DIR, 'meta', `${b.id}.yml`);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('PRC-009', 'PRC-004'));
  const kinds = scanProject(root).warnings.map((w) => w.kind).sort();
  assert.deepEqual(kinds, ['code-mismatch', 'duplicate-code']);
});

test('proposeCode and codeMismatch', () => {
  assert.equal(proposeCode('PRC-004 Purchasing.md'), 'PRC-004');
  assert.equal(proposeCode('IO_12_Welding.md'), '');             // "IO" has no digit: no proposal
  assert.equal(proposeCode('IO-12_Welding.md'), 'IO-12');
  assert.equal(proposeCode('guide.md'), '');
  assert.equal(proposeCode('Q 7 x.md', '^\\w (\\d+)'), '7');        // the first group, when there is one
  assert.equal(proposeCode('PRC-004 x.md', '(['), '');               // a broken pattern proposes nothing
  assert.equal(codeMismatch('Dir/PRC-004 Purchasing.md', 'prc-004'), false);
  assert.equal(codeMismatch('PRC-004.md', 'PRC-004'), false);
  assert.equal(codeMismatch('PRC-0045 x.md', 'PRC-004'), true);
  assert.equal(codeMismatch('Purchasing.md', 'PRC-004'), true);
  assert.equal(codeMismatch('Purchasing.md', ''), false);
});

test('a document moved outside the app finds its record again by content', () => {
  const { root, write } = tmpProject();
  write('Old/PRC-004 A.md', 'Same text\n');
  const rec = saveDocMeta(root, 'Old/PRC-004 A.md', { doc: { code: 'PRC-004' } });
  fs.mkdirSync(path.join(root, 'New'));
  fs.renameSync(path.join(root, 'Old/PRC-004 A.md'), path.join(root, 'New/PRC-004 A.md'));
  const s = scanProject(root);
  assert.deepEqual(s.warnings.map((w) => w.kind), ['relinked']);
  assert.equal(s.docs.find((d) => d.path === 'New/PRC-004 A.md').record.id, rec.id);
  assert.equal(recordFor(root, 'New/PRC-004 A.md').id, rec.id);
  assert.deepEqual(scanProject(root).warnings, []);
});

test('two candidates with the same content: nothing is linked, a warning instead', () => {
  const { root, write } = tmpProject();
  write('PRC-004 A.md', 'Same\n');
  saveDocMeta(root, 'PRC-004 A.md', { doc: { code: 'PRC-004' } });
  fs.rmSync(path.join(root, 'PRC-004 A.md'));
  write('X/copy1.md', 'Same\n');
  write('Y/copy2.md', 'Same\n');
  const s = scanProject(root);
  assert.deepEqual(s.warnings.map((w) => w.kind), ['ambiguous']);
  assert.ok(s.docs.every((d) => !d.record));
});

test('a deleted document leaves an orphan record, reported', () => {
  const { root, write } = tmpProject();
  write('a.md', 'A');
  saveDocMeta(root, 'a.md', { doc: { owner: 'Q' } });
  fs.rmSync(path.join(root, 'a.md'));
  assert.deepEqual(scanProject(root).warnings.map((w) => w.kind), ['orphan']);
});

test('touchDoc keeps the hash current, so a later move is still found', () => {
  const { root, write } = tmpProject();
  const f = write('a.md', 'One\n');
  const rec = saveDocMeta(root, 'a.md', { doc: { owner: 'Q' } });
  fs.writeFileSync(f, 'Two\n');
  touchDoc(root, 'a.md', fs.readFileSync(f));
  fs.renameSync(f, path.join(root, 'b.md'));
  assert.equal(scanProject(root).docs[0].record.id, rec.id);
});

test('paths that leave the project and broken YAML are ignored with a warning', () => {
  const { root, write } = tmpProject();
  write('a.md', 'A');
  const dir = path.join(root, PROJECT_DIR, 'meta');
  fs.writeFileSync(path.join(dir, 'aaaaaaaaaaaa.yml'), 'id: aaaaaaaaaaaa\npath: ../outside.md\n');
  fs.writeFileSync(path.join(dir, 'bbbbbbbbbbbb.yml'), 'id: bbbbbbbbbbbb\npath: /etc/passwd\n');
  fs.writeFileSync(path.join(dir, 'cccccccccccc.yml'), 'path: [unclosed\n');
  fs.writeFileSync(path.join(dir, 'notes.yml'), 'path: a.md\n');           // not an id: not read
  const s = scanProject(root);
  assert.deepEqual(s.warnings.map((w) => w.file).sort(), ['meta/aaaaaaaaaaaa.yml', 'meta/bbbbbbbbbbbb.yml', 'meta/cccccccccccc.yml']);
  assert.equal(s.docs[0].record, null);
  assert.equal(safeRel('a/../b.md'), null);
  assert.equal(safeRel('C:\\x.md'), null);
  assert.equal(safeRel('./a//b.md'), 'a/b.md');
  assert.throws(() => saveDocMeta(root, '../x.md', {}), { code: 'BAD_PATH' });
  assert.throws(() => saveFolder(root, '../x', { author: 'x' }));
});

test('metadata layers: project, each folder down, the document; the front matter wins', () => {
  const { root, write } = tmpProject();
  saveProject(root, { defaults: { template: 'corporate', author: 'Quality Office', lang: 'en', doc: { owner: 'Head of Quality', approver: 'Board' } } });
  saveFolder(root, 'Procedures', { author: 'Procedures team' });
  saveFolder(root, 'Procedures/Purchasing', { doc: { owner: 'Head of Purchasing' } });
  const f = write('Procedures/Purchasing/PRC-004 Purchasing.md', '---\nlang: it\n---\n\nText.\n');
  saveDocMeta(root, 'Procedures/Purchasing/PRC-004 Purchasing.md', { doc: { code: 'PRC-004' }, meta: { title: 'Purchasing' } });

  const layers = layersFor(root, f);
  assert.deepEqual(layers.map((l) => l.source), ['project', 'folder:Procedures', 'folder:Procedures/Purchasing', 'document']);
  const { meta, origins } = resolveMeta(fs.readFileSync(f, 'utf8'), layers);
  assert.equal(meta.template, 'corporate');
  assert.equal(meta.author, 'Procedures team');
  assert.equal(meta.title, 'Purchasing');
  assert.equal(meta.lang, 'it');
  assert.deepEqual(meta.doc, { owner: 'Head of Purchasing', approver: 'Board', code: 'PRC-004' });
  assert.equal(origins.template, 'project');
  assert.equal(origins.author, 'folder:Procedures');
  assert.equal(origins['doc.owner'], 'folder:Procedures/Purchasing');
  assert.equal(origins['doc.code'], 'document');
  assert.equal(origins.lang, 'frontmatter');
  assert.deepEqual(readFolder(root, '').defaults.doc, { owner: 'Head of Quality', approver: 'Board' });
});

test('a file outside the root has no layers; a field that is not inherited comes only from the document', () => {
  const { root, write } = tmpProject();
  saveProject(root, { defaults: { department: 'All', author: 'Q' }, fields: [{ key: 'department', label: 'Department', inherit: false }] });
  const f = write('a.md', 'A');
  assert.deepEqual(layersFor(root, f).map((l) => l.values), [{ author: 'Q' }]);
  assert.deepEqual(layersFor(root, path.join(os.tmpdir(), 'x.md')), []);
  assert.deepEqual(readProject(root).fields, [{ key: 'department', label: 'Department', type: 'text', options: [], inherit: false, required: false }]);
});

test('moving a folder in the app moves its records and its folder.yml', () => {
  const { root, write } = tmpProject();
  write('Old/Sub/a.md', 'A');
  saveDocMeta(root, 'Old/Sub/a.md', { doc: { owner: 'Q' } });
  saveFolder(root, 'Old', { author: 'X' });
  fs.renameSync(path.join(root, 'Old'), path.join(root, 'New'));
  movedInProject(root, 'Old', 'New');
  assert.equal(recordFor(root, 'New/Sub/a.md').doc.owner, 'Q');
  assert.deepEqual(readFolder(root, 'New').defaults, { author: 'X' });
  assert.deepEqual(readFolder(root, 'Old').defaults, {});
  assert.deepEqual(scanProject(root).warnings, []);
});

test('saveProject keeps unknown keys and drops cleared values', () => {
  const { root } = tmpProject();
  const file = path.join(root, PROJECT_DIR, 'project.yml');
  fs.appendFileSync(file, 'remote: { url: x }\n');
  saveProject(root, { description: 'Docs', defaults: { author: '', template: 'modern' } });
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /remote:/);
  assert.match(text, /template: modern/);
  assert.doesNotMatch(text, /author/);
});

test('projectListing resolves what the cards show', () => {
  const { root, write } = tmpProject();
  saveProject(root, { defaults: { doc: { owner: 'Head of Quality' } }, fields: [{ key: 'department', label: 'Department' }] });
  saveFolder(root, 'Procedures', { department: 'Purchasing' });
  write('Procedures/PRC-004 Purchasing.md', '# Purchasing\n\nText.\n');
  write('Procedures/Sub/notes.md', '---\ntitle: Notes\n---\n# One\n# Two\n');
  write('PRC-009 Other.md', '```\n# not a heading\n```\n');
  saveDocMeta(root, 'Procedures/PRC-004 Purchasing.md', { doc: { code: 'PRC-004', status: 'Approved' } });
  const l = projectListing(root);
  const byPath = Object.fromEntries(l.docs.map((d) => [d.path, d]));
  const p = byPath['Procedures/PRC-004 Purchasing.md'];
  assert.equal(p.title, 'Purchasing');
  assert.equal(p.code, 'PRC-004');
  assert.equal(p.owner, 'Head of Quality');
  assert.equal(p.status, 'Approved');
  assert.equal(p.isNew, false);
  assert.deepEqual(p.fields, { department: 'Purchasing' });
  assert.equal(byPath['Procedures/Sub/notes.md'].title, 'Notes');
  assert.equal(byPath['Procedures/Sub/notes.md'].hasFrontMatter, true);
  assert.equal(byPath['PRC-009 Other.md'].title, 'PRC-009 Other');
  assert.equal(byPath['PRC-009 Other.md'].isNew, true);
  assert.deepEqual(l.folders, [{ path: 'Procedures', name: 'Procedures', parent: '', docs: 2, images: 0 },
                               { path: 'Procedures/Sub', name: 'Sub', parent: 'Procedures', docs: 1, images: 0 }]);
});

test('editContext: own values, inherited values and their sources for each level', () => {
  const { root, write } = tmpProject();
  saveProject(root, { defaults: { author: 'Quality', doc: { owner: 'Head of Quality' } } });
  saveFolder(root, 'Procedures', { author: 'Procedures team', template: 'corporate' });
  write('Procedures/PRC-004 Purchasing.md', 'Text');
  saveDocMeta(root, 'Procedures/PRC-004 Purchasing.md', { doc: { code: 'PRC-004' }, meta: { title: 'Purchasing' } });

  const p = editContext(root, { kind: 'project' });
  assert.deepEqual(p.own, { author: 'Quality', doc: { owner: 'Head of Quality' } });
  assert.deepEqual(p.inherited, {});

  const f = editContext(root, { kind: 'folder', rel: 'Procedures' });
  assert.deepEqual(f.own, { author: 'Procedures team', template: 'corporate' });
  assert.equal(f.inherited.author, 'Quality');
  assert.equal(f.origins.author, 'project');

  const d = editContext(root, { kind: 'doc', rel: 'Procedures/PRC-004 Purchasing.md' });
  assert.deepEqual(d.own, { title: 'Purchasing', doc: { code: 'PRC-004' } });
  assert.equal(d.inherited.author, 'Procedures team');
  assert.equal(d.origins.author, 'folder:Procedures');
  assert.equal(d.origins['doc.owner'], 'project');
  assert.equal(d.labels['folder:Procedures'], 'Procedures');
  assert.equal(d.proposal, 'PRC-004');
  assert.throws(() => editContext(root, { kind: 'doc', rel: '../x.md' }), { code: 'BAD_PATH' });
});

test('nameWithCode replaces the code at the start of the file name', () => {
  assert.equal(nameWithCode('Dir/PRC-004 Purchasing.md', 'PRC-005'), 'PRC-005 Purchasing.md');
  assert.equal(nameWithCode('Purchasing.md', 'PRC-005'), 'PRC-005 Purchasing.md');
  assert.equal(nameWithCode('PRC-004.markdown', 'PRC-005'), 'PRC-005.markdown');
  assert.equal(nameWithCode('PRC-004_Purchasing.md', 'PRC-005'), 'PRC-005 Purchasing.md');
});

test('nextCode follows the codes of the folder, then of the project', () => {
  const { root, write } = tmpProject();
  write('P/PRC-004 A.md', 'x');
  write('P/PRC-012 B.md', 'x');
  write('M/MOD-1 C.md', 'x');
  fs.mkdirSync(path.join(root, 'Empty'));
  assert.equal(project.nextCode(root, 'P'), 'PRC-013');
  assert.equal(project.nextCode(root, 'M'), 'MOD-2');
  assert.equal(project.nextCode(root, 'Empty'), 'PRC-013');
});

test('createDocument, createFolder, rename and move from the project window', () => {
  const { root, write } = tmpProject();
  write('P/PRC-001 A.md', 'x');
  project.saveDocMeta(root, 'P/PRC-001 A.md', { doc: { code: 'PRC-001' } });
  const rel = project.createDocument(root, 'P', { code: 'PRC-002', title: 'Nuova' });
  assert.equal(rel, 'P/PRC-002 Nuova.md');
  assert.equal(project.recordFor(root, rel).meta.title, 'Nuova');
  assert.throws(() => project.createDocument(root, 'P', { code: 'PRC-001', title: 'X' }), { code: 'DUPLICATE_CODE' });
  assert.throws(() => project.createDocument(root, 'P', { code: 'PRC-002', title: 'Nuova' }), { code: 'EXISTS' });
  assert.throws(() => project.createFolder(root, 'P', '_tmp'), { code: 'BAD_NAME' });
  assert.equal(project.createFolder(root, '', 'Q'), 'Q');
  project.saveFolder(root, 'P', { doc: { owner: 'Me' } });

  const renamed = project.moveEntry(root, rel, project.targetOf(root, rel, { name: 'PRC-002 Altra' }));
  assert.equal(renamed, 'P/PRC-002 Altra.md');
  assert.equal(project.recordFor(root, renamed).doc.code, 'PRC-002');

  assert.throws(() => project.targetOf(root, 'P', { folder: 'P' }), { code: 'INTO_ITSELF' });
  const moved = project.moveEntry(root, 'P', project.targetOf(root, 'P', { folder: 'Q' }));
  assert.equal(moved, 'Q/P');
  assert.equal(project.recordFor(root, 'Q/P/PRC-001 A.md').doc.code, 'PRC-001');
  assert.equal(project.readFolder(root, 'Q/P').defaults.doc.owner, 'Me');
  assert.throws(() => project.targetOf(root, 'Q/P/PRC-001 A.md', { name: 'PRC-002 Altra.md' }), { code: 'EXISTS' });
});

test('searchProject: every word, accents and case ignored, lines of the file', () => {
  const { root, write } = tmpProject();
  write('P/PRC-001 Acquisti.md', '---\ntitle: Procedura acquisti\n---\n# Scopo\n\nLa qualità dei fornitori è verificata.\n');
  write('P/PRC-002 Vendite.md', '# Vendite\n\nQualita del servizio.\n');
  project.saveDocMeta(root, 'P/PRC-001 Acquisti.md', { doc: { code: 'PRC-001' } });
  let r = project.searchProject(root, 'QUALITA');
  assert.equal(r.total, 2);
  const a = r.results.find((x) => x.path === 'P/PRC-001 Acquisti.md');
  assert.equal(a.hits[0].line, 6);
  const [s, e] = a.hits[0].ranges[0];
  assert.equal(a.hits[0].text.slice(s, e), 'qualità');
  r = project.searchProject(root, 'qualità fornitori');
  assert.deepEqual(r.results.map((x) => x.path), ['P/PRC-001 Acquisti.md']);
  r = project.searchProject(root, 'prc-001');
  assert.equal(r.results[0].path, 'P/PRC-001 Acquisti.md');
  assert.equal(r.results[0].hits.length, 0);
  assert.equal(project.searchProject(root, '  ').total, 0);
});

test('images are listed with their folder, counted in folders; hidden folders skipped', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qp-img-'));
  project.createProject(root, { name: 'Img' });
  fs.mkdirSync(path.join(root, 'docs', 'assets'), { recursive: true });
  fs.mkdirSync(path.join(root, '_private'));
  fs.writeFileSync(path.join(root, 'docs', 'a.md'), '# A');
  fs.writeFileSync(path.join(root, 'docs', 'assets', 'shot.PNG'), 'x');
  fs.writeFileSync(path.join(root, 'docs', 'assets', 'logo.svg'), '<svg/>');
  fs.writeFileSync(path.join(root, 'docs', 'notes.txt'), 'no');
  fs.writeFileSync(path.join(root, '_private', 'hidden.png'), 'x');
  const l = project.projectListing(root);
  assert.deepEqual(l.images.map((i) => [i.path, i.folder, i.name]),
    [['docs/assets/logo.svg', 'docs/assets', 'logo.svg'], ['docs/assets/shot.PNG', 'docs/assets', 'shot.PNG']]);
  const f = Object.fromEntries(l.folders.map((x) => [x.path, [x.docs, x.images]]));
  assert.deepEqual(f, { docs: [1, 2], 'docs/assets': [0, 2] });
});

test('watermark "" (none) is kept in the project, a folder and a document, and wins over the levels above', () => {
  const { root, write } = tmpProject();
  write('Public/A.md', '# A\n');
  saveProject(root, { defaults: { watermark: 'Confidential', footer: '' } });
  assert.deepEqual(readProject(root).defaults, { watermark: 'Confidential' });   // other "" still dropped
  saveFolder(root, 'Public', { watermark: '' });
  assert.deepEqual(readFolder(root, 'Public').defaults, { watermark: '' });
  saveDocMeta(root, 'Public/A.md', { doc: {}, meta: { watermark: '' } });
  assert.equal(recordFor(root, 'Public/A.md').meta.watermark, '');
  const ctx = editContext(root, { kind: 'doc', rel: 'Public/A.md' });
  assert.equal(ctx.own.watermark, '');
  assert.equal(ctx.inherited.watermark, '');
  assert.equal(resolveMeta('# A\n', layersFor(root, path.join(root, 'Public', 'A.md'))).meta.watermark, '');
});
