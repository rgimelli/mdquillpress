// Versions and approval states: rules (shared/versions.js) and storage, git, back to draft (main/versions.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  statusKey, statusLabel, allowedTransitions, actionsFrom, nextMinor, nextMajor, checkNewVersion,
  compareVersions, countChangedLines, tagName, editFrontMatter, historyRow,
} from '../src/shared/versions.js';
import { createVersions } from '../src/main/versions.js';
import { createProject, recordFor, readProject, saveProject, saveFolder, archiveRel } from '../src/main/project.js';
import { createGit } from '../src/main/git.js';
import { parseFrontMatter } from '../src/shared/frontmatter.js';

// ---- rules

test('statusKey reads keys and labels of both languages; empty is draft, unknown is null', () => {
  assert.equal(statusKey(''), 'draft');
  assert.equal(statusKey(undefined), 'draft');
  assert.equal(statusKey('Approvato'), 'approved');
  assert.equal(statusKey(' in review '), 'review');
  assert.equal(statusKey('obsolete'), 'obsolete');
  assert.equal(statusKey('Sospeso'), null);
  assert.equal(statusLabel('review', 'it'), 'In revisione');
});

test('transitions and the actions offered, the usual next step first', () => {
  assert.deepEqual(allowedTransitions('draft'), ['review']);
  assert.deepEqual(allowedTransitions('review'), ['approved', 'draft']);
  assert.deepEqual(allowedTransitions(null), ['review']);
  assert.deepEqual(actionsFrom('review', 'it').map((a) => a.label), ['Approva', 'Rimanda in bozza']);
  assert.equal(actionsFrom('obsolete', 'en')[0].label, 'Reactivate');
});

test('version numbers: next minor, next major, checks on a version chosen by hand', () => {
  assert.equal(nextMinor(''), '0.1');
  assert.equal(nextMinor('1.2'), '1.3');
  assert.equal(nextMinor('rev A'), '0.1');
  assert.equal(nextMajor(''), '1.0');
  assert.equal(nextMajor('0.4'), '1.0');
  assert.equal(nextMajor('1.3'), '2.0');
  assert.equal(checkNewVersion('v3', '2.1'), '3.0');
  assert.throws(() => checkNewVersion('2.1', '2.1'), (e) => e.code === 'VERSION_LOW' && e.key === 'version');
  assert.throws(() => checkNewVersion('due', ''), (e) => e.code === 'VERSION');
  assert.ok(compareVersions('1.10', '1.9') > 0);
});

test('countChangedLines counts added plus removed lines', () => {
  assert.equal(countChangedLines('a\nb\nc', 'a\nb\nc'), 0);
  assert.equal(countChangedLines('a\nb\nc', 'a\nB\nc'), 2);
  assert.equal(countChangedLines('a\nc', 'a\nb\nc\nd'), 2);
  assert.equal(countChangedLines('', 'x'), 2);
});

test('tagName keeps what git accepts in a tag', () => {
  assert.equal(tagName('PRC-001', '2.0'), 'PRC-001/v2.0');
  assert.equal(tagName('Qualità 7..x', '1.0'), 'Qualita-7.x/v1.0');
  assert.equal(tagName('', '1.0'), 'doc/v1.0');
});

test('editFrontMatter changes the front matter and leaves the body alone', () => {
  const src = '---\ntitle: Prova\nversion: 1.0\n---\n# Testo\n\ncorpo\n';
  const out = editFrontMatter(src, (m) => { m.status = 'Bozza'; });
  assert.equal(out, '---\ntitle: Prova\nversion: 1.0\nstatus: Bozza\n---\n# Testo\n\ncorpo\n');
  assert.equal(editFrontMatter('# Solo testo\n', (m) => { m.status = 'Bozza'; }), '---\nstatus: Bozza\n---\n# Solo testo\n');
  assert.deepEqual(historyRow({ version: '1.0', note: ' ', owner: 'Anna' }), { version: '1.0', owner: 'Anna' });
});

// ---- storage

const NOW = () => new Date(2026, 11, 5);

function tmpProject() {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qp-versions-')));
  createProject(root, { name: 'Qualità' });
  const file = path.join(root, 'PRC-001 Acquisti.md');
  fs.writeFileSync(file, '# Acquisti\n\nTesto.\n');
  return { root, file, ctx: (extra = {}) => ({ filePath: file, projectRoot: root, ...extra }) };
}

