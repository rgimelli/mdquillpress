// Sharing a project through git (see the plan "piano-sincronizzazione-team"). No Electron here, so
// the tests can use it.
//   phase 1: the repository of a project, its state, turning it on;
//   phase 2: one remote (origin), synchronizing (commit, fetch, merge, push), conflicts, clone.
//
// The user never sees commits: the app commits when a version is saved (main/versions.js) and when
// the project is synchronized, with the list of changed files in the message. Integration is a
// merge (S5): `merge --abort` gives back exactly what there was, tags of versions stay valid.
// What only this computer needs to know (last synchronization, a notice) is in .mdquill/cache/sync.json.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as project from './project.js';
import { mergeRecord, isText, conflictBlocks, joinBlocks } from './sync-merge.js';

export class SyncError extends Error {
  // NO_GIT | EXISTS | NEEDS_IDENTITY | UNTRUSTED | NO_REPO | NO_REMOTE | NO_BRANCH | BUSY | MERGING | NOT_MERGING
  // | UNRESOLVED | NOT_PROJECT (a clone without a project at its top) | EMPTY_REPO (a clone of an empty repository)
  // | UNRELATED (the remote holds another project)
  constructor(code, message = code) { super(message); this.code = code; }
}

const PUSH_TRIES = 3;
const RECORD = /^(?:.*\/)?\.mdquill\/meta\/[a-z0-9]{12}\.yml$/;

const MESSAGE_FILES = 20;

/**
 * A commit message: a title line, then the changed files (at most `limit`, then "and N more").
 * @param {(key: string, vars?: object) => string} t
 */
export function commitMessage(t, title, paths, limit = MESSAGE_FILES) {
  const list = [...new Set(paths)].sort();
  if (!list.length) return title;
  const shown = list.slice(0, limit).map((p) => `- ${p}`);
  if (list.length > limit) shown.push(t('sync.msg.more', { n: list.length - limit }));
  return `${title}\n\n${shown.join('\n')}`;
}

/** The real path (git reports real paths: /private/tmp for /tmp on macOS, long names on Windows). */
const real = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };

/** A path of the repository relative to the project (the project may be a folder of a larger repository). */
const toProject = (repo, root, p) => path.posix.relative(path.relative(repo, root).split(path.sep).join('/'), p);

/** Name of a shared repository made for a project: its folder name, safe on every system, with .git. */
export function bareName(root) {
  const base = path.basename(root).normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '') || 'project';
  return `${base}.git`;
}

/** The folder a clone goes in: the last part of the address without .git. */
export function cloneName(url) {
  const last = String(url).replace(/[\\/]+$/, '').split(/[\\/:]/).pop() || 'project';
  return last.replace(/\.git$/i, '') || 'project';
}

/**
 * @param {object} o
 * @param {object} o.git            the service of main/git.js
 * @param {() => object} o.gitInfo  {gitPath, version, source} of main/git-binary.js findGit
 * @param {(repo: string) => boolean} o.isTrusted
 * @param {(repo: string) => void} o.trust   marks a repository trusted (one the app created or cloned)
 * @param {(key: string, vars?: object) => string} o.t
 * @param {() => Date} [o.now]
 */
