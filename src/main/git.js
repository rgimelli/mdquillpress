// Git, for the main process only (nothing here is exposed to the renderer).
//
// A repository can make git run programs of its choosing: core.fsmonitor, hooks, clean/smudge
// filters, external diff... A folder that came from somebody else could use them to run code as
// soon as git looks at it. So:
//   - every command runs with options that switch those programs off, without a shell, with no
//     terminal prompts and with GIT_* variables of the environment removed;
//   - only commands that need no trust (the git version, the repository root) run in a folder the
//     user has not marked as trusted; everything else is refused with error code UNTRUSTED;
//   - hashing a file does not run git at all (blobHash).
// Files are kept byte for byte on every system (no line ending conversion), so the blob hashes
// stored in the versions are the same on macOS, Windows and Linux.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Git's object id of a file's bytes (SHA-1 object format), the same as `git hash-object --no-filters`. */
export function blobHash(bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  return crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

export class GitError extends Error {
  constructor(message, code, stderr = '') {
    super(message);
    this.code = code;          // UNTRUSTED | NOT_FOUND | FAILED | TIMEOUT | BAD_URL | REJECTED | UNRELATED, and for a
    this.stderr = stderr;      // remote: AUTH | FORBIDDEN | MISSING | HOST | NETWORK | HOST_KEY | SSH_AUTH (see netError)
  }
}

function cleanEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^GIT_/i.test(k)) env[k] = v;
  return { ...env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', LC_ALL: 'C' };
}

/**
 * A remote's address as the user may give it: https://, ssh://, user@host:path, file:// or the path
 * of a folder (absolute; on Windows also \\server\share). Anything else (ext::, an option, a
 * relative path) is refused with code BAD_URL. Returns the address to give git.
 */