function gitInit(dir) {
  const g = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' }).toString();
  g('init', '-q');
  g('config', 'user.name', 'Test');
  g('config', 'user.email', 'test@example.invalid');
  return g;
}

test('a new project document is draft and working; saving gives 0.1 and a history row', async () => {
  const { root, file, ctx } = tmpProject();
  const v = createVersions({ lang: () => 'it', now: NOW });
  const s = await v.state(ctx());
  assert.equal(s.status, 'draft');
  assert.equal(s.statusText, 'Bozza');
  assert.equal(s.working, true);
  assert.equal(s.version, null);
  assert.deepEqual(s.proposed, { version: '1.0', minor: '0.1', major: '1.0', approver: '' });
  assert.equal(s.next.to, 'review');

  const r = await v.save(ctx(), { note: 'Prima stesura' });
  assert.equal(r.content, undefined);                        // the file is not touched
  assert.equal(r.state.version, '0.1');
  assert.equal(r.state.working, false);
  assert.equal(r.state.git.trusted, false);
  assert.equal(r.state.changes, null);
  assert.deepEqual(r.state.history, [{ version: '0.1', date: '2026-12-05', status: 'draft', note: 'Prima stesura' }]);
  assert.equal(fs.readFileSync(file, 'utf8'), '# Acquisti\n\nTesto.\n');
  const rec = recordFor(root, 'PRC-001 Acquisti.md');
  assert.equal(rec.extra.versions[0].version, '0.1');
  assert.equal(rec.meta.cartiglio.version, '0.1');
  assert.equal(rec.meta.version, '0.1');                      // what covers print as {{version}}

  await assert.rejects(v.save(ctx()), (e) => e.code === 'UNCHANGED');
  await assert.rejects(v.save(ctx({ dirty: true })), (e) => e.code === 'DIRTY');
});

test('review, approval with approver and version, edit brings it back to draft', async () => {
  const { root, file, ctx } = tmpProject();
  const v = createVersions({ lang: () => 'it', now: NOW });
  await assert.rejects(v.transition(ctx(), { to: 'approved' }), (e) => e.code === 'TRANSITION');
  await v.transition(ctx(), { to: 'review' });
  await assert.rejects(v.transition(ctx(), { to: 'approved' }), (e) => e.code === 'APPROVER' && e.key === 'approver');
  await assert.rejects(v.transition(ctx(), { to: 'approved', approver: 'Luca', version: 'uno' }), (e) => e.code === 'VERSION');
  const r = await v.transition(ctx(), { to: 'approved', approver: 'Luca' });
  assert.equal(r.state.status, 'approved');
  assert.equal(r.state.version, '1.0');
  assert.equal(r.state.revertsOnEdit, true);
  assert.equal(r.state.history[0].approver, 'Luca');
  assert.equal(recordFor(root, 'PRC-001 Acquisti.md').doc.approver, 'Luca');

  // saved without changes: still approved
  assert.deepEqual(await v.afterSave(ctx()), { changed: false, content: null });
  fs.appendFileSync(file, 'Altro.\n');
  assert.deepEqual(await v.afterSave(ctx()), { changed: true, content: null });
  const s = await v.state(ctx());
  assert.equal(s.status, 'draft');
  assert.equal(s.version, '1.0');
  assert.equal(s.working, true);
  assert.equal((await v.save(ctx())).state.version, '1.1');
});

