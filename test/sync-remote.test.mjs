// Sharing a project, phase 2: a shared repository in a folder, two people synchronizing, conflicts.
// Runs with a temporary HOME, so the user's own git configuration plays no part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dump, load, FAILSAFE_SCHEMA } from 'js-yaml';
import { createGit, checkUrl, isLocalUrl } from '../src/main/git.js';
import { createSync, bareName, cloneName } from '../src/main/sync.js';
import { mergeRecord, conflictBlocks, joinBlocks, isText } from '../src/main/sync-merge.js';
import { createProject, readProject } from '../src/main/project.js';
import { makeT } from '../src/shared/i18n.js';

let hasGit = true;
try { execFileSync('git', ['--version']); } catch { hasGit = false; }
const skip = !hasGit;

const t = makeT('en');
const tmp = (name) => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `qp-share-${name}-`)));
const gitOut = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

function withHome(tt) {
  const home = tmp('home');
  fs.writeFileSync(path.join(home, '.gitconfig'), '[user]\n\tname = Nobody\n\temail = nobody@example.com\n');
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME };
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  process.env.XDG_CONFIG_HOME = path.join(home, '.config');
  tt.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  return home;
}

/** One person: a git service and a sync service of their own (trust is per computer). */
function person(gitOverrides = {}) {
  const trusted = new Set();
  const git = createGit({ isTrusted: (r) => trusted.has(r) });
  Object.assign(git, gitOverrides);
  const sync = createSync({ git, t, gitInfo: () => ({ gitPath: 'git', version: '2.46.0', source: 'system' }),
                            isTrusted: (r) => trusted.has(r), trust: (r) => trusted.add(r) });
  return { git, sync, trusted };
}

/** Anna makes the project and a shared repository; Bruno opens it from there. */
async function team(tt) {
  withHome(tt);
  const anna = person();
  const bruno = person();
  const a = tmp('anna');
  createProject(a, { name: 'Shared' });
  write(path.join(a, 'Procedure', 'PRC-001 Acquisti.md'), '# Acquisti\n\nUno.\n\nDue.\n\nTre.\n');
  write(path.join(a, 'index.md'), '# Home\n');
  await anna.sync.enable(a, { name: 'Anna', email: 'anna@example.com' });
  const shared = tmp('nas');
  const created = await anna.sync.createShared(a, shared);
  const parent = tmp('bruno');
  const { root: b, project } = await bruno.sync.clone(created.path, parent);
  assert.equal(project, true);
  await bruno.git.setIdentity(b, { name: 'Bruno', email: 'bruno@example.com' });
  return { anna, bruno, a, b, bare: created.path };
}

// ------------------------------------------------------------------ pure parts

test('checkUrl: folders and server addresses, nothing that runs a program', () => {
  for (const ok of ['https://git.example.com/team/p.git', 'ssh://git@host/p.git', 'git@github.com:team/p.git', 'file:///srv/p.git',
    '/Volumes/NAS/p.git', 'C:\\Shared\\p.git', '\\\\nas\\share\\p.git']) assert.equal(checkUrl(ok), ok);
  for (const bad of ['', 'ext::sh -c touch% /tmp/x', '--upload-pack=touch /tmp/x', 'relative/p.git', 'fd::17', 'https://x/\ny'])
    assert.throws(() => checkUrl(bad), (e) => e.code === 'BAD_URL', bad);
  assert.equal(isLocalUrl('/srv/p.git'), true);
  assert.equal(isLocalUrl('\\\\nas\\share\\p.git'), true);
  assert.equal(isLocalUrl('git@github.com:team/p.git'), false);
});

test('names of a shared repository and of a clone', () => {
  assert.equal(bareName('/x/Manuale Qualità'), 'Manuale-Qualita.git');
  assert.equal(cloneName('/Volumes/NAS/Manuale-Qualita.git'), 'Manuale-Qualita');
  assert.equal(cloneName('git@github.com:team/manuale.git'), 'manuale');
  assert.equal(cloneName('\\\\nas\\share\\p.git\\'), 'p');
});

