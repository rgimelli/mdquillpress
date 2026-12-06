// The user's identities (see the plan "piano-sincronizzazione-team", phase 3). An identity is a
// name and an email, which sign commits and versions, and its accesses to servers: for a host
// (github.com, gitlab.example.com) a user name and a personal token. A project works with one
// identity (its id is in the repository's own configuration, see main/sync.js setIdentity).
//
// Kept in identities.json of the app's user data, never in a project. Tokens are encrypted by the
// system (Electron's safeStorage: Keychain, DPAPI, the Secret Service); where the system has no
// such store, a token is kept in memory only, until the app quits. No Electron here: main.js gives
// the file and the encryption, the tests give theirs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const clean = (s) => String(s ?? '').trim();
const normHost = (h) => clean(h).toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/\/.*$/, '');

/**
 * @param {object} o
 * @param {string} o.file  the JSON file
 * @param {() => boolean} o.canEncrypt   whether tokens can be kept encrypted on this computer
 * @param {(s: string) => string} o.encrypt  text → base64
 * @param {(s: string) => string} o.decrypt  base64 → text (throws when it cannot)
 * @param {() => Date} [o.now]
 */
export function createIdentities({ file, canEncrypt = () => false, encrypt = null, decrypt = null, now = () => new Date() }) {
  const session = new Map();     // `${id}\n${host}` -> token not kept on disk
  let cache = null;

  function load() {
    if (!cache) {
      try {
        const v = JSON.parse(fs.readFileSync(file, 'utf8'));
        cache = Array.isArray(v?.identities) ? v.identities.filter((x) => x && x.id) : [];
      } catch { cache = []; }
    }
    return cache;
  }
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ identities: cache }, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }
  const find = (id) => load().find((x) => x.id === id) || null;
  const must = (id) => { const x = find(id); if (!x) throw Object.assign(new Error(`No identity ${id}`), { code: 'NO_IDENTITY' }); return x; };

  /** An identity as the windows see it: no tokens. */
  const shown = (x) => ({
    id: x.id, label: x.label || x.name, name: x.name, email: x.email, default: !!x.default,
    accounts: (x.accounts || []).map((a) => ({ host: a.host, user: a.user, added: a.added || null,
      remembered: !!a.token, usable: !!a.token || session.has(`${x.id}\n${a.host}`) })),
  });

  function check({ name, email }) {
    if (!clean(name) || !clean(email)) throw Object.assign(new Error('name and email'), { code: 'IDENTITY_INCOMPLETE' });
    if (!/^[^\s@]+@[^\s@]+$/.test(clean(email))) throw Object.assign(new Error('email'), { code: 'BAD_EMAIL' });
  }

  const api = {
    /** Every identity, the default one first. */
    list() { return load().map(shown).sort((a, b) => Number(b.default) - Number(a.default)); },

    get(id) { const x = find(id); return x ? shown(x) : null; },

    /** The default identity (or the first), null when there is none. */
    defaultId() { const l = load(); return (l.find((x) => x.default) || l[0])?.id || null; },

    canEncrypt: () => !!canEncrypt(),

    /** A new identity (the first one is the default). */
    add({ label, name, email }) {
      check({ name, email });
      const l = load();
      const x = { id: crypto.randomBytes(6).toString('hex'), label: clean(label) || clean(name), name: clean(name), email: clean(email),
                  default: !l.length, accounts: [] };
      l.push(x);
      save();
      return shown(x);
    },

    update(id, { label, name, email }) {
      const x = must(id);
      check({ name: name ?? x.name, email: email ?? x.email });
      if (name !== undefined) x.name = clean(name);
      if (email !== undefined) x.email = clean(email);
      if (label !== undefined) x.label = clean(label) || x.name;
      save();
      return shown(x);
    },

    remove(id) {
      const l = load();
      const i = l.findIndex((x) => x.id === id);
      if (i < 0) return;
      const [x] = l.splice(i, 1);
      for (const a of x.accounts || []) session.delete(`${id}\n${a.host}`);
      if (x.default && l.length) l[0].default = true;
      save();
    },

    setDefault(id) {
      must(id);
      for (const x of load()) x.default = x.id === id;
      save();
    },

    /**
     * The access of an identity to a host: user and token. `remember` false, or a computer that
     * cannot encrypt: the token is kept in memory only. Replaces an access to the same host.
     */
    addAccount(id, { host, user, token, remember = true }) {
      const x = must(id);
      const h = normHost(host);
      if (!h || !clean(token)) throw Object.assign(new Error('host and token'), { code: 'ACCOUNT_INCOMPLETE' });
      const keep = remember && canEncrypt() && encrypt;
      x.accounts = (x.accounts || []).filter((a) => a.host !== h);
      x.accounts.push({ host: h, user: clean(user), token: keep ? encrypt(clean(token)) : null, added: now().toISOString() });
      x.accounts.sort((a, b) => a.host.localeCompare(b.host));
      if (keep) session.delete(`${id}\n${h}`); else session.set(`${id}\n${h}`, clean(token));
      save();
      return shown(x);
    },

    removeAccount(id, host) {
      const x = must(id);
      const h = normHost(host);
      x.accounts = (x.accounts || []).filter((a) => a.host !== h);
      session.delete(`${id}\n${h}`);
      save();
      return shown(x);
    },

    /** User and token of an identity for a host, or null. */
    credentials(id, host) {
      const x = find(id);
      const h = normHost(host);
      const a = x && (x.accounts || []).find((y) => y.host === h);
      if (!a) return null;
      let token = session.get(`${id}\n${h}`) || null;
      if (!token && a.token && decrypt) { try { token = decrypt(a.token); } catch { token = null; } }
      return token ? { user: a.user, token } : null;
    },

    /**
     * The identity of a project's repository: the one chosen (`chosen`, its id), else one with the
     * same email as the repository's own identity ({name, email}); null when none fits.
     */
    resolve(chosen, repoIdentity = null) {
      if (chosen && find(chosen)) return chosen;
      const email = clean(repoIdentity?.email).toLowerCase();
      if (!email) return null;
      const same = load().filter((x) => x.email.toLowerCase() === email);
      return (same.find((x) => x.name === clean(repoIdentity?.name)) || same[0])?.id || null;
    },

    /** With no identity yet, the one of git's global configuration becomes the first. */
    importGlobal({ name, email } = {}) {
      if (load().length || !clean(name) || !clean(email)) return null;
      try { return api.add({ name, email }); } catch { return null; }
    },
  };
  return api;
}
