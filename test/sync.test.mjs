// Sharing a project: the repository of a project, its state, turning the history on.
// Runs with a temporary HOME, so the user's own git configuration plays no part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGit, blobHash } from '../src/main/git.js';
import { createSync, commitMessage, SyncError } from '../src/main/sync.js';
import { createProject } from '../src/main/project.js';
import { makeT } from '../src/shared/i18n.js';

let hasGit = true;
try { execFileSync('git', ['--version']); } catch { hasGit = false; }

const t = makeT('en');
const tmp = (name) => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `qp-sync-${name}-`)));

/** A HOME of its own for the test: `gitconfig` is the text of its ~/.gitconfig (none when omitted). */
function withHome(tt, gitconfig) {
  const home = tmp('home');
  if (gitconfig !== undefined) fs.writeFileSync(path.join(home, '.gitconfig'), gitconfig);
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME };
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  process.env.XDG_CONFIG_HOME = path.join(home, '.config');
  tt.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  return home;
}

function makeSync({ available = true } = {}) {
  const trusted = new Set();
  const git = createGit({ isTrusted: (r) => trusted.has(r) });
  const sync = createSync({ git, t, gitInfo: () => (available ? { gitPath: 'git', version: '2.46.0', source: 'system' } : null),
                            isTrusted: (r) => trusted.has(r), trust: (r) => trusted.add(r) });
  return { git, sync, trusted };
}