test('conflict blocks: read, put together, malformed', () => {
  const text = 'a\n<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> origin/main\nb\n';
  const blocks = conflictBlocks(text);
  assert.deepEqual(blocks, [{ text: 'a\n' }, { ours: 'mine\n', theirs: 'theirs\n' }, { text: 'b\n' }]);
  assert.equal(joinBlocks(blocks, ['ours']), 'a\nmine\nb\n');
  assert.equal(joinBlocks(blocks, ['theirs']), 'a\ntheirs\nb\n');
  assert.equal(joinBlocks(blocks, ['both']), 'a\nmine\ntheirs\nb\n');
  assert.throws(() => joinBlocks(blocks, []));
  assert.equal(conflictBlocks('<<<<<<< HEAD\nno end\n'), null);
  assert.equal(conflictBlocks('no conflict\n'), null);
  assert.equal(isText(Buffer.from('ciao è')), true);
  assert.equal(isText(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1])), false);
});

const y = (v) => dump(v, { schema: FAILSAFE_SCHEMA, lineWidth: -1 });
const rec = (versions, history, extra = {}) => ({
  id: 'abcdefabcdef', path: 'a.md', hash: 'h0', doc: { status: versions[0]?.status || 'draft', ...extra.doc },
  meta: { title: 'A', ...extra.meta, cartiglio: { version: history[0]?.version || '', date: history[0]?.date || '', history } },
  versions,
});

test('records merge by structure: versions of both sides, newest first, state from the newest', () => {
  const v10 = { version: '1.0', date: '2026-11-01', status: 'approved', blob: 'b10' };
  const h10 = { version: '1.0', date: '2026-11-01', status: 'approved' };
  const base = rec([v10], [h10]);
  const ours = rec([{ version: '1.1', date: '2026-12-01', status: 'draft', blob: 'b11' }, v10],
    [{ version: '1.1', date: '2026-12-01', status: 'draft' }, h10], { meta: { title: 'A (ours)' } });
  ours.hash = 'h-ours';
  const theirs = rec([{ version: '2.0', date: '2026-12-02', status: 'review', blob: 'b20' }, v10],
    [{ version: '2.0', date: '2026-12-02', status: 'review' }, h10], { doc: { owner: 'Bruno' } });
  const r = mergeRecord(y(base), y(ours), y(theirs));
  assert.deepEqual(r.conflicts, []);
  const m = load(r.text, { schema: FAILSAFE_SCHEMA });
  assert.deepEqual(m.versions.map((v) => v.version), ['2.0', '1.1', '1.0']);
  assert.deepEqual(m.meta.cartiglio.history.map((v) => v.version), ['2.0', '1.1', '1.0']);
  assert.equal(m.meta.cartiglio.version, '2.0');
  assert.equal(m.doc.status, 'review');
  assert.equal(m.doc.owner, 'Bruno');            // changed by one side only
  assert.equal(m.meta.title, 'A (ours)');
  assert.equal(m.hash, 'h-ours');
});

test('records: a field changed differently on both sides is left to the user', () => {
  const base = rec([], [], { meta: { title: 'A' } });
  const r = mergeRecord(y(base), y(rec([], [], { meta: { title: 'B' } })), y(rec([], [], { meta: { title: 'C' } })));
  assert.equal(r.text, null);
  assert.deepEqual(r.conflicts, ['meta.title']);
  assert.equal(mergeRecord(y(base), null, y(base)).text, null);
  assert.equal(mergeRecord(y(base), 'a: [', y(base)).text, null);
});

// ------------------------------------------------------------------ two people, one shared folder

test('create a shared repository, open it elsewhere, synchronize both ways', { skip }, async (tt) => {
  const { anna, bruno, a, b, bare } = await team(tt);
  assert.equal(path.basename(bare), `${path.basename(a)}.git`);
  assert.equal(readProject(a).syncRemote, bare);
  let st = await anna.sync.state(a);
  assert.equal(st.remote, bare);
  assert.equal(st.upstream, 'origin/main');
  assert.equal(st.ahead, 0);
  assert.ok(st.lastSync);
  assert.equal(read(b, 'index.md'), '# Home\n');

  write(path.join(b, 'nuovo.md'), '# Nuovo\n');
  let r = await bruno.sync.synchronize(b);
  assert.deepEqual(r.conflicts, []);
  assert.match(gitOut(b, 'log', '-2', '--format=%B'), /Work in progress\n\n- nuovo\.md/);

  write(path.join(a, 'index.md'), '# Home di Anna\n');
  r = await anna.sync.synchronize(a);
  assert.deepEqual(r.conflicts, []);
  assert.equal(read(a, 'nuovo.md'), '# Nuovo\n');
  r = await bruno.sync.synchronize(b);
  assert.equal(read(b, 'index.md'), '# Home di Anna\n');
  st = await bruno.sync.state(b);
  assert.deepEqual([st.ahead, st.behind, st.changes.length], [0, 0, 0]);
  assert.equal(gitOut(a, 'rev-parse', 'HEAD').trim() === gitOut(b, 'rev-parse', 'HEAD').trim()
    || gitOut(b, 'merge-base', '--is-ancestor', gitOut(a, 'rev-parse', 'HEAD').trim(), 'HEAD') === '', true);
});

