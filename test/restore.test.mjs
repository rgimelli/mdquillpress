// Restoring a version for good (main/versions.js) and what a synchronization does with the
// versions it annulled (main/sync-merge.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { load, dump, FAILSAFE_SCHEMA } from 'js-yaml';
import { createVersions } from '../src/main/versions.js';
import { createProject, recordFor, archiveRel } from '../src/main/project.js';
import { createGit } from '../src/main/git.js';
import { mergeRecord } from '../src/main/sync-merge.js';
import { historyAt, restoreSubject } from '../src/shared/versions.js';

const NOW = () => new Date(2026, 11, 6, 10, 0);

function setup() {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qp-restore-')));
  createProject(root, { name: 'Qualità' });
  const file = path.join(root, 'MQ-01 Manuale.md');
  fs.writeFileSync(file, 'uno\n');
  const g = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' }).toString();
  g('init', '-q');
  g('config', 'user.name', 'Test');
  g('config', 'user.email', 'test@example.invalid');
  const git = createGit({ isTrusted: (r) => r === root });
  // archives a fake PDF on every approval, as main.js does with archive-pdf: true
  const archive = async ({ root: r, id, version }) => {
    const out = path.join(r, archiveRel(id, version));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `pdf ${version}`);
    return out;
  };
  const v = createVersions({ git, isTrusted: (r) => r === root, lang: () => 'it', now: NOW, archive });
  const ctx = (extra = {}) => ({ filePath: file, projectRoot: root, ...extra });
  const edit = async (text) => { fs.writeFileSync(file, text); await v.afterSave(ctx()); };
  return { root, file, g, v, ctx, edit, rel: 'MQ-01 Manuale.md' };
}

test('historyAt: the rows from the version on; restoreSubject lists what went', () => {
  const rows = [{ version: '2.0', status: 'Approvato' }, { version: '1.1', status: 'In revisione' }, { version: '1.0', status: 'Approvato' }];
  assert.deepEqual(historyAt(rows, { version: '1.1', status: 'review' }).map((r) => r.version), ['1.1', '1.0']);
  assert.deepEqual(historyAt(rows, { version: '1.2', status: 'draft' }).map((r) => r.version), ['1.1', '1.0']);
  assert.equal(restoreSubject('1.1', ['1.2', '2.0'], 'it'), 'ripristinata v1.1, annullate v1.2, v2.0');
  assert.equal(restoreSubject('1.1', [], 'en'), 'restored v1.1');
});

test('restore takes the document back to a version: later versions annulled, numbering goes on from it', async () => {
  const { root, file, g, v, ctx, edit, rel } = setup();
  await v.save(ctx());                                                    // 0.1
  await v.transition(ctx(), { to: 'review' });
  await v.transition(ctx(), { to: 'approved', approver: 'Luca' });        // 1.0
  await edit('due\n');
  await v.transition(ctx(), { to: 'review' });                            // 1.1
  await edit('tre\n');
  await v.transition(ctx(), { to: 'review' });                            // 1.2
  await v.transition(ctx(), { to: 'approved', approver: 'Anna' });        // 2.0
  const id = recordFor(root, rel).id;
  assert.ok(fs.existsSync(path.join(root, archiveRel(id, '2.0'))));
  await edit('quattro, mai versionato\n');

  await assert.rejects(v.restore(ctx({ dirty: true }), '1.1'), (e) => e.code === 'DIRTY');
  const r = await v.restore(ctx(), '1.1');
  assert.equal(r.warning, undefined);
  assert.deepEqual(r.annulled, ['2.0', '1.2']);
  assert.equal(fs.readFileSync(file, 'utf8'), 'due\n');
  assert.equal(r.state.version, '1.1');
  assert.equal(r.state.status, 'review');
  assert.equal(r.state.changed, false);
  assert.deepEqual(r.state.versions.map((x) => x.version), ['1.1', '1.0', '0.1']);
  assert.deepEqual(r.state.history.map((x) => x.version), ['1.1', '1.0', '0.1']);

  const rec = recordFor(root, rel);
  assert.equal(rec.doc.status, 'review');
  assert.equal(rec.doc.approver, 'Luca');                                 // approver of the 1.0 it builds on
  assert.equal(rec.meta.version, '1.1');
  assert.deepEqual(rec.extra.annulled.map((a) => [a.version, a.to]), [['2.0', '1.1'], ['1.2', '1.1']]);
  assert.match(rec.extra.annulled[0].tag, /\/v2\.0$/);

  // the archived PDF of the annulled approval moved; the one of 1.0 stays
  assert.equal(fs.existsSync(path.join(root, archiveRel(id, '2.0'))), false);
  assert.deepEqual(fs.readdirSync(path.join(root, path.dirname(archiveRel(id, 'x')), 'annullate')), ['2.0-2026-12-06.pdf']);
  assert.ok(fs.existsSync(path.join(root, archiveRel(id, '1.0'))));

  // one commit, with its trailer; nothing left uncommitted
  assert.match(g('log', '-1', '--format=%s'), /ripristinata v1\.1, annullate v1\.2, v2\.0\n$/);
  assert.match(g('log', '-1', '--format=%(trailers:key=Mdquill-Event,valueonly)'), new RegExp(`restore ${id} 1\\.1`));
  assert.doesNotMatch(g('status', '--porcelain'), /MQ-01|meta\/|archive/);

  // numbering goes on from 1.1; the 2.0 tag stays, the new 2.0 gets the next free name
  await edit('cinque\n');
  assert.equal((await v.state(ctx())).status, 'draft');
  const rv = await v.transition(ctx(), { to: 'review' });
  assert.equal(rv.state.version, '1.2');
  const ap = await v.transition(ctx(), { to: 'approved', approver: 'Anna' });
  assert.equal(ap.state.version, '2.0');
  assert.match(ap.state.versions[0].tag, /\/v2\.0-2$/);
  assert.match(g('tag', '--list'), /\/v2\.0\n/);

  // what a window that shows a version gets
  const shown = await v.version(ctx(), '1.0');
  assert.equal(shown.content, 'uno\n');
  assert.equal(shown.status, 'approved');
  assert.deepEqual(shown.history.map((x) => x.version), ['1.0', '0.1']);
  assert.equal(shown.current, '2.0');
  assert.ok(shown.archived.endsWith('1.0.pdf'));
});

