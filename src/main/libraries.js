// Shared template libraries: a git repository with print/<id> and documents/<id> at its top
// (and, optionally, library.yml with its name), cloned in <userData>/libraries/<id>.
//
// The server wins: syncing fetches and puts the clone exactly where the server is, dropping what
// was not sent. A change made here (a template saved, copied or deleted in a library) is committed
// and pushed at once; when the server refuses it (no right to write, or it moved on meanwhile) the
// clone goes back to the server and the error stays on the library until the next sync.
// No Electron here, so the tests can use it.
import fs from 'node:fs';
import path from 'node:path';
import { load, FAILSAFE_SCHEMA } from 'js-yaml';

const slug = (s) => (String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/\.git$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'library').slice(0, 40);

/** A name for a library from its address: the repository's name. */
export const nameFromUrl = (url) => String(url).replace(/[\\/]+$/, '').replace(/\.git$/, '').split(/[\\/:]/).pop() || 'Library';

const NO_WRITE = ['FORBIDDEN', 'AUTH', 'SSH_AUTH'];

/**
 * @param {object} o
 * @param {object} o.git  main/git.js
 * @param {string} o.dir  folder of the clones
 * @param {() => object[]} o.get  the saved libraries
 * @param {(list: object[]) => void} o.set  saves them
 * @param {(root: string) => void} o.trust  lets git work in the clone
 * @param {(id: string) => ({id, name, email}|null)} [o.identity]
 * @param {() => Date} [o.now]
 */
export function createLibraries({ git, dir, get, set, trust, identity = () => null, now = () => new Date() }) {
  const list = () => (get() || []).filter((l) => l && l.id && l.url);
  const rootOf = (id) => path.join(dir, id);
  const patch = (id, p) => set(list().map((l) => (l.id === id ? { ...l, ...p } : l)));
  const find = (id) => {
    const l = list().find((x) => x.id === id);
    if (!l) throw Object.assign(new Error(`No such library: ${id}`), { code: 'NOT_FOUND' });
    return l;
  };
  const busy = new Map();   // id -> promise: one git operation per library at a time
  const serial = (id, fn) => {
    const p = (busy.get(id) || Promise.resolve()).catch(() => {}).then(fn);
    busy.set(id, p);
    return p;
  };

  function nameIn(root) {
    try { return String(load(fs.readFileSync(path.join(root, 'library.yml'), 'utf8'), { schema: FAILSAFE_SCHEMA })?.name || '').trim(); }
    catch { return ''; }
  }

  async function branchOf(root) {
    const st = await git.status(root);
    return st.branch || 'main';
  }

  /** Puts the clone where the server is. Returns true when the server has commits. */
  async function pull(l) {
    const root = rootOf(l.id);
    await git.fetch(root);
    const branch = await branchOf(root);
    if (!(await git.hasRef(root, `refs/remotes/origin/${branch}`))) return false;   // empty on the server
    await git.resetHard(root, `refs/remotes/origin/${branch}`);
    return true;
  }

  const api = {
    list,

    /** {id, name, root}: the folders the template lookup searches. */
    roots() {
      return list().filter((l) => fs.existsSync(rootOf(l.id))).map((l) => ({ id: l.id, name: l.name, root: rootOf(l.id), writable: l.writable !== false }));
    },

    rootOf,

    /** Whether templates can be written in it (false once the server refused a change). */
    writable: (id) => list().find((l) => l.id === id)?.writable !== false,

    /**
     * Clones `url` as a new library. `identityId`: whose access to the server is used, and who
     * signs the changes. An empty repository is fine: the first template saved in it starts it.
     */
    async add({ url, name = '', identityId = null }) {
      url = String(url || '').trim();
      if (!url) throw Object.assign(new Error('No address'), { code: 'NO_URL' });
      if (list().some((l) => l.url === url)) throw Object.assign(new Error('Already added'), { code: 'EXISTS' });
      let id = slug(name || nameFromUrl(url));
      for (let n = 2; list().some((l) => l.id === id) || fs.existsSync(rootOf(id)); n++) id = `${slug(name || nameFromUrl(url))}-${n}`;
      const root = rootOf(id);
      fs.mkdirSync(dir, { recursive: true });
      try {
        const real = await git.clone(url, root, { identity: identityId || undefined });
        trust(real);
        const who = identityId ? identity(identityId) : null;
        if (identityId) await git.configSet(real, 'mdquill.identity', identityId);
        if (who?.name && who?.email) await git.setIdentity(real, who);
      } catch (e) {
        fs.rmSync(root, { recursive: true, force: true });
        throw e;
      }
      const entry = { id, url, name: name.trim() || nameIn(root) || nameFromUrl(url), identity: identityId || null, syncedAt: now().toISOString(), error: null };
      set([...list(), entry]);
      return entry;
    },

    /** Takes what is on the server (the server wins). Errors are kept on the library, not thrown. */
    sync(id) {
      return serial(id, async () => {
        const l = find(id);
        try {
          await pull(l);
          patch(id, { syncedAt: now().toISOString(), error: null, name: l.nameSet ? l.name : (nameIn(rootOf(id)) || l.name) });
          return true;
        } catch (e) {
          patch(id, { error: e.code || 'FAILED' });
          return false;
        }
      });
    },

    async syncAll() {
      const r = await Promise.all(list().map((l) => api.sync(l.id)));
      return r.some(Boolean);
    },

    /**
     * Sends what changed in the library: commit and push. Returns 'sent', 'none' (nothing
     * changed) or an error code; on an error the clone goes back to the server.
     */
    publish(id, message = 'Templates updated (mdQuillPress)') {
      return serial(id, async () => {
        const l = find(id);
        const root = rootOf(id);
        const st = await git.status(root);
        if (!st.changes.length) return 'none';
        try {
          await git.commitAll(root, message);
          await git.push(root, st.branch || 'main');
          patch(id, { writable: true, error: null, syncedAt: now().toISOString() });
          return 'sent';
        } catch (e) {
          const code = e.code || 'FAILED';
          patch(id, { error: code, ...(NO_WRITE.includes(code) ? { writable: false } : {}) });
          try { await pull(l); } catch { /* stays as it is; the next sync tries again */ }
          return code;
        }
      });
    },

    /** publish() for every library; returns {id: result} of those that had changes. */
    async publishAll() {
      const out = {};
      for (const l of list()) {
        if (!fs.existsSync(rootOf(l.id))) continue;
        const r = await api.publish(l.id);
        if (r !== 'none') out[l.id] = r;
      }
      return out;
    },

    rename(id, name) { find(id); patch(id, { name: String(name).trim() || find(id).name, nameSet: true }); },

    /** Forgets the library and deletes its clone (what is on the server stays). */
    remove(id) {
      find(id);
      set(list().filter((l) => l.id !== id));
      fs.rmSync(rootOf(id), { recursive: true, force: true, maxRetries: 3 });
    },
  };
  return api;
}