/** A project with two documents and a cache file that must not be committed. */
function makeProject(dir = tmp('prj')) {
  createProject(dir, { name: 'Test' });
  fs.mkdirSync(path.join(dir, 'Procedure'));
  fs.writeFileSync(path.join(dir, 'Procedure', 'PRC-001 Acquisti.md'), '# Acquisti\n');
  fs.writeFileSync(path.join(dir, 'index.md'), '# Home\r\n\r\nCRLF kept.\r\n');
  fs.mkdirSync(path.join(dir, '.mdquill', 'cache'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.mdquill', 'cache', 'index.json'), '{}');
  return dir;
}

const gitOut = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const ID = { name: 'Mario Rossi', email: 'rossi@example.com' };

test('commitMessage lists the files, sorted, up to the limit', () => {
  assert.equal(commitMessage(t, 'Title', []), 'Title');
  assert.equal(commitMessage(t, 'Title', ['b.md', 'a.md', 'a.md']), 'Title\n\n- a.md\n- b.md');
  const many = Array.from({ length: 5 }, (_, i) => `f${i}.md`);
  assert.equal(commitMessage(t, 'T', many, 3), 'T\n\n- f0.md\n- f1.md\n- f2.md\n… and 2 more files');
});

test('without git: not available, no repository', async () => {
  const { sync } = makeSync({ available: false });
  const st = await sync.state(makeProject());
  assert.equal(st.git.available, false);
  assert.equal(st.repo, null);
  await assert.rejects(sync.enable(makeProject(), ID), (e) => e instanceof SyncError && e.code === 'NO_GIT');
});

test('a project without a repository', { skip: !hasGit }, async (tt) => {
  withHome(tt);
  const { sync } = makeSync();
  const st = await sync.state(makeProject());
  assert.equal(st.git.available, true);
  assert.equal(st.repo, null);
});

test('enable: repository, trusted, files kept byte for byte, first commit lists the files', { skip: !hasGit }, async (tt) => {
  withHome(tt, '[core]\n\tautocrlf = true\n');   // as Git for Windows sets it: must not change the files
  const { sync, trusted } = makeSync();
  const root = makeProject();
  const st = await sync.enable(root, ID);
  assert.equal(st.repo.root, root);
  assert.equal(st.repo.parent, false);
  assert.ok(trusted.has(root));
  assert.equal(st.branch, 'main');
  assert.equal(st.committed, true);
  assert.deepEqual(st.changes, []);
  assert.deepEqual(st.identity, ID);
  assert.equal(fs.readFileSync(path.join(root, '.gitattributes'), 'utf8'), '* -text\n');

  const files = gitOut(root, 'ls-files').trim().split('\n');
  assert.ok(files.includes('index.md'));
  assert.ok(files.includes('.mdquill/project.yml'));
  assert.ok(!files.some((f) => f.startsWith('.mdquill/cache/')));
  // the stored blob is the file as it is on disk (CRLF included): the hashes of the versions hold
  assert.equal(gitOut(root, 'rev-parse', 'HEAD:index.md').trim(), blobHash(fs.readFileSync(path.join(root, 'index.md'))));

  const msg = gitOut(root, 'log', '-1', '--format=%B').trim();
  assert.match(msg, /^Project created with mdQuillPress\n\n/);
  assert.match(msg, /- Procedure\/PRC-001 Acquisti\.md/);
  assert.equal(gitOut(root, 'log', '-1', '--format=%an <%ae>').trim(), 'Mario Rossi <rossi@example.com>');

  fs.writeFileSync(path.join(root, 'index.md'), '# Changed\n');
  fs.writeFileSync(path.join(root, 'new.md'), '# New\n');
  const after = await sync.state(root);
  assert.deepEqual(after.changes.map((c) => [c.path, c.kind]).sort(), [['index.md', 'modified'], ['new.md', 'untracked']]);
});

test('enable without an identity: refused when the global one is incomplete, nothing created', { skip: !hasGit }, async (tt) => {
  withHome(tt, '[user]\n\tname = Solo Nome\n');
  const { sync } = makeSync();
  const root = makeProject();
  const id = await sync.identityFor();
  assert.equal(id.complete, false);
  assert.equal(id.suggested, 'Solo Nome');
  await assert.rejects(sync.enable(root), (e) => e.code === 'NEEDS_IDENTITY');
  assert.equal(fs.existsSync(path.join(root, '.git')), false);
});

test('enable with the global identity: nothing written in the repository', { skip: !hasGit }, async (tt) => {
  withHome(tt, '[user]\n\tname = Globale\n\temail = g@example.com\n');
  const { sync } = makeSync();
  const root = makeProject();
  const st = await sync.enable(root);
  assert.deepEqual(st.identity, { name: 'Globale', email: 'g@example.com' });
  assert.throws(() => gitOut(root, 'config', '--local', '--get', 'user.name'));
});

test('a project inside a larger repository: that repository, changes relative to the project', { skip: !hasGit }, async (tt) => {
  withHome(tt, '[user]\n\tname = X\n\temail = x@example.com\n');
  const outer = tmp('outer');
  gitOut(outer, 'init', '-q');
  fs.writeFileSync(path.join(outer, 'outside.txt'), 'x');
  const root = makeProject(path.join(outer, 'docs'));
  fs.mkdirSync(root, { recursive: true });
  const { sync, trusted } = makeSync();
  await assert.rejects(sync.enable(root, ID), (e) => e.code === 'EXISTS');

  let st = await sync.state(root);
  assert.deepEqual(st.repo, { root: outer, parent: true, trusted: false });
  assert.equal(st.changes, undefined);
  trusted.add(outer);
  st = await sync.state(root);
  assert.equal(st.committed, false);
  assert.ok(st.changes.some((c) => c.path === 'index.md'));
  assert.ok(!st.changes.some((c) => c.path.includes('outside')));
});

test('a project opened through a link is the repository itself, not a folder of it', { skip: !hasGit || process.platform === 'win32' }, async (tt) => {
  withHome(tt);
  const { sync } = makeSync();
  const root = makeProject();
  await sync.enable(root, ID);
  const link = path.join(tmp('link'), 'prj');
  fs.symlinkSync(root, link);
  const st = await sync.state(link);
  assert.equal(st.repo.parent, false);
  assert.deepEqual(st.changes, []);
});