test('restoring the last version only drops the changes made since', async () => {
  const { file, v, ctx, edit } = setup();
  await v.save(ctx());
  await edit('dopo\n');
  const r = await v.restore(ctx(), '0.1');
  assert.deepEqual(r.annulled, []);
  assert.equal(fs.readFileSync(file, 'utf8'), 'uno\n');
  assert.equal(r.state.changed, false);
  const again = await v.restore(ctx(), '0.1');                         // nothing to do: no commit, no warning
  assert.equal(again.warning, undefined);
});

const y = (x) => dump(x, { schema: FAILSAFE_SCHEMA, lineWidth: -1 });

test('a synchronization keeps annulled versions out, from either side', () => {
  const v10 = { version: '1.0', date: '2026-11-01', status: 'approved', blob: 'b10' };
  const v20 = { version: '2.0', date: '2026-12-01', status: 'approved', blob: 'b20', tag: 'MQ-01/v2.0' };
  const h = (x, status) => ({ version: x.version, date: x.date, status });
  const base = { id: 'abcdefabcdef', path: 'a.md', doc: { status: 'approved' },
                 meta: { version: '2.0', cartiglio: { version: '2.0', date: v20.date, history: [h(v20, 'Approvato'), h(v10, 'Approvato')] } }, versions: [v20, v10] };
  // ours: restored 1.0
  const ours = { ...base, doc: { status: 'approved' }, meta: { version: '1.0', cartiglio: { version: '1.0', date: v10.date, history: [h(v10, 'Approvato')] } },
                 versions: [v10], annulled: [{ version: '2.0', status: 'approved', date: v20.date, blob: 'b20', tag: 'MQ-01/v2.0', to: '1.0', restored: '2026-12-06T09:00:00Z' }] };
  // theirs: still has 2.0, and put it in review as 2.1 meanwhile
  const v21 = { version: '2.1', date: '2026-12-05', status: 'review', blob: 'b21' };
  const theirs = { ...base, doc: { status: 'review' }, meta: { version: '2.1', cartiglio: { version: '2.1', date: v21.date, history: [h(v21, 'In revisione'), ...base.meta.cartiglio.history] } },
                   versions: [v21, v20, v10] };
  const r = mergeRecord(y(base), y(ours), y(theirs));
  assert.deepEqual(r.conflicts, []);
  const m = load(r.text, { schema: FAILSAFE_SCHEMA });
  assert.deepEqual(m.versions.map((x) => x.version), ['2.1', '1.0']);
  assert.deepEqual(m.meta.cartiglio.history.map((x) => x.version), ['2.1', '1.0']);
  assert.equal(m.annulled.length, 1);
  assert.equal(m.doc.status, 'review');
  assert.equal(m.meta.version, '2.1');

  // a version saved again later with the same number and another content is not annulled
  const again = { ...ours, versions: [{ ...v20, blob: 'new', date: v20.date }, v10],
                  meta: { version: '2.0', cartiglio: { version: '2.0', date: v20.date, history: [h(v20, 'Approvato'), h(v10, 'Approvato')] } } };
  const r2 = mergeRecord(y(ours), y(again), y({ ...ours, doc: { status: 'approved', owner: 'Bruno' } }));
  const m2 = load(r2.text, { schema: FAILSAFE_SCHEMA });
  assert.deepEqual(m2.versions.map((x) => x.version), ['2.0', '1.0']);
  assert.deepEqual(m2.meta.cartiglio.history.map((x) => x.version), ['2.0', '1.0']);
});

test('the project history: versions, restores and work commits, newest first, with who', async () => {
  const { projectLog } = await import('../src/main/history.js');
  const { root, g, v, ctx, edit } = setup();
  await v.save(ctx({}), { note: 'prima' });                               // 0.1
  await edit('due\n');
  await v.save(ctx());                                                     // 0.2
  await v.restore(ctx(), '0.1');
  fs.writeFileSync(path.join(root, 'Altro.md'), 'x\n');
  g('add', '-A');
  g('commit', '-q', '-m', 'Lavoro: Altro.md');
  const git = createGit({ isTrusted: (r) => r === root });
  const log = await projectLog(root, { git, repo: root });
  assert.deepEqual(log.map((e) => `${e.kind} ${e.version || e.path}`), ['work Altro.md', 'restore 0.1', 'version 0.1']);
  assert.deepEqual(log[1].annulled, ['0.2']);
  assert.equal(log[1].author, 'Test');
  assert.equal(log[2].note, 'prima');
  assert.equal(log[2].current, true);
  assert.equal(log[2].author, 'Test');
  assert.match(log[2].at, /^2\d{3}-/);
  // without git: the records only
  const bare = await projectLog(root);
  assert.deepEqual(bare.map((e) => e.kind), ['restore', 'version']);
});