test('owner and approver: the chain project, folder, document; set on the document only when changed', async () => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qp-versions-')));
  createProject(root, { name: 'Qualità' });
  saveProject(root, { defaults: { doc: { owner: 'Qualità', approver: 'Direzione' } } });
  fs.mkdirSync(path.join(root, 'Acquisti'));
  saveFolder(root, 'Acquisti', { doc: { owner: 'Ufficio acquisti' } });
  const file = path.join(root, 'Acquisti', 'PRC-001.md');
  fs.writeFileSync(file, '# Acquisti\n');
  const ctx = () => ({ filePath: file, projectRoot: root });
  const rel = 'Acquisti/PRC-001.md';
  const v = createVersions({ lang: () => 'it', now: NOW });

  const s = await v.state(ctx());
  assert.deepEqual(s.people.owner, { value: 'Ufficio acquisti', from: { kind: 'folder', label: 'Acquisti' },
    inherited: 'Ufficio acquisti', inheritedFrom: { kind: 'folder', label: 'Acquisti' }, editable: true });
  assert.deepEqual(s.people.approver.from, { kind: 'project', label: 'Qualità' });

  // left as they are: nothing written on the document, the history row has the inherited owner
  let r = await v.save(ctx(), { owner: 'Ufficio acquisti', approver: 'Direzione' });
  assert.equal(recordFor(root, rel).doc.owner, undefined);
  assert.equal(recordFor(root, rel).doc.approver, undefined);
  assert.equal(r.state.history[0].owner, 'Ufficio acquisti');

  // changed: set on the document, and it wins over the folder
  fs.appendFileSync(file, 'Altro.\n');
  r = await v.save(ctx(), { owner: 'Mario' });
  assert.equal(recordFor(root, rel).doc.owner, 'Mario');
  assert.equal(r.state.history[0].owner, 'Mario');
  assert.deepEqual(r.state.people.owner.from, { kind: 'document' });
  assert.equal(r.state.people.owner.inherited, 'Ufficio acquisti');

  // approving with the inherited value again: the document's own owner goes, it inherits again
  await v.transition(ctx(), { to: 'review' });
  r = await v.transition(ctx(), { to: 'approved', owner: 'Ufficio acquisti' });
  assert.equal(recordFor(root, rel).doc.owner, undefined);
  assert.equal(recordFor(root, rel).doc.approver, undefined);       // inherited from the project
  assert.equal(r.state.history[0].approver, 'Direzione');
  assert.equal(r.state.history[0].owner, 'Ufficio acquisti');

  // set in the front matter of a project document: shown, not changed here
  fs.writeFileSync(file, '---\napprover: Luca\n---\n# Acquisti\nNuovo.\n');
  const f = await v.state(ctx());
  assert.equal(f.people.approver.value, 'Luca');
  assert.equal(f.people.approver.editable, false);
  await assert.rejects(v.save(ctx(), { approver: 'Anna' }), (e) => e.code === 'SHADOWED');
});

test('a change made outside the app is noticed by state()', async () => {
  const { file, ctx } = tmpProject();
  const v = createVersions({ lang: () => 'en', now: NOW });
  await v.transition(ctx(), { to: 'review' });
  await v.transition(ctx(), { to: 'approved', approver: 'Ann', version: '2.0' });
  fs.writeFileSync(file, '# Changed\n');
  const s = await v.state(ctx());
  assert.equal(s.status, 'draft');
  assert.equal(s.statusText, 'Draft');
  assert.equal(s.version, '2.0');
});

test('status written in the front matter of a project document blocks the operations', async () => {
  const { file, ctx } = tmpProject();
  fs.writeFileSync(file, '---\nstatus: Bozza\n---\n# A\n');
  const v = createVersions({ now: NOW });
  assert.deepEqual((await v.state(ctx())).shadowed, ['status']);
  await assert.rejects(v.save(ctx()), (e) => e.code === 'SHADOWED');
});

test('a lone document keeps state and history in its front matter', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qp-lone-'));
  const file = path.join(dir, 'nota.md');
  fs.writeFileSync(file, '---\ntitle: Nota\nversion: 1.2\n---\nTesto\n');
  const v = createVersions({ lang: () => 'it', now: NOW });
  const ctx = { filePath: file, projectRoot: null };
  const s = await v.state(ctx);
  assert.equal(s.version, '1.2');
  assert.equal(s.working, true);
  assert.equal(s.project, false);

  const r = await v.save(ctx);
  assert.equal(r.state.version, '1.3');
  assert.equal(r.content, fs.readFileSync(file, 'utf8'));
  const fm = parseFrontMatter(r.content).meta;
  assert.equal(fm.cartiglio.version, '1.3');
  assert.equal(fm.version, '1.3');
  assert.match(fm.cartiglio.hash, /^[0-9a-f]{40}$/);
  assert.ok(r.content.endsWith('---\nTesto\n'));

  await v.transition(ctx, { to: 'review' });
  const a = await v.transition(ctx, { to: 'approved', approver: 'Sara' });
  assert.equal(a.state.version, '2.0');
  assert.equal(parseFrontMatter(a.content).meta.status, 'approved');
  // editing the front matter alone does not count as a change of the document
  fs.writeFileSync(file, a.content.replace('title: Nota', 'title: Nota interna'));
  assert.equal((await v.afterSave(ctx)).changed, false);
  fs.appendFileSync(file, 'Nuovo paragrafo\n');
  const after = await v.afterSave(ctx);
  assert.equal(after.changed, true);
  assert.equal(parseFrontMatter(after.content).meta.status, 'draft');
  await assert.rejects(v.diff(ctx, '2.0'), (e) => e.code === 'NO_VERSION');
});

