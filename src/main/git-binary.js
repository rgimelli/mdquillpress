// Which git the app runs. No Electron here, so the tests can use it.
//
// The system's git when it is recent enough, otherwise the one bundled in the "with git" packages
// (dugite-native, in resources/git), otherwise none: the project window then says how to install it.
// Apps started from the desktop get a short PATH (on macOS: /usr/bin:/bin:/usr/sbin:/sbin), so the
// usual install locations are tried as well. On macOS /usr/bin/git is a stub that opens Apple's
// installer when the Command Line Tools are missing: it is used only when `xcode-select -p` says
// they are there.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const MIN_VERSION = '2.31.0';

/** "2.46.0" from "git version 2.46.0 (Apple Git-154)" or "git version 2.45.1.windows.1", or null. */
export function parseVersion(out) {
  const m = /git version (\d+)\.(\d+)(?:\.(\d+))?/.exec(String(out || ''));
  return m ? `${m[1]}.${m[2]}.${m[3] || 0}` : null;
}

/** Negative, zero or positive, like a comparator, on "major.minor.patch" strings. */
export function compareVersions(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

const run = (file, args, env) => new Promise((resolve) => {
  execFile(file, args, { timeout: 10_000, windowsHide: true, env: env ? { ...process.env, ...env } : process.env },
    (err, stdout) => resolve(err ? null : String(stdout)));
});

/** Candidate system executables, in order of preference, for the platform. */
export function systemCandidates({ platform = process.platform, env = process.env } = {}) {
  const exe = platform === 'win32' ? 'git.exe' : 'git';
  const dirs = String(env.PATH || env.Path || '').split(platform === 'win32' ? ';' : ':').filter(Boolean);
  const extra = platform === 'darwin' ? ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin', '/usr/bin']
    : platform === 'win32' ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs')]
      .filter(Boolean).map((d) => path.win32.join(d, 'Git', 'cmd'))
      : ['/usr/bin', '/usr/local/bin', '/bin'];
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  const seen = new Set();
  const list = [];
  // on macOS /usr/bin comes last, wherever PATH has it: there it is Apple's stub, checked apart
  const order = platform === 'darwin' ? [...extra.filter((d) => d !== '/usr/bin'), ...dirs.filter((d) => d !== '/usr/bin'), '/usr/bin']
    : [...extra, ...dirs];
  for (const d of order) {
    const p = join(d, exe);
    const key = platform === 'win32' ? p.toLowerCase() : p;
    if (!seen.has(key)) { seen.add(key); list.push(p); }
  }
  return list;
}

/** The environment the bundled git needs (same as dugite's setupEnvironment), for `dir` = resources/git. */
export function bundledEnv(dir, { platform = process.platform, arch = process.arch, pathEnv = process.env.PATH || '' } = {}) {
  if (platform === 'win32') {
    const sub = arch === 'arm64' ? 'clangarm64' : arch === 'x64' ? 'ucrt64' : 'mingw32';
    return {
      gitPath: path.win32.join(dir, 'cmd', 'git.exe'),
      env: { GIT_EXEC_PATH: path.win32.join(dir, sub, 'libexec', 'git-core'),
             PATH: `${path.win32.join(dir, sub, 'bin')};${path.win32.join(dir, sub, 'usr', 'bin')};${pathEnv}` },
    };
  }
  const env = { GIT_EXEC_PATH: path.posix.join(dir, 'libexec', 'git-core'), GIT_CONFIG_SYSTEM: path.posix.join(dir, 'etc', 'gitconfig'),
                GIT_TEMPLATE_DIR: path.posix.join(dir, 'share', 'git-core', 'templates') };
  if (platform === 'linux') Object.assign(env, { PREFIX: dir, GIT_SSL_CAINFO: path.posix.join(dir, 'ssl', 'cacert.pem') });
  return { gitPath: path.posix.join(dir, 'bin', 'git'), env };
}

/**
 * The git to run: {gitPath, env, version, source: 'system' | 'bundled'}, or
 * {gitPath: null, version: <too old system version or null>, source: null} when there is none.
 * @param {object} o
 * @param {string|null} o.bundledDir  resources/git of a "with git" package (null: none)
 */
export async function findGit({ bundledDir = null, platform = process.platform, arch = process.arch, env = process.env,
  exists = fs.existsSync, exec = run } = {}) {
  let tooOld = null;
  for (const p of systemCandidates({ platform, env })) {
    if (!exists(p)) continue;
    if (platform === 'darwin' && p === '/usr/bin/git' && (await exec('/usr/bin/xcode-select', ['-p'])) === null) continue;
    const version = parseVersion(await exec(p, ['--version']));
    if (!version) continue;
    if (compareVersions(version, MIN_VERSION) >= 0) return { gitPath: p, env: {}, version, source: 'system' };
    tooOld ??= version;
  }
  if (bundledDir) {
    const b = bundledEnv(bundledDir, { platform, arch, pathEnv: env.PATH || env.Path || '' });
    if (exists(b.gitPath)) {
      const version = parseVersion(await exec(b.gitPath, ['--version'], b.env));
      if (version) return { ...b, version, source: 'bundled' };
    }
  }
  return { gitPath: null, env: {}, version: tooOld, source: null };
}