export function checkUrl(url) {
  const u = String(url ?? '').trim();
  const bad = () => { throw new GitError(`Not a repository address: ${u}`, 'BAD_URL'); };
  if (!u || u.startsWith('-') || /[\0\r\n]/.test(u) || /::/.test(u)) bad();
  if (/^(https?|ssh|file):\/\//i.test(u)) return u;
  if (/^[\w.-]+@[\w.-]+:(?!\/\/)/.test(u)) return u;                  // scp-like: git@host:team/project.git
  if (path.isAbsolute(u) || /^[A-Za-z]:[\\/]/.test(u) || /^\\\\[^\\]+\\/.test(u)) return u;
  return bad();
}

/** The server of an address, lower case ("github.com", "git.example.com:8443"); null for a folder. */
export function hostOf(url) {
  const u = String(url ?? '').trim();
  if (/^(https?|ssh):\/\//i.test(u)) { try { return new URL(u).host.toLowerCase() || null; } catch { return null; } }
  const scp = /^[\w.-]+@([\w.-]+):(?!\/\/)/.exec(u);
  return scp ? scp[1].toLowerCase() : null;
}

/** Whether git reaches the address over HTTP(S), where the app gives the credentials. */
export const isHttpUrl = (url) => /^https?:\/\//i.test(String(url ?? '').trim());

/**
 * What went wrong reaching a remote, from git's (and ssh's) words, as a code of the error:
 * AUTH (credentials missing or refused), FORBIDDEN (no permission, e.g. a read-only token),
 * MISSING (no repository there, or none this account can see), HOST (server name unknown),
 * NETWORK, HOST_KEY (ssh: server not known or changed), SSH_AUTH (ssh: key refused or not loaded).
 * Other errors stay as they are. The error gets the remote's host.
 */
export function netError(e, url) {
  if (!(e instanceof GitError) || !['FAILED', 'TIMEOUT'].includes(e.code)) return e;
  const s = `${e.stderr}\n${e.message}`;
  const code =
    /host key verification failed|remote host identification has changed|no .*host key is known/i.test(s) ? 'HOST_KEY'
    : /permission denied \(publickey|load key|bad passphrase|no such identity|authentication agent|too many authentication failures/i.test(s) ? 'SSH_AUTH'
    : /returned error: 403|permission to .* denied|you are not allowed to push|write access to repository not granted|access denied.*write|\b403 forbidden/i.test(s) ? 'FORBIDDEN'
    : /could not read (username|password)|authentication failed|terminal prompts disabled|returned error: 401|invalid username or password|http basic: access denied|invalid credentials/i.test(s) ? 'AUTH'
    : /could not resolve host|could not resolve hostname|name or service not known|nodename nor servname|no such host/i.test(s) ? 'HOST'
    : /repository .*not found|does not appear to be a git repository|returned error: 404|no such file or directory|not a git repository/i.test(s) ? 'MISSING'
    : e.code === 'TIMEOUT' || /unable to access|network is unreachable|connection (refused|timed out|reset)|operation timed out|failed to connect|could not connect|ssl|tls|could not read from remote/i.test(s) ? 'NETWORK'
    : null;
  if (!code) return e;
  return Object.assign(new GitError(e.message, code, e.stderr), { host: hostOf(url), url });
}

/** Whether the address is a folder on this computer or the network (git runs both ends here). */
export function isLocalUrl(url) {
  const u = String(url ?? '');
  return /^file:\/\//i.test(u) || path.isAbsolute(u) || /^[A-Za-z]:[\\/]/.test(u) || /^\\\\/.test(u);
}

/**
 * @param {object} opts
 * @param {(root: string) => boolean} opts.isTrusted  whether the user trusts the repository at root
 * @param {string} [opts.gitPath]  the git executable
 * @param {object} [opts.env]  variables added to the environment (a bundled git needs some)
 * @param {Promise} [opts.ready]  commands wait for it (the app looks for git meanwhile, see setBinary)
 * @param {number} [opts.timeout]  milliseconds per command
 * @param {(ctx: {url: string, root?: string, identity?: string}) => Promise<{user: string, token: string}|null>} [opts.credentials]
 *   the user name and token for an HTTP(S) remote (root: the repository; identity: one chosen for a clone)
 */
export function createGit({ isTrusted = () => false, gitPath = 'git', env: gitEnv = {}, ready = null, timeout = 30_000, credentials = null } = {}) {
  let hooksDir = null;
  let version;

  function hardening() {
    // an empty folder of our own as hooks path: no hook of the repository can run
    hooksDir ??= fs.mkdtempSync(path.join(os.tmpdir(), 'mdquillpress-nohooks-'));
    return ['-c', 'core.fsmonitor=false', '-c', `core.hooksPath=${hooksDir}`, '-c', 'core.pager=cat',
            '-c', 'diff.external=', '-c', 'core.untrackedCache=false',
            '-c', 'core.autocrlf=false', '-c', 'core.precomposeUnicode=true', '-c', 'core.longpaths=true',
            '-c', 'core.quotePath=false', '-c', 'protocol.ext.allow=never', '-c', 'protocol.file.allow=user',
            '-c', 'submodule.recurse=false', '-c', 'transfer.fsckObjects=true', '-c', 'merge.conflictStyle=merge',
            '-c', 'commit.gpgSign=false', '-c', 'tag.gpgSign=false', '--no-pager'];
  }

  // Commands that reach a remote ignore what the repository's configuration says about running
  // programs for it (S8): the SSH command is the user's own (global or system configuration, else
  // plain ssh) and no credential helper runs: credentials come from the app (S6, see netEnv).
  // OpenSSH runs in batch mode: no question for a passphrase or an unknown server, an error instead.
  let sshCommand;
  async function netArgs() {
    if (sshCommand === undefined) {
      sshCommand = 'ssh';
      for (const scope of ['--global', '--system']) {
        try {
          const v = (await run(['config', scope, '--get', 'core.sshCommand'], { cwd: os.homedir() })).trim();
          if (v) { sshCommand = v; break; }
        } catch (e) { if (e.code === 'NOT_FOUND') throw e; }
      }
      if (/^(?:"[^"]*[\\/])?(?:\S*[\\/])?ssh(?:\.exe)?"?(?:\s|$)/i.test(sshCommand)) sshCommand += ' -o BatchMode=yes';
    }
    return ['-c', `core.sshCommand=${sshCommand}`, '-c', 'credential.helper='];
  }

  // The token of an HTTP(S) remote reaches git as a header for that server only
  // (http.<scheme://host/>.extraHeader), set through the environment: no helper program to run
  // (the same on every system), nothing on the command line (others can list the processes).
  // `creds` given: those (a login being tried); else what the app has for the repository or identity.
  async function netEnv(url, { root, identity, creds } = {}) {
    if (!isHttpUrl(url)) return {};
    const c = creds !== undefined ? creds : credentials ? await credentials({ url, root, identity }) : null;
    if (!c?.token) return {};
    const u = new URL(url);
    const header = `Authorization: Basic ${Buffer.from(`${c.user || 'x-access-token'}:${c.token}`).toString('base64')}`;
    return { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `http.${u.protocol}//${u.host}/.extraHeader`, GIT_CONFIG_VALUE_0: header };
  }

  // With a folder remote, git runs receive-pack (push) and upload-pack (fetch) on this computer,
  // in the shared repository and with its configuration: its hooks would run here. Options given
  // with -c do not reach those programs (git clears them for the other repository), so the
  // command itself sets them, through the shell git uses for it (sh, also in Git for Windows).
  // A server remote gets the plain program names: whatever the repository's config says is not used.
  const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  function remotePrograms(url) {
    if (!isLocalUrl(url)) return { upload: 'git-upload-pack', receive: 'git-receive-pack' };
    hardening();
    const cfg = [['core.hooksPath', hooksDir.split(path.sep).join('/')], ['core.fsmonitor', 'false'], ['core.alternateRefsCommand', 'true']];
    const env = [`GIT_CONFIG_COUNT=${cfg.length}`, ...cfg.flatMap(([k, v], i) => [`GIT_CONFIG_KEY_${i}=${k}`, `GIT_CONFIG_VALUE_${i}=${shq(v)}`])].join(' ');
    return { upload: `${env} git-upload-pack`, receive: `${env} git-receive-pack` };
  }

  async function run(args, { cwd, binary = false, env: extra = {} } = {}) {
    if (ready) await ready;
    return new Promise((resolve, reject) => {
      execFile(gitPath, [...hardening(), ...args], {
        cwd, env: { ...cleanEnv(), ...gitEnv, ...extra }, timeout, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
        encoding: binary ? 'buffer' : 'utf8',
      }, (err, stdout, stderr) => {
        if (!err) return resolve(stdout);
        const msg = String(stderr || err.message).trim();
        if (err.code === 'ENOENT') reject(new GitError('git is not installed', 'NOT_FOUND'));
        else if (err.killed) reject(new GitError(`git ${args[0]} timed out`, 'TIMEOUT', msg));
        else reject(Object.assign(new GitError(msg || `git ${args[0]} failed`, 'FAILED', String(stderr || '').trim()), { exitCode: err.code }));
      });
    });
  }

  const posix = (p) => p.split(path.sep).join('/');
  const realRoot = (root) => { try { return fs.realpathSync.native(root); } catch { return path.resolve(root); } };

  async function trusted(root, args, opts) {
    const r = realRoot(root);
    if (!isTrusted(r)) throw new GitError(`Repository not trusted: ${r}`, 'UNTRUSTED');
    return run(args, { ...opts, cwd: r });
  }

  return {
    /** Installed git version ("2.46.0"), or null when git cannot be run. */
    async available() {
      if (version !== undefined) return version;
      try { version = (await run(['--version'])).trim().replace(/^git version\s*/, ''); }
      catch { version = null; }
      return version;
    },

    /** The executable this service runs and the environment it adds (a bundled git needs one). */
    setBinary({ gitPath: p, env: e = {} }) { gitPath = p || 'no-git-available'; gitEnv = e; version = undefined; sshCommand = undefined; },

    /** Root folder of the repository that holds `file` (a file or a folder), or null. Needs no trust. */
    async repoRoot(file) {
      let dir = path.resolve(file);
      try { if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir); } catch { dir = path.dirname(dir); }
      try {
        const out = (await run(['rev-parse', '--show-toplevel'], { cwd: dir })).trim();
        return out ? realRoot(path.normalize(out)) : null;
      } catch (e) {
        if (e.code === 'NOT_FOUND') throw e;
        return null;
      }
    },

    /** Bytes of the blob with object id `sha`. */
    async readBlob(root, sha) {
      if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/i.test(sha)) throw new GitError(`Not an object id: ${sha}`, 'FAILED');
      return trusted(root, ['cat-file', 'blob', sha], { binary: true });
    },

    /**
     * Commits that changed `rel` (a path relative to root), newest first.
     * @returns {Promise<{commit, short, author, email, date, subject}[]>}
     */
    async fileLog(root, rel, { limit = 200 } = {}) {
      const out = await trusted(root, ['log', `--max-count=${limit}`, '--no-color', '--format=%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%s%x1e',
        '--', rel.split(path.sep).join('/')]);
      return out.split('\x1e').map((s) => s.trim()).filter(Boolean).map((line) => {
        const [commit, short, author, email, date, subject] = line.split('\x1f');
        return { commit, short, author, email, date, subject };
      });
    },

    /**
     * Commits of the current branch, newest first, merges left out: who, when, subject, the
     * Mdquill-Event trailer (versions and restores made by the app, "" for the others) and the
     * files changed (relative to root). No commit yet: [].
     * @returns {Promise<{commit, author, date, subject, event, files: string[]}[]>}
     */
    async log(root, { limit = 1000 } = {}) {
      let out;
      try {
        out = await trusted(root, ['log', `--max-count=${limit}`, '--no-merges', '--no-color', '--no-renames', '--name-only',
          '--format=%x1e%H%x1f%an%x1f%aI%x1f%s%x1f%(trailers:key=Mdquill-Event,valueonly,separator=%x1d)%x1f']);
      } catch (e) {
        if (e.code === 'UNTRUSTED' || e.code === 'NOT_FOUND') throw e;
        return [];
      }
      return out.split('\x1e').filter((c) => c.trim()).map((c) => {
        const [commit, author, date, subject, event, names = ''] = c.split('\x1f');
        return { commit: commit.trim(), author, date, subject, event: event.trim(),
                 files: names.split('\n').map((n) => n.trim()).filter(Boolean) };
      });
    },

    /** Bytes of the file `rel` (relative to the repository root) at `commit`. */
    async show(root, commit, rel) {
      if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/i.test(commit)) throw new GitError(`Not a commit id: ${commit}`, 'FAILED');
      return trusted(root, ['cat-file', 'blob', `${commit}:${posix(rel)}`], { binary: true });
    },

    /** Whether the repository has the object `sha` (a blob of an earlier version, for example). */
    async hasObject(root, sha) {
      if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/i.test(sha || '')) return false;
      try { await trusted(root, ['cat-file', '-e', `${sha}^{object}`]); return true; }
      catch (e) { if (e.code === 'UNTRUSTED' || e.code === 'NOT_FOUND') throw e; return false; }
    },

    /**
     * Commits these files (paths relative to root) and nothing else: other staged or changed files
     * stay as they are. Never signs (no gpg program of the repository runs). Returns the commit id.
     */
    async commitPaths(root, rels, message) {
      const paths = rels.map((r) => r.split(path.sep).join('/'));
      await trusted(root, ['add', '--', ...paths]);
      await trusted(root, ['-c', 'commit.gpgSign=false', 'commit', '--no-gpg-sign', '--no-verify', '--quiet', '-m', message, '--only', '--', ...paths]);
      return (await trusted(root, ['rev-parse', 'HEAD'])).trim();
    },

    /**
     * A new repository in `dir`, a folder that is in no repository (the caller checks with repoRoot).
     * Needs no trust: there is no configuration of anybody else in it yet. Files are stored as they
     * are (`.gitattributes` with `* -text`, written if missing) and the executable bit is ignored.
     */
    async init(dir, { branch = 'main' } = {}) {
      const r = realRoot(dir);
      await run(['init', '--quiet', `--initial-branch=${branch}`], { cwd: r });
      await run(['config', 'core.fileMode', 'false'], { cwd: r });
      await run(['config', 'core.autocrlf', 'false'], { cwd: r });
      const attrs = path.join(r, '.gitattributes');
      if (!fs.existsSync(attrs)) fs.writeFileSync(attrs, '* -text\n');
      return r;
    },

    /**
     * Branch, upstream and changes of the working tree. `rel` limits the changes to a folder of the
     * repository (a project inside a larger repository).
     * @returns {Promise<{branch, head, upstream, ahead, behind, changes: {path, kind}[]}>}
     *   head is null before the first commit; kind: added | modified | deleted | renamed | untracked | conflict
     */
    async status(root, rel = '') {
      const out = await trusted(root, ['status', '--porcelain=v2', '--branch', '--untracked-files=all', '-z',
        '--', rel ? posix(rel) : '.']);
      const st = { branch: null, head: null, upstream: null, ahead: 0, behind: 0, changes: [] };
      const parts = out.split('\0');
      for (let i = 0; i < parts.length; i++) {
        const line = parts[i];
        if (!line) continue;
        if (line.startsWith('# branch.oid ')) { const v = line.slice(13); st.head = v === '(initial)' ? null : v; }
        else if (line.startsWith('# branch.head ')) { const v = line.slice(14); st.branch = v === '(detached)' ? null : v; }
        else if (line.startsWith('# branch.upstream ')) st.upstream = line.slice(18);
        else if (line.startsWith('# branch.ab ')) {
          const m = /\+(\d+) -(\d+)/.exec(line);
          if (m) { st.ahead = Number(m[1]); st.behind = Number(m[2]); }
        } else if (line[0] === '1') {
          const xy = line.slice(2, 4);
          st.changes.push({ path: line.split(' ').slice(8).join(' '), kind: xy.includes('D') ? 'deleted' : xy.includes('A') ? 'added' : 'modified' });
        } else if (line[0] === '2') {
          st.changes.push({ path: line.split(' ').slice(9).join(' '), kind: 'renamed' });
          i++;   // the original path follows
        } else if (line[0] === 'u') st.changes.push({ path: line.split(' ').slice(10).join(' '), kind: 'conflict' });
        else if (line[0] === '?') st.changes.push({ path: line.slice(2), kind: 'untracked' });
      }
      return st;
    },

    /** The identity commits are made with ({name, email}, empty strings where missing). */
    async identity(root) {
      const get = async (key) => { try { return (await trusted(root, ['config', '--get', key])).trim(); } catch (e) {
        if (e.code === 'UNTRUSTED' || e.code === 'NOT_FOUND') throw e;
        return '';
      } };
      return { name: await get('user.name'), email: await get('user.email') };
    },

    /** The identity of the user's global configuration ({name, email}, empty strings where missing). Needs no repository. */
    async globalIdentity() {
      const get = async (key) => { try { return (await run(['config', '--global', '--get', key], { cwd: os.homedir() })).trim(); } catch (e) {
        if (e.code === 'NOT_FOUND') throw e;
        return '';
      } };
      return { name: await get('user.name'), email: await get('user.email') };
    },

    /** Writes the identity in the repository's own configuration (not the user's global one). */
    async setIdentity(root, { name, email }) {
      if (name) await trusted(root, ['config', 'user.name', String(name)]);
      if (email) await trusted(root, ['config', 'user.email', String(email)]);
    },

    /** A value of the repository's own configuration (mdquill.* keys of the app), or '' when not set. */
    async configGet(root, key) {
      if (!/^mdquill\.[a-z]+$/i.test(key)) throw new GitError(`Not a key of the app: ${key}`, 'FAILED');
      try { return (await trusted(root, ['config', '--local', '--get', key])).trim(); }
      catch (e) { if (e.code === 'FAILED' && e.exitCode === 1) return ''; throw e; }
    },
    async configSet(root, key, value) {
      if (!/^mdquill\.[a-z]+$/i.test(key)) throw new GitError(`Not a key of the app: ${key}`, 'FAILED');
      await trusted(root, value ? ['config', '--local', key, String(value)] : ['config', '--local', '--unset-all', key]).catch((e) => {
        if (!(value === '' || value == null) || e.exitCode !== 5) throw e;   // unsetting a key not set: nothing to do
      });
    },

    /**
     * Commits every change under `rel` (the whole repository by default), new and deleted files
     * included. Never signs. Returns the commit id, or null when there was nothing to commit.
     */
    async commitAll(root, message, rel = '') {
      const spec = rel ? posix(rel) : '.';
      await trusted(root, ['add', '--all', '--', spec]);
      const staged = await trusted(root, ['diff', '--cached', '--name-only', '-z', '--', spec]);
      if (!staged.replace(/\0/g, '')) return null;
      await trusted(root, ['-c', 'commit.gpgSign=false', 'commit', '--no-gpg-sign', '--no-verify', '--quiet', '-m', message, '--', spec]);
      return (await trusted(root, ['rev-parse', 'HEAD'])).trim();
    },

    /** Whether the tag exists. */
    async hasTag(root, name) {
      try { await trusted(root, ['rev-parse', '--verify', '--quiet', `refs/tags/${name}`]); return true; }
      catch (e) { if (e.code === 'UNTRUSTED' || e.code === 'NOT_FOUND') throw e; return false; }
    },

    /** An annotated, unsigned tag on `commit`. */
    async tag(root, name, message, commit = 'HEAD') {
      await trusted(root, ['check-ref-format', `refs/tags/${name}`]);
      await trusted(root, ['-c', 'tag.gpgSign=false', 'tag', '-a', '-m', message, name, commit]);
    },
      // ------------------------------------------------------------------ remotes (phase 2)

    /** URL of the remote `origin`, or null. */
    async remoteUrl(root) {
      try { return (await trusted(root, ['config', '--get', 'remote.origin.url'])).trim() || null; }
      catch (e) { if (e.code === 'UNTRUSTED' || e.code === 'NOT_FOUND') throw e; return null; }
    },

    /** Sets the URL of `origin` (added when missing). */
    async setRemote(root, url) {
      const u = checkUrl(url);
      if (await this.remoteUrl(root)) await trusted(root, ['remote', 'set-url', 'origin', u]);
      else await trusted(root, ['remote', 'add', 'origin', u]);
    },

    async removeRemote(root) {
      if (await this.remoteUrl(root)) await trusted(root, ['remote', 'remove', 'origin']);
    },

    /**
     * What a remote holds, without a repository: its default branch and its branches.
     * @returns {Promise<{head: string|null, branches: string[]}>}  an empty repository has no branches
     */
    async lsRemote(url, auth = {}) {
      const u = checkUrl(url);
      let out;
      try {
        out = await run([...(await netArgs()), 'ls-remote', `--upload-pack=${remotePrograms(u).upload}`, '--symref', '--', u, 'HEAD', 'refs/heads/*'],
          { cwd: os.homedir(), env: await netEnv(u, auth) });
      } catch (e) { throw netError(e, u); }
      let head = null;
      const branches = [];
      for (const line of out.split('\n')) {
        const sym = /^ref: refs\/heads\/(\S+)\s+HEAD$/.exec(line);
        if (sym) { head = sym[1]; continue; }
        const m = /^[0-9a-f]+\s+refs\/heads\/(\S+)$/.exec(line);
        if (m) branches.push(m[1]);
      }
      return { head: head && branches.includes(head) ? head : branches.includes('main') ? 'main' : branches[0] || null, branches };
    },

    /** A new empty shared repository (bare) at `dir`, which must not exist. Needs no trust. */
    async initBare(dir, { branch = 'main' } = {}) {
      const target = path.resolve(dir);
      if (fs.existsSync(target)) throw new GitError(`Already exists: ${target}`, 'FAILED');
      const parent = realRoot(path.dirname(target));
      await run(['init', '--bare', '--quiet', `--initial-branch=${branch}`, '--', path.join(parent, path.basename(target))], { cwd: parent });
      return path.join(parent, path.basename(target));
    },

    /**
     * Clones `url` into `dir` (a new or empty folder). The clone keeps files byte for byte like a
     * repository made by init. Needs no trust: nothing of anybody else's configuration comes with a clone.
     */
    async clone(url, dir, auth = {}) {
      const u = checkUrl(url);
      const target = path.resolve(dir);
      if (fs.existsSync(target) && fs.readdirSync(target).length) throw new GitError(`Not empty: ${target}`, 'FAILED');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const parent = realRoot(path.dirname(target));
      const dest = path.join(parent, path.basename(target));
      try {
        await run([...(await netArgs()), '-c', 'core.autocrlf=false', 'clone', '--quiet', '--no-recurse-submodules', '--origin', 'origin',
          `--upload-pack=${remotePrograms(u).upload}`, '--', u, dest], { cwd: parent, env: await netEnv(u, auth) });
      } catch (e) { throw netError(e, u); }
      await run(['config', 'core.fileMode', 'false'], { cwd: dest });
      await run(['config', 'core.autocrlf', 'false'], { cwd: dest });
      return realRoot(dest);
    },

    /** Fetches the branches of origin (pruned) and, separately, its tags: a tag that clashes with a local one is left out, not an error. */
    async fetch(root) {
      const url = await this.remoteUrl(root);
      const net = [...(await netArgs()), 'fetch', '--quiet', '--no-recurse-submodules', `--upload-pack=${remotePrograms(url).upload}`];
      const env = await netEnv(url, { root });
      try { await trusted(root, [...net, '--prune', '--no-tags', 'origin'], { env }); }
      catch (e) { throw netError(e, url); }
      try { await trusted(root, [...net, 'origin', 'refs/tags/*:refs/tags/*'], { env }); }
      catch (e) { if (e.code === 'UNTRUSTED' || e.code === 'NOT_FOUND' || e.code === 'TIMEOUT') throw e; }
    },

    /** Whether `ref` (refs/remotes/origin/main, a commit...) names a commit. */
    async hasRef(root, ref) {
      try { await trusted(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]); return true; }
      catch (e) { if (e.code === 'UNTRUSTED' || e.code === 'NOT_FOUND') throw e; return false; }
    },

    /**
     * Merges `ref` in the current branch (fast-forward when possible). Histories with nothing in
     * common are refused (code UNRELATED): the remote holds another project.
     * @returns {Promise<{merged: boolean, conflicts: string[]}>}  merged false: nothing to merge
     */
    async merge(root, ref, message) {
      const before = (await trusted(root, ['rev-parse', 'HEAD'])).trim();
      try {
        await trusted(root, ['merge', '--quiet', '--ff', '--no-edit', '--no-verify', '--no-gpg-sign', ...(message ? ['-m', message] : []), ref]);
      } catch (e) {
        if (e.code !== 'FAILED') throw e;
        if (/unrelated histories/i.test(e.stderr)) throw new GitError(e.message, 'UNRELATED', e.stderr);
        const conflicts = await this.conflicts(root);
        if (!conflicts.length) throw e;
        return { merged: true, conflicts };
      }
      const after = (await trusted(root, ['rev-parse', 'HEAD'])).trim();
      return { merged: before !== after, conflicts: [] };
    },

    /** Whether two commits share history (a remote with another project in it shares none). */
    async related(root, a, b) {
      try { await trusted(root, ['merge-base', '--', a, b]); return true; }
      catch (e) { if (e.code === 'FAILED' && e.exitCode === 1) return false; throw e; }
    },

    /** Paths (relative to root) still in conflict. */
    async conflicts(root) {
      const out = await trusted(root, ['diff', '--name-only', '--diff-filter=U', '-z']);
      return out.split('\0').filter(Boolean);
    },

    /** Whether a merge waits to be concluded or aborted. */
    async merging(root) { return this.hasRef(root, 'MERGE_HEAD'); },

    /** The working tree becomes `ref` exactly: changes and untracked files are dropped (a template library: the server wins). */
    async resetHard(root, ref) {
      await trusted(root, ['reset', '--hard', '--quiet', ref]);
      await trusted(root, ['clean', '-fdq']);
    },

    /** Gives up the merge: the working tree goes back to the last commit. */
    async mergeAbort(root) { await trusted(root, ['merge', '--abort']); },

    /**
     * The bytes of one side of a conflicted path: 1 base, 2 ours, 3 theirs; null when that side
     * has no such file (deleted, or added by the other side only).
     */
    async stage(root, n, rel) {
      try { return await trusted(root, ['show', `:${n}:${posix(rel)}`], { binary: true }); }
      catch (e) { if (e.code === 'UNTRUSTED' || e.code === 'NOT_FOUND') throw e; return null; }
    },

    /** Marks a conflicted path resolved with what is now in the working tree (or deleted, when the file is gone). */
    async resolve(root, rel) {
      await trusted(root, ['add', '--all', '--', posix(rel)]);
    },

    /** Concludes a merge whose conflicts are all resolved. Returns the commit id. */
    async mergeCommit(root) {
      await trusted(root, ['commit', '--quiet', '--no-edit', '--no-verify', '--no-gpg-sign']);
      return (await trusted(root, ['rev-parse', 'HEAD'])).trim();
    },

    /**
     * Pushes the branch to origin, with the annotated tags (versions) it reaches, and makes it the
     * upstream. A remote that moved on meanwhile refuses it: code REJECTED.
     */
    async push(root, branch) {
      if (!/^[\w./-]+$/.test(branch) || branch.startsWith('-')) throw new GitError(`Not a branch: ${branch}`, 'FAILED');
      const url = await this.remoteUrl(root);
      try {
        await trusted(root, [...(await netArgs()), 'push', '--quiet', '--follow-tags', '--no-recurse-submodules', '--no-verify', '--set-upstream',
          `--receive-pack=${remotePrograms(url).receive}`,
          'origin', `refs/heads/${branch}:refs/heads/${branch}`], { env: await netEnv(url, { root }) });
      } catch (e) {
        if (e.code === 'FAILED' && /\[rejected\]|non-fast-forward|fetch first|\(stale info\)/i.test(e.stderr)) throw new GitError(e.message, 'REJECTED', e.stderr);
        throw netError(e, url);
      }
    },
};
}
