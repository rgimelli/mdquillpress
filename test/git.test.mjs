// Git service on a temporary repository. Skipped where git is not installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGit, blobHash } from '../src/main/git.js';

const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
              GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' });

let hasGit = true;
try { execFileSync('git', ['--version']); } catch { hasGit = false; }

/** A repository with two commits of doc.md and an untracked folder outside it. */
function makeRepo() {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qp-git-test-')));
  const root = path.join(base, 'repo');
  fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
  git(root, 'init', '-q');
  fs.writeFileSync(path.join(root, 'sub', 'doc.md'), '# One\n');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'first');
  fs.writeFileSync(path.join(root, 'sub', 'doc.md'), '# One\n\nTwo.\n');
  git(root, 'commit', '-q', '-am', 'second');
  return { base, root };
}

/** Makes the repository run a "spy" through core.fsmonitor: it writes `marker` when git calls it. */
function plantSpy(root) {
  const marker = path.join(root, '..', 'spy-ran');
  const script = path.join(root, '..', 'spy.js');
  fs.writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran');\n`);
  const cmd = `"${process.execPath.split(path.sep).join('/')}" "${script.split(path.sep).join('/')}"`;
  git(root, 'config', 'core.fsmonitor', cmd);
  return marker;
}

test('blobHash matches git hash-object', { skip: !hasGit }, () => {
  const { root } = makeRepo();
  const file = path.join(root, 'sub', 'doc.md');
  assert.equal(blobHash(fs.readFileSync(file)), git(root, 'hash-object', '--no-filters', file).trim());
  assert.equal(blobHash(''), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
});

test('available() gives the version', { skip: !hasGit }, async () => {
  assert.match(await createGit().available(), /^\d+\.\d+/);
});

test('available() is null without git', async () => {
  assert.equal(await createGit({ gitPath: 'no-such-git-binary-qp' }).available(), null);
});

test('repoRoot finds the repository from a file or a folder, without trust', { skip: !hasGit }, async () => {
  const { base, root } = makeRepo();
  const g = createGit();
  assert.equal(await g.repoRoot(path.join(root, 'sub', 'doc.md')), root);
  assert.equal(await g.repoRoot(path.join(root, 'sub')), root);
  assert.equal(await g.repoRoot(path.join(root, 'sub', 'not-yet.md')), root);
  assert.equal(await g.repoRoot(base), null);
});

test('untrusted repositories refuse every other command', { skip: !hasGit }, async () => {
  const { root } = makeRepo();
  const g = createGit({ isTrusted: () => false });
  const sha = blobHash(fs.readFileSync(path.join(root, 'sub', 'doc.md')));
  await assert.rejects(g.readBlob(root, sha), { code: 'UNTRUSTED' });
  await assert.rejects(g.fileLog(root, 'sub/doc.md'), { code: 'UNTRUSTED' });
});

test('trusted repositories: blob contents and file history', { skip: !hasGit }, async () => {
  const { root } = makeRepo();
  const g = createGit({ isTrusted: (r) => r === root });
  const first = blobHash('# One\n');
  assert.equal((await g.readBlob(root, first)).toString('utf8'), '# One\n');
  const log = await g.fileLog(root, path.join('sub', 'doc.md'));
  assert.deepEqual(log.map((c) => c.subject), ['second', 'first']);
  assert.match(log[0].commit, /^[0-9a-f]{40}$/);
  assert.equal(log[0].author, 'Test');
  await assert.rejects(g.readBlob(root, 'not-a-sha'), { code: 'FAILED' });
  await assert.rejects(g.readBlob(root, '0'.repeat(40)), { code: 'FAILED' });
});

test('a repository cannot run its own programs through the service', { skip: !hasGit }, async (t) => {
  const { root } = makeRepo();
  const marker = plantSpy(root);
  // control: plain git does run the spy, so the test can see it
  try { git(root, 'status'); } catch { /* the spy is not a real fsmonitor: git may complain */ }
  if (!fs.existsSync(marker)) { t.skip('git does not call core.fsmonitor here'); return; }
  fs.rmSync(marker);

  // the option the service adds to every command stops it even for git status
  try { execFileSync('git', ['-c', 'core.fsmonitor=false', 'status'], { cwd: root, env, stdio: 'ignore' }); } catch { /* ignore */ }
  assert.equal(fs.existsSync(marker), false, 'core.fsmonitor=false did not stop the spy');

  const g = createGit({ isTrusted: () => true });
  await g.repoRoot(path.join(root, 'sub', 'doc.md'));
  await g.readBlob(root, blobHash('# One\n'));
  await g.fileLog(root, 'sub/doc.md');
  assert.equal(fs.existsSync(marker), false);
});

test('GIT_DIR in the environment does not redirect the service', { skip: !hasGit }, async () => {
  const { root } = makeRepo();
  const other = makeRepo();
  const saved = process.env.GIT_DIR;
  process.env.GIT_DIR = path.join(other.root, '.git');
  try {
    assert.equal(await createGit().repoRoot(path.join(root, 'sub')), root);
  } finally {
    if (saved === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = saved;
  }
});