test('the periodic check fetches without touching the files', { skip }, async (tt) => {
  const { anna, bruno, a, b } = await team(tt);
  write(path.join(a, 'index.md'), '# Changed\n');
  await anna.sync.synchronize(a);
  assert.equal(await bruno.sync.fetchQuietly(b), true);
  const st = await bruno.sync.state(b);
  assert.equal(st.behind, 1);
  assert.equal(read(b, 'index.md'), '# Home\n');
  assert.ok(st.lastFetch);
});

test('a conflict on a document: resolved block by block, then sent', { skip }, async (tt) => {
  const { anna, bruno, a, b } = await team(tt);
  const doc = path.join('Procedure', 'PRC-001 Acquisti.md');
  write(path.join(a, doc), '# Acquisti\n\nUno di Anna.\n\nDue.\n\nTre.\n');
  await anna.sync.synchronize(a);
  write(path.join(b, doc), '# Acquisti\n\nUno di Bruno.\n\nDue.\n\nTre.\n');
  const r = await bruno.sync.synchronize(b);
  assert.deepEqual(r.conflicts.map((c) => c.path), ['Procedure/PRC-001 Acquisti.md']);
  let st = await bruno.sync.state(b);
  assert.equal(st.merging, true);
  await assert.rejects(bruno.sync.synchronize(b), (e) => e.code === 'MERGING');
  await assert.rejects(bruno.sync.finish(b), (e) => e.code === 'UNRESOLVED');

  const f = await bruno.sync.conflictFile(b, 'Procedure/PRC-001 Acquisti.md');
  assert.equal(f.kind, 'text');
  const blocks = f.blocks;
  assert.deepEqual(blocks.filter((x) => 'ours' in x), [{ ours: 'Uno di Bruno.\n', theirs: 'Uno di Anna.\n' }]);
  await bruno.sync.resolveFile(b, f.path, { choices: ['both'] });
  const done = await bruno.sync.finish(b);
  assert.deepEqual(done.conflicts, []);
  st = done.state;
  assert.equal(st.merging, false);
  assert.equal(st.ahead, 0);
  await anna.sync.synchronize(a);
  assert.equal(read(a, doc), '# Acquisti\n\nUno di Bruno.\nUno di Anna.\n\nDue.\n\nTre.\n');
});

test('a conflict given up: back to the work as it was, kept in the local commit', { skip }, async (tt) => {
  const { anna, bruno, a, b } = await team(tt);
  write(path.join(a, 'index.md'), '# Anna\n');
  await anna.sync.synchronize(a);
  write(path.join(b, 'index.md'), '# Bruno\n');
  await bruno.sync.synchronize(b);
  const st = await bruno.sync.abort(b);
  assert.equal(st.merging, false);
  assert.equal(read(b, 'index.md'), '# Bruno\n');
  assert.equal(st.ahead, 1);
  assert.equal(st.behind, 1);
  assert.deepEqual(st.changes, []);
});

test('binary and deleted files: one side or the other', { skip }, async (tt) => {
  const { anna, bruno, a, b } = await team(tt);
  write(path.join(a, 'img.png'), Buffer.from([0x89, 0x50, 0, 1]));
  await anna.sync.synchronize(a);
  await bruno.sync.synchronize(b);
  fs.writeFileSync(path.join(a, 'img.png'), Buffer.from([0x89, 0x50, 0, 2]));
  fs.rmSync(path.join(a, 'index.md'));
  await anna.sync.synchronize(a);
  fs.writeFileSync(path.join(b, 'img.png'), Buffer.from([0x89, 0x50, 0, 3]));
  write(path.join(b, 'index.md'), '# Bruno\n');
  const r = await bruno.sync.synchronize(b);
  assert.deepEqual(r.conflicts.map((c) => c.path).sort(), ['img.png', 'index.md']);
  const img = await bruno.sync.conflictFile(b, 'img.png');
  assert.equal(img.kind, 'binary');
  const del = await bruno.sync.conflictFile(b, 'index.md');
  assert.deepEqual([del.kind, del.ours, del.theirs], ['deleted', true, false]);
  await bruno.sync.resolveFile(b, 'img.png', 'theirs');
  await bruno.sync.resolveFile(b, 'index.md', 'theirs');     // their side deleted it
  await bruno.sync.finish(b);
  assert.deepEqual([...fs.readFileSync(path.join(b, 'img.png'))], [0x89, 0x50, 0, 2]);
  assert.equal(fs.existsSync(path.join(b, 'index.md')), false);
});