test('with a trusted git repository: commit per version, tag on approval, compare and restore', async () => {
  const { root, file, ctx } = tmpProject();
  const g = gitInit(root);
  fs.writeFileSync(path.join(root, 'altro.md'), 'non toccare\n');   // an unrelated change stays out of the commits
  const git = createGit({ isTrusted: (r) => r === root });
  const v = createVersions({ git, isTrusted: (r) => r === root, lang: () => 'it', now: NOW });

  const s0 = await v.state(ctx());
  assert.deepEqual(s0.git, { available: true, repo: true, trusted: true });
  await v.save(ctx(), { note: 'bozza' });
  await v.transition(ctx(), { to: 'review' });
  const a = await v.transition(ctx(), { to: 'approved', approver: 'Luca' });
  assert.equal(a.warning, undefined);
  assert.match(a.state.versions[0].tag, /^[a-z0-9]{12}\/v1\.0$/);           // no code: the record id
  assert.match(g('tag', '--list'), /\/v1\.0/);
  assert.equal(g('log', '--format=%s').trim().split('\n').length, 2);
  assert.match(g('status', '--porcelain'), /\?\? altro\.md/);
  assert.equal(a.state.canCompare, true);
  assert.equal(a.state.changes, 0);

  fs.writeFileSync(file, '# Acquisti\n\nTesto nuovo.\n');
  await v.afterSave(ctx());
  const s = await v.state(ctx({ content: '# Acquisti\n\nTesto nuovo.\n' }));
  assert.equal(s.status, 'draft');
  assert.equal(s.changes, 2);
  const d = await v.diff(ctx(), '0.1');
  assert.equal(d.old, '# Acquisti\n\nTesto.\n');
  const back = await v.restore(ctx(), '1.0');
  assert.equal(back.content, '# Acquisti\n\nTesto.\n');
  assert.equal(fs.readFileSync(file, 'utf8'), back.content);
  assert.equal(back.state.changed, false);              // same content as version 1.0 again
  assert.equal(back.state.status, 'approved');          // and its state: the unversioned changes are gone
  assert.equal(back.state.version, '1.0');
  // the same version twice: refused before anything is written
  fs.writeFileSync(file, '# Acquisti\n\nAncora.\n');
  await v.afterSave(ctx());
  await v.transition(ctx(), { to: 'review' });
  await assert.rejects(v.transition(ctx(), { to: 'approved', approver: 'Luca', version: '1.0' }), (e) => e.code === 'VERSION_LOW');
});

test('an untrusted repository: versions are labels, no compare', async () => {
  const { root, ctx } = tmpProject();
  gitInit(root);
  const git = createGit({ isTrusted: () => false });
  const v = createVersions({ git, isTrusted: () => false, now: NOW });
  const r = await v.save(ctx());
  assert.deepEqual(r.state.git, { available: true, repo: true, trusted: false });
  assert.equal(r.state.canCompare, false);
  await assert.rejects(v.diff(ctx(), '0.1'), (e) => e.code === 'NO_GIT');
});

test('a document approved before versions existed: unchanged until edited in the app', async () => {
  const { root, file, ctx } = tmpProject();
  const { updateRecord } = await import('../src/main/project.js');
  updateRecord(root, 'PRC-001 Acquisti.md', (rec) => { rec.doc.status = 'Approvato'; rec.meta.cartiglio = { version: '2.1' }; });
  const v = createVersions({ lang: () => 'it', now: NOW });
  const s = await v.state(ctx());
  assert.equal(s.status, 'approved');
  assert.equal(s.working, false);
  const before = fs.readFileSync(file, 'utf8');
  assert.equal((await v.afterSave(ctx(), before)).changed, false);     // saved as it was
  fs.appendFileSync(file, 'Nuovo.\n');
  assert.equal((await v.afterSave(ctx(), before)).changed, true);
  const after = await v.state(ctx());
  assert.equal(after.status, 'draft');
  assert.equal(after.version, '2.1');
  assert.equal(after.working, true);
  assert.equal((await v.save(ctx())).version, '2.2');
});