export function createSync({ git, gitInfo, isTrusted, trust, t, platform = process.platform, now = () => new Date() }) {
  const running = new Map();     // repo -> name of the operation under way (one at a time per repository)

  function gitState() {
    const info = gitInfo() || {};
    return { available: !!info.gitPath, version: info.version || null, source: info.source || null, platform };
  }

  // ---- what only this computer knows: .mdquill/cache/sync.json of the project
  const localFile = (root) => path.join(root, project.PROJECT_DIR, 'cache', 'sync.json');
  function readLocal(root) {
    try { const v = JSON.parse(fs.readFileSync(localFile(root), 'utf8')); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  }
  function writeLocal(root, patch) {
    const file = localFile(root);
    const next = { ...readLocal(root), ...patch };
    for (const [k, v] of Object.entries(next)) if (v === null || v === undefined) delete next[k];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    fs.renameSync(tmp, file);
  }

  /** The repository of a project, trusted: {root (real), repo, rel (project folder in the repo)}. */
  async function repoOf(projectRoot) {
    const root = real(projectRoot);
    if (!gitState().available) throw new SyncError('NO_GIT');
    const repo = await git.repoRoot(root);
    if (!repo) throw new SyncError('NO_REPO');
    if (!isTrusted(repo)) throw new SyncError('UNTRUSTED');
    return { root, repo, rel: path.relative(repo, root) };
  }

  /** Runs fn with the repository to itself: a second operation meanwhile gets BUSY. */
  async function exclusive(repo, name, fn) {
    if (running.has(repo)) throw new SyncError('BUSY');
    running.set(repo, name);
    try { return await fn(); } finally { running.delete(repo); }
  }

  /** A path of the repository as the project window shows it (relative to the project, may start with ../). */
  const shown = (c, p) => toProject(c.repo, c.root, p);

  /** Merges the records of documents by structure; returns the paths still in conflict. */
  async function autoResolve(c, paths) {
    for (const p of paths.filter((x) => RECORD.test(x))) {
      const [b, o, th] = await Promise.all([1, 2, 3].map((n) => git.stage(c.repo, n, p)));
      const r = mergeRecord(b && b.toString('utf8'), o && o.toString('utf8'), th && th.toString('utf8'));
      if (r.text === null) continue;
      fs.writeFileSync(path.join(c.repo, ...p.split('/')), r.text);
      await git.resolve(c.repo, p);
    }
    return git.conflicts(c.repo);
  }

  /** commit → fetch → merge → push, the push tried again when the remote moved on meanwhile. */
  async function runSync(c) {
    if (!(await git.remoteUrl(c.repo))) throw new SyncError('NO_REMOTE');
    if (await git.merging(c.repo)) throw new SyncError('MERGING');
    const st = await git.status(c.repo, c.rel);
    if (!st.branch) throw new SyncError('NO_BRANCH');
    const changed = st.changes.filter((x) => x.kind !== 'conflict').map((x) => shown(c, x.path));
    if (changed.length) await git.commitAll(c.repo, commitMessage(t, t('sync.msg.work'), changed), c.rel);
    for (let i = 0; ; i++) {
      await git.fetch(c.repo);
      writeLocal(c.root, { lastFetch: now().toISOString() });
      const remote = `refs/remotes/origin/${st.branch}`;
      if (await git.hasRef(c.repo, remote)) {
        const m = await git.merge(c.repo, remote, t('sync.msg.merge'));
        if (m.conflicts.length) {
          const left = await autoResolve(c, m.conflicts);
          if (left.length) {
            writeLocal(c.root, { operation: 'merge' });
            return { conflicts: left };
          }
          await git.mergeCommit(c.repo);
        }
      }
      try { await git.push(c.repo, st.branch); break; }
      catch (e) { if (e.code !== 'REJECTED' || i + 1 >= PUSH_TRIES) throw e; }
    }
    writeLocal(c.root, { lastSync: now().toISOString(), operation: null, notice: null });
    return { conflicts: [] };
  }

  const api = {
    /**
     * What the project window shows: git, the repository, its branch and changes, the remote.
     * @returns {Promise<{git, repo: null | {root, parent, trusted}, branch?, committed?, upstream?, ahead?, behind?,
     *   changes?, identity?, remote?, merging?, conflicts?, lastSync?, lastFetch?, notice?, busy?}>}
     */
    async state(projectRoot) {
      const root = real(projectRoot);
      const g = gitState();
      if (!g.available) return { git: g, repo: null };
      const repo = await git.repoRoot(root);
      if (!repo) return { git: g, repo: null };
      const out = { git: g, repo: { root: repo, parent: repo !== root, trusted: isTrusted(repo) } };
      if (!out.repo.trusted) return out;
      const c = { root, repo };
      const st = await git.status(repo, path.relative(repo, root));
      const merging = await git.merging(repo);
      const local = readLocal(root);
      return { ...out, branch: st.branch, committed: !!st.head, upstream: st.upstream, ahead: st.ahead, behind: st.behind,
               changes: st.changes.filter((x) => x.kind !== 'conflict').map((x) => ({ ...x, path: shown(c, x.path) })),
               identity: await git.identity(repo), remote: await git.remoteUrl(repo), merging,
               conflicts: merging ? (await git.conflicts(repo)).map((p) => ({ path: p, shown: shown(c, p) })) : [],
               lastSync: local.lastSync || null, lastFetch: local.lastFetch || null, notice: local.notice || null,
               busy: running.get(repo) || null };
    },

    /**
     * The identity the user works with in this project (one of the app's, see main/identities.js):
     * its id is kept in the repository's own configuration (this computer only, it moves with the
     * folder), its name and email sign the commits.
     */
    async setIdentity(projectRoot, identity) {
      const c = await repoOf(projectRoot);
      await git.configSet(c.repo, 'mdquill.identity', identity?.id || '');
      if (identity?.name && identity?.email) await git.setIdentity(c.repo, identity);
      return this.state(projectRoot);
    },

    /** The id of the identity chosen for the project ('' when none was). */
    async identityId(projectRoot) {
      const c = await repoOf(projectRoot);
      return git.configGet(c.repo, 'mdquill.identity');
    },

    /** The identity commits will use when a repository is made: the global one, or a suggestion. */
    async identityFor() {
      const id = await git.globalIdentity();
      return { ...id, complete: !!(id.name && id.email), suggested: id.name || os.userInfo().username || '' };
    },

    /**
     * Turns the history on: a new repository in the project folder, trusted, with a first commit
     * of the whole project. `identity` ({name, email}) is written in the repository when given;
     * without one, the global identity must be complete (else NEEDS_IDENTITY, nothing done).
     */
    async enable(root, identity = null) {
      if (!gitState().available) throw new SyncError('NO_GIT');
      if (await git.repoRoot(root)) throw new SyncError('EXISTS');
      const given = identity?.name?.trim() && identity?.email?.trim() ? { name: identity.name.trim(), email: identity.email.trim() } : null;
      if (!given && !(await this.identityFor()).complete) throw new SyncError('NEEDS_IDENTITY');
      const repo = await git.init(root);
      trust(repo);
      if (given) await git.setIdentity(repo, given);
      if (identity?.id) await git.configSet(repo, 'mdquill.identity', identity.id);
      const st = await git.status(repo);
      await git.commitAll(repo, commitMessage(t, t('sync.msg.created'), st.changes.map((c) => c.path)));
      return this.state(root);
    },

    /**
     * Links the project to a shared repository and synchronizes. An empty repository receives
     * the project; one with another project in it (no common history) is refused with UNRELATED
     * and the link is taken back.
     */
    async connect(projectRoot, url) {
      const c = await repoOf(projectRoot);
      const r = await exclusive(c.repo, 'connect', async () => {
        const before = await git.remoteUrl(c.repo);
        await git.setRemote(c.repo, url);
        const undo = async () => { if (before) await git.setRemote(c.repo, before); else await git.removeRemote(c.repo); };
        let remote;
        // the server cannot be read (no access, not there, unreachable): the link is as it was
        try { remote = await git.lsRemote(url, { root: c.repo }); } catch (e) { await undo(); throw e; }
        try {
          const st = await git.status(c.repo, c.rel);
          // a repository with something in it must be this same project (a common history):
          // linked again after a move, say. Anything else is refused.
          if (remote.branches.length && !st.head) throw new SyncError('UNRELATED');
          if (remote.branches.length) {
            await git.fetch(c.repo);
            const theirs = remote.branches.includes(st.branch) ? st.branch : remote.head;
            if (!(await git.related(c.repo, 'HEAD', `refs/remotes/origin/${theirs}`))) throw new SyncError('UNRELATED');
          }
          if (!project.readProject(c.root).syncRemote) project.saveProject(c.root, { syncRemote: String(url).trim() });
          return await runSync(c);
        } catch (e) {
          if (e.code === 'UNRELATED') await undo();
          throw e;
        }
      });
      return { ...r, state: await this.state(c.root) };
    },

    /** A new shared repository in `folder` (a network share, say), linked as the remote and filled with the project. */
    async createShared(projectRoot, folder) {
      const c = await repoOf(projectRoot);
      const target = path.join(folder, bareName(c.root));
      if (fs.existsSync(target)) throw new SyncError('EXISTS', target);
      if (await git.remoteUrl(c.repo)) throw new SyncError('EXISTS');
      const bare = await git.initBare(target, { branch: (await git.status(c.repo, c.rel)).branch || 'main' });
      return { ...(await this.connect(c.root, bare)), path: bare };
    },

    /** Unlinks the remote (nothing is deleted there). */
    async disconnect(projectRoot) {
      const c = await repoOf(projectRoot);
      await exclusive(c.repo, 'disconnect', () => git.removeRemote(c.repo));
      writeLocal(c.root, { lastSync: null, lastFetch: null, notice: null });
      return this.state(c.root);
    },

    /** Commits, receives, merges and sends. {conflicts: [...]} when the merge needs the user. */
    async synchronize(projectRoot) {
      const c = await repoOf(projectRoot);
      const r = await exclusive(c.repo, 'sync', () => runSync(c));
      return { conflicts: r.conflicts.map((p) => ({ path: p, shown: shown(c, p) })), state: await this.state(c.root) };
    },

    /**
     * Synchronization on closing the project window (S14): never asks. A conflict gives the
     * merge up (the work stays in the local commit) and leaves a notice for the next opening.
     */
    async closeSync(projectRoot) {
      let c;
      try { c = await repoOf(projectRoot); } catch { return { skipped: true }; }
      if (!(await git.remoteUrl(c.repo)) || (await git.merging(c.repo))) return { skipped: true };
      try {
        return await exclusive(c.repo, 'sync', async () => {
          const r = await runSync(c);
          if (!r.conflicts.length) return { synced: true };
          await git.mergeAbort(c.repo);
          writeLocal(c.root, { operation: null, notice: 'closeConflict' });
          return { conflict: true };
        });
      } catch (e) { return { error: e.code || 'FAILED' }; }
    },

    /** Gives up a merge that stopped on conflicts: back to the state before it, the work in the local commit. */
    async abort(projectRoot) {
      const c = await repoOf(projectRoot);
      await exclusive(c.repo, 'abort', async () => {
        if (await git.merging(c.repo)) await git.mergeAbort(c.repo);
      });
      writeLocal(c.root, { operation: null });
      return this.state(c.root);
    },

    /**
     * One conflicted file as the resolution view shows it: kind text (blocks of ours/theirs),
     * binary, or deleted (one side has no such file). `path` is relative to the repository.
     */
    async conflictFile(projectRoot, rel) {
      const c = await repoOf(projectRoot);
      if (!(await git.conflicts(c.repo)).includes(rel)) throw new SyncError('NOT_MERGING');
      const [ours, theirs] = await Promise.all([git.stage(c.repo, 2, rel), git.stage(c.repo, 3, rel)]);
      const base = { path: rel, shown: shown(c, rel), ours: !!ours, theirs: !!theirs };
      if (!ours || !theirs) return { ...base, kind: 'deleted', text: (ours || theirs) && isText(ours || theirs) ? String(ours || theirs) : null };
      if (!isText(ours) || !isText(theirs)) return { ...base, kind: 'binary', size: { ours: ours.length, theirs: theirs.length } };
      let blocks = null;
      try { blocks = conflictBlocks(fs.readFileSync(path.join(c.repo, ...rel.split('/')), 'utf8')); } catch { /* read below */ }
      return { ...base, kind: 'text', blocks: blocks || [{ ours: String(ours), theirs: String(theirs) }] };
    },

    /**
     * Resolves one file: choice 'ours' | 'theirs' (that side whole, deleted when it has no such
     * file), {choices} (one of ours | theirs | both per conflict block of conflictFile) or {text}.
     */
    async resolveFile(projectRoot, rel, choice) {
      const c = await repoOf(projectRoot);
      if (!(await git.conflicts(c.repo)).includes(rel)) throw new SyncError('NOT_MERGING');
      const abs = path.join(c.repo, ...rel.split('/'));
      if (choice === 'ours' || choice === 'theirs') {
        const bytes = await git.stage(c.repo, choice === 'ours' ? 2 : 3, rel);
        if (bytes) fs.writeFileSync(abs, bytes); else fs.rmSync(abs, { force: true });
      } else if (Array.isArray(choice?.choices)) {
        const f = await this.conflictFile(c.root, rel);
        if (f.kind !== 'text') throw new Error('Not a text file');
        fs.writeFileSync(abs, joinBlocks(f.blocks, choice.choices));
      } else if (typeof choice?.text === 'string') fs.writeFileSync(abs, choice.text);
      else throw new Error('No choice');
      await git.resolve(c.repo, rel);
      return this.state(c.root);
    },

    /** When every conflict is resolved: the merge commit, then the synchronization goes on (push). */
    async finish(projectRoot) {
      const c = await repoOf(projectRoot);
      const r = await exclusive(c.repo, 'sync', async () => {
        if (!(await git.merging(c.repo))) throw new SyncError('NOT_MERGING');
        if ((await git.conflicts(c.repo)).length) throw new SyncError('UNRESOLVED');
        await git.mergeCommit(c.repo);
        writeLocal(c.root, { operation: null });
        return runSync(c);
      });
      return { conflicts: r.conflicts.map((p) => ({ path: p, shown: shown(c, p) })), state: await this.state(c.root) };
    },

    /**
     * The periodic check (S4): fetches and tells whether anything changed. Does nothing while
     * another operation or a merge is under way, or without a remote.
     */
    async fetchQuietly(projectRoot) {
      let c;
      try { c = await repoOf(projectRoot); } catch { return false; }
      if (running.has(c.repo) || !(await git.remoteUrl(c.repo)) || (await git.merging(c.repo))) return false;
      try {
        return await exclusive(c.repo, 'fetch', async () => {
          await git.fetch(c.repo);
          writeLocal(c.root, { lastFetch: now().toISOString() });
          return true;
        });
      } catch { return false; }
    },

    /** Forgets the notice left by the last closing. */
    dismissNotice(projectRoot) { writeLocal(real(projectRoot), { notice: null }); },

    /**
     * Opens a shared project: clones `url` into `parent`/<name>, trusted (the user chose it now).
     * Only a project of the app: the clone goes in a hidden folder next to the destination first,
     * and becomes <name> when it has a project at its top; an empty repository (EMPTY_REPO) or one
     * without a project (NOT_PROJECT) is deleted again and nothing is left.
     * `identity` ({id, name, email}, optional): its access to the server is used, and the project works with it.
     * @returns {Promise<{root: string}>}  the folder of the clone
     */
    async clone(url, parent, name = cloneName(url), identity = null) {
      if (!gitState().available) throw new SyncError('NO_GIT');
      const dest = path.join(parent, name);
      if (fs.existsSync(dest) && fs.readdirSync(dest).length) throw new SyncError('EXISTS', dest);
      const temp = path.join(parent, `.${name}.clone-${crypto.randomBytes(4).toString('hex')}`);
      try {
        const got = await git.clone(url, temp, { identity: identity?.id });
        if (!fs.readdirSync(got).some((n) => n !== '.git')) throw new SyncError('EMPTY_REPO');
        if (!fs.existsSync(path.join(got, project.PROJECT_DIR, 'project.yml'))) throw new SyncError('NOT_PROJECT');
        if (fs.existsSync(dest)) fs.rmdirSync(dest);           // empty (checked above); Windows renames only to a free name
        await renameRetrying(got, dest);
      } catch (e) {
        fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
        throw e;
      }
      const root = real(dest);
      trust(root);
      if (identity?.id) {
        await git.configSet(root, 'mdquill.identity', identity.id);
        if (identity.name && identity.email) await git.setIdentity(root, identity);
      }
      return { root, project: true };
    },
  };
  return api;
}

/** Renames a folder git just wrote; on Windows an antivirus or the indexer may hold it a moment. */
async function renameRetrying(from, to, tries = 10) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return; }
    catch (e) {
      if (i + 1 >= tries || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 100 * (i + 1)));
    }
  }
}