test('versions saved in parallel on the same document: records merged by themselves', { skip }, async (tt) => {
  const { anna, bruno, a, b } = await team(tt);
  const id = 'abcdefabcdef';
  const file = path.join('.mdquill', 'meta', `${id}.yml`);
  const v10 = { version: '1.0', date: '2026-11-01', status: 'approved', blob: 'b10' };
  write(path.join(a, file), y(rec([v10], [{ version: '1.0', date: '2026-11-01', status: 'approved' }])));
  await anna.sync.synchronize(a);
  await bruno.sync.synchronize(b);
  write(path.join(a, file), y(rec([{ version: '1.1', date: '2026-12-01', status: 'draft', blob: 'x' }, v10],
    [{ version: '1.1', date: '2026-12-01', status: 'draft' }, { version: '1.0', date: '2026-11-01', status: 'approved' }])));
  await anna.sync.synchronize(a);
  write(path.join(b, file), y(rec([{ version: '1.0', date: '2026-12-02', status: 'obsolete', blob: 'b10' }, v10],
    [{ version: '1.0', date: '2026-12-02', status: 'obsolete' }, { version: '1.0', date: '2026-11-01', status: 'approved' }])));
  const r = await bruno.sync.synchronize(b);
  assert.deepEqual(r.conflicts, []);
  const merged = read(b, file);
  assert.match(merged, /version: '?1\.1'?[\s\S]*status: obsolete[\s\S]*status: approved/);
  assert.equal((await bruno.sync.state(b)).ahead, 0);
});

test('a document renamed on one side and changed on the other', { skip }, async (tt) => {
  const { anna, bruno, a, b } = await team(tt);
  fs.renameSync(path.join(a, 'Procedure', 'PRC-001 Acquisti.md'), path.join(a, 'Procedure', 'PRC-001 Acquisti e fornitori.md'));
  await anna.sync.synchronize(a);
  write(path.join(b, 'Procedure', 'PRC-001 Acquisti.md'), '# Acquisti\n\nUno.\n\nDue.\n\nTre di Bruno.\n');
  const r = await bruno.sync.synchronize(b);
  assert.deepEqual(r.conflicts, []);
  assert.equal(fs.existsSync(path.join(b, 'Procedure', 'PRC-001 Acquisti.md')), false);
  assert.match(read(b, 'Procedure', 'PRC-001 Acquisti e fornitori.md'), /Tre di Bruno/);
});

test('a push refused because the remote moved on meanwhile is tried again', { skip }, async (tt) => {
  const { anna, bruno, a, b } = await team(tt);
  let first = true;
  const realPush = bruno.git.push.bind(bruno.git);
  bruno.git.push = async (root, branch) => {
    if (first) {   // Anna sends just before Bruno
      first = false;
      write(path.join(a, 'anna.md'), '# A\n');
      await anna.sync.synchronize(a);
    }
    return realPush(root, branch);
  };
  write(path.join(b, 'bruno.md'), '# B\n');
  const r = await bruno.sync.synchronize(b);
  assert.deepEqual(r.conflicts, []);
  assert.equal(r.state.ahead, 0);
  assert.ok(fs.existsSync(path.join(b, 'anna.md')));
});

test('closing: a conflict is given up and noted for the next opening', { skip }, async (tt) => {
  const { anna, bruno, a, b } = await team(tt);
  write(path.join(a, 'index.md'), '# Anna\n');
  await anna.sync.synchronize(a);
  write(path.join(b, 'index.md'), '# Bruno\n');
  assert.deepEqual(await bruno.sync.closeSync(b), { conflict: true });
  const st = await bruno.sync.state(b);
  assert.equal(st.merging, false);
  assert.equal(st.notice, 'closeConflict');
  assert.equal(read(b, 'index.md'), '# Bruno\n');
  bruno.sync.dismissNotice(b);
  assert.equal((await bruno.sync.state(b)).notice, null);
  write(path.join(a, 'other.md'), '# x\n');
  assert.deepEqual(await anna.sync.closeSync(a), { synced: true });
});