test('working(): read only, true after an edit (saved or not) and for a document without a file', async () => {
  const { file, ctx } = tmpProject();
  const v = createVersions({ lang: () => 'it', now: NOW });
  assert.equal(await v.working({ filePath: null }), true);
  assert.equal(await v.working(ctx()), true);                     // never saved as a version
  await v.save(ctx());
  assert.equal(await v.working(ctx()), false);
  assert.equal(await v.working(ctx({ content: '# Acquisti\n\nTesto cambiato.\n' })), true);
  await v.transition(ctx(), { to: 'review' });
  await v.transition(ctx(), { to: 'approved', approver: 'Luca' });
  const before = fs.readFileSync(file, 'utf8');
  fs.appendFileSync(file, 'Altro.\n');
  assert.equal(await v.working(ctx()), true);
  assert.equal((await v.state(ctx())).status, 'draft');        // state() applies the rule; working() did not write
  assert.notEqual(before, fs.readFileSync(file, 'utf8'));
});

test('archive-pdf: project option, archived file in the approval commit, a failure is a warning', async () => {
  const { root, ctx } = tmpProject();
  assert.equal(readProject(root).archivePdf, false);
  saveProject(root, { archivePdf: true });
  assert.equal(readProject(root).archivePdf, true);
  assert.match(fs.readFileSync(path.join(root, '.mdquill/project.yml'), 'utf8'), /archive-pdf: ['"]?true/);
  saveProject(root, { archivePdf: false });
  assert.doesNotMatch(fs.readFileSync(path.join(root, '.mdquill/project.yml'), 'utf8'), /archive-pdf/);
  assert.equal(archiveRel('abc', '1.0'), '.mdquill/archive/abc/1.0.pdf');

  const g = gitInit(root);
  const git = createGit({ isTrusted: (r) => r === root });
  const calls = [];
  const archive = async (a) => {
    calls.push(a);
    const rec = recordFor(root, 'PRC-001 Acquisti.md');
    assert.equal(rec.doc.status, 'approved');                  // made after the record is written
    const out = path.join(a.root, archiveRel(a.id, a.version));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, '%PDF-fake');
    return out;
  };
  const v = createVersions({ git, isTrusted: (r) => r === root, lang: () => 'it', now: NOW, archive });
  await v.transition(ctx(), { to: 'review' });
  const a = await v.transition(ctx(), { to: 'approved', approver: 'Luca' });
  assert.equal(a.warning, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].version, '1.0');
  assert.equal(g('show', '--name-only', '--format=', 'HEAD').trim().split('\n').filter((f) => f.includes('archive/')).length, 1);
  assert.equal(g('status', '--porcelain', '.mdquill/archive'), '');

  // export failure: approved anyway, with a warning
  const failing = createVersions({ git, isTrusted: (r) => r === root, lang: () => 'it', now: NOW, archive: async () => { throw new Error('boom'); } });
  fs.appendFileSync(ctx().filePath, 'Altro.\n');
  await failing.afterSave(ctx());
  await failing.transition(ctx(), { to: 'review' });
  const b = await failing.transition(ctx(), { to: 'approved', approver: 'Luca' });
  assert.equal(b.state.status, 'approved');
  assert.match(b.warning, /PDF non è stato archiviato: boom/);
});

test('a working copy sent to review is saved as the next minor version and stays in review', async () => {
  const { file, ctx } = tmpProject();
  const v = createVersions({ lang: () => 'en', now: NOW });
  await v.save(ctx());
  fs.appendFileSync(file, 'More.\n');
  const r = await v.transition(ctx(), { to: 'review' });
  assert.equal(r.state.version, '0.2');
  assert.equal(r.state.versions[0].status, 'review');
  assert.equal(r.state.working, false);
  assert.equal((await v.state(ctx())).status, 'review');           // not taken back to draft
  // unchanged since its last version: no new version
  await v.transition(ctx(), { to: 'draft' });
  assert.equal((await v.transition(ctx(), { to: 'review' })).state.version, '0.2');
});

test('statusDisplay: keys and labels of any language in the asked language, others unchanged', async () => {
  const { statusDisplay } = await import('../src/shared/versions.js');
  assert.equal(statusDisplay('approved', 'it'), 'Approvato');
  assert.equal(statusDisplay('Bozza', 'en'), 'Draft');
  assert.equal(statusDisplay('Sospeso', 'en'), 'Sospeso');
  assert.equal(statusDisplay('', 'it'), '');
});
