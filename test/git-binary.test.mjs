// Which git the app runs: system git when recent enough, else the bundled one, else none.
// Uses fake file systems and commands, so it runs the same on every platform.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVersion, compareVersions, systemCandidates, bundledEnv, findGit, MIN_VERSION } from '../src/main/git-binary.js';

test('parseVersion reads the usual outputs', () => {
  assert.equal(parseVersion('git version 2.46.0\n'), '2.46.0');
  assert.equal(parseVersion('git version 2.39.5 (Apple Git-154)'), '2.39.5');
  assert.equal(parseVersion('git version 2.45.1.windows.1'), '2.45.1');
  assert.equal(parseVersion('git version 2.30'), '2.30.0');
  assert.equal(parseVersion('nope'), null);
  assert.equal(parseVersion(null), null);
});

test('compareVersions', () => {
  assert.ok(compareVersions('2.46.0', MIN_VERSION) > 0);
  assert.ok(compareVersions('2.30.9', MIN_VERSION) < 0);
  assert.equal(compareVersions('2.31.0', MIN_VERSION), 0);
  assert.ok(compareVersions('10.0.0', '9.99.99') > 0);
});

test('candidates: usual install places, PATH, the macOS stub last', () => {
  const mac = systemCandidates({ platform: 'darwin', env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin' } });
  assert.deepEqual(mac.slice(0, 2), ['/opt/homebrew/bin/git', '/usr/local/bin/git']);
  assert.equal(mac.at(-1), '/usr/bin/git');
  assert.ok(mac.includes('/bin/git'));
  const win = systemCandidates({ platform: 'win32', env: { Path: 'C:\\Windows;C:\\Tools', ProgramFiles: 'C:\\Program Files' } });
  assert.equal(win[0], 'C:\\Program Files\\Git\\cmd\\git.exe');
  assert.ok(win.includes('C:\\Tools\\git.exe'));
  const linux = systemCandidates({ platform: 'linux', env: { PATH: '/home/u/bin:/usr/bin' } });
  assert.equal(new Set(linux).size, linux.length);
  assert.ok(linux.includes('/home/u/bin/git'));
});

test('bundled git: executable and environment per platform', () => {
  const w = bundledEnv('C:\\App\\resources\\git', { platform: 'win32', arch: 'x64', pathEnv: 'C:\\Windows' });
  assert.equal(w.gitPath, 'C:\\App\\resources\\git\\cmd\\git.exe');
  assert.equal(w.env.GIT_EXEC_PATH, 'C:\\App\\resources\\git\\ucrt64\\libexec\\git-core');
  assert.match(w.env.PATH, /ucrt64\\bin;.*;C:\\Windows$/);
  assert.match(bundledEnv('C:\\g', { platform: 'win32', arch: 'arm64' }).env.GIT_EXEC_PATH, /clangarm64/);
  const m = bundledEnv('/App/Resources/git', { platform: 'darwin' });
  assert.equal(m.gitPath, '/App/Resources/git/bin/git');
  assert.equal(m.env.GIT_TEMPLATE_DIR, '/App/Resources/git/share/git-core/templates');
  assert.equal(m.env.PREFIX, undefined);
  const l = bundledEnv('/opt/app/git', { platform: 'linux' });
  assert.equal(l.env.PREFIX, '/opt/app/git');
  assert.equal(l.env.GIT_SSL_CAINFO, '/opt/app/git/ssl/cacert.pem');
});

/** A fake machine: `files` that exist, `versions` printed by each executable, whether the CLT are there. */
function machine({ files = [], versions = {}, clt = true }) {
  const calls = [];
  return {
    calls,
    exists: (p) => files.includes(p),
    exec: async (file, args) => {
      calls.push(file);
      if (file === '/usr/bin/xcode-select') return clt ? '/Library/Developer/CommandLineTools\n' : null;
      return versions[file] ? `git version ${versions[file]}\n` : null;
    },
  };
}

test('findGit: the first recent system git', async () => {
  const m = machine({ files: ['/opt/homebrew/bin/git', '/usr/bin/git'], versions: { '/opt/homebrew/bin/git': '2.47.1', '/usr/bin/git': '2.39.5' } });
  const g = await findGit({ platform: 'darwin', env: { PATH: '/usr/bin' }, bundledDir: '/B', ...m });
  assert.deepEqual(g, { gitPath: '/opt/homebrew/bin/git', env: {}, version: '2.47.1', source: 'system' });
});

test('findGit: on macOS the /usr/bin stub is not run without the Command Line Tools', async () => {
  const m = machine({ files: ['/usr/bin/git'], versions: { '/usr/bin/git': '2.39.5' }, clt: false });
  const g = await findGit({ platform: 'darwin', env: { PATH: '/usr/bin' }, ...m });
  assert.equal(g.gitPath, null);
  assert.ok(!m.calls.includes('/usr/bin/git'));
});

test('findGit: a system git too old gives way to the bundled one', async () => {
  const m = machine({ files: ['/usr/bin/git', '/B/bin/git'], versions: { '/usr/bin/git': '2.25.1', '/B/bin/git': '2.56.1' } });
  const g = await findGit({ platform: 'linux', env: { PATH: '/usr/bin' }, bundledDir: '/B', ...m });
  assert.equal(g.source, 'bundled');
  assert.equal(g.gitPath, '/B/bin/git');
  assert.equal(g.version, '2.56.1');
  assert.equal(g.env.PREFIX, '/B');
});

test('findGit: none, with the version of a git too old', async () => {
  const m = machine({ files: ['/usr/bin/git'], versions: { '/usr/bin/git': '2.25.1' } });
  assert.deepEqual(await findGit({ platform: 'linux', env: { PATH: '/usr/bin' }, bundledDir: null, ...m }),
    { gitPath: null, env: {}, version: '2.25.1', source: null });
  assert.deepEqual(await findGit({ platform: 'win32', env: {}, bundledDir: 'C:\\B', ...machine({}) }),
    { gitPath: null, env: {}, version: null, source: null });
});