test('linking to a shared repository of another project is refused and undone', { skip }, async (tt) => {
  const { anna, a } = await team(tt);
  const other = tmp('other');
  createProject(other, { name: 'Other' });
  await anna.sync.enable(other, { name: 'Anna', email: 'anna@example.com' });
  await assert.rejects(anna.sync.connect(other, (await anna.sync.state(a)).remote), (e) => e.code === 'UNRELATED');
  assert.equal((await anna.sync.state(other)).remote, null);
});

test('one operation at a time on a repository', { skip }, async (tt) => {
  const { anna, a } = await team(tt);
  // both start together: whichever takes the repository first runs, the other gets BUSY
  const both = Promise.allSettled([anna.sync.synchronize(a), anna.sync.synchronize(a)]);
  assert.equal(await anna.sync.fetchQuietly(a), false);
  const r = await both;
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1, JSON.stringify(r));
  assert.equal(r.find((x) => x.status === 'rejected')?.reason?.code, 'BUSY');
});

test('a shared repository cannot run its own programs here', { skip: skip || process.platform === 'win32' }, async (tt) => {
  const { anna, a, bare } = await team(tt);
  const mark = path.join(tmp('mark'), 'ran');
  for (const hook of ['pre-receive', 'update', 'post-receive', 'post-update', 'reference-transaction'])
    fs.writeFileSync(path.join(bare, 'hooks', hook), `#!/bin/sh\necho ${hook} >> '${mark}'\n`, { mode: 0o755 });
  fs.appendFileSync(path.join(bare, 'config'), `[core]\n\tfsmonitor = echo fsmonitor >> '${mark}'\n`);
  // and the project's own repository asks for an SSH command and a credential helper
  fs.appendFileSync(path.join(a, '.git', 'config'), `[core]\n\tsshCommand = echo ssh >> '${mark}'; false\n[credential]\n\thelper = !echo cred >> '${mark}'\n`);
  write(path.join(a, 'x.md'), '# x\n');
  await anna.sync.synchronize(a);
  assert.equal(fs.existsSync(mark), false, fs.existsSync(mark) ? read(mark) : '');
  await anna.git.setRemote(a, 'ssh://nobody@127.0.0.1:1/nothing.git');
  await assert.rejects(anna.git.fetch(a));
  assert.equal(fs.existsSync(mark), false, fs.existsSync(mark) ? read(mark) : '');
});

test('clone: only a project of the app; an empty repository or other files are refused, nothing left', { skip }, async (tt) => {
  withHome(tt);
  const p = person();
  // a repository with files, but no project
  const plain = tmp('plain');
  gitOut(plain, 'init', '-q', '-b', 'main');
  write(path.join(plain, 'readme.md'), '# Not a project\n');
  gitOut(plain, 'add', '-A');
  gitOut(plain, '-c', 'user.name=X', '-c', 'user.email=x@example.com', 'commit', '-qm', 'files');
  const parent = tmp('dest');
  await assert.rejects(p.sync.clone(plain, parent, 'copy'), (e) => e.code === 'NOT_PROJECT');
  assert.deepEqual(fs.readdirSync(parent), [], 'nothing left behind');
  // an empty shared repository
  const empty = path.join(tmp('nas'), 'empty.git');
  gitOut(path.dirname(empty), 'init', '--bare', '-q', '-b', 'main', empty);
  await assert.rejects(p.sync.clone(empty, parent, 'copy'), (e) => e.code === 'EMPTY_REPO');
  assert.deepEqual(fs.readdirSync(parent), []);
  // an empty destination folder is fine
  fs.mkdirSync(path.join(parent, 'copy'));
  await assert.rejects(p.sync.clone(plain, parent, 'copy'), (e) => e.code === 'NOT_PROJECT');
  assert.deepEqual(fs.readdirSync(parent), ['copy'], 'the folder that was there stays');

  // linking a project to that repository with files: refused, the link as it was
  const a = tmp('proj');
  createProject(a, { name: 'Mine' });
  await p.sync.enable(a, { name: 'Anna', email: 'anna@example.com' });
  await assert.rejects(p.sync.connect(a, plain), (e) => e.code === 'UNRELATED');
  assert.equal((await p.sync.state(a)).remote, null);
});
