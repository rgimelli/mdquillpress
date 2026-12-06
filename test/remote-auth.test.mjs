// Sharing a project, phase 3: identities, and a server that asks for an access (HTTP with a token).
// The server is git http-backend behind a small Node server on this computer: the same on every
// system, no network needed. Runs with a temporary HOME, so the user's git configuration plays no part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createGit, GitError, hostOf, isHttpUrl, netError } from '../src/main/git.js';
import { createSync } from '../src/main/sync.js';
import { createIdentities } from '../src/main/identities.js';
import { createProject } from '../src/main/project.js';
import { makeT } from '../src/shared/i18n.js';

let hasGit = true;
try { execFileSync('git', ['--version']); } catch { hasGit = false; }
const skip = !hasGit;

const t = makeT('en');
const tmp = (name) => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `qp-auth-${name}-`)));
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

/**
 * A git server over HTTP: repositories under `root`, users {name: {token, write}}. No or wrong
 * credentials → 401; a user without write who pushes → 403; a repository not there → 404.
 * Records the Authorization headers it got.
 */
async function gitServer(tt, users) {
  const root = tmp('srv');
  const seen = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const auth = req.headers.authorization || '';
    seen.push(auth);
    const [user, token] = auth.startsWith('Basic ') ? Buffer.from(auth.slice(6), 'base64').toString().split(':') : [];
    const u = users[user];
    if (!u || u.token !== token) { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="git"' }); res.end(); return; }
    const pushing = url.searchParams.get('service') === 'git-receive-pack' || url.pathname.endsWith('/git-receive-pack');
    if (pushing && !u.write) { res.writeHead(403); res.end('read only'); return; }
    const repo = url.pathname.split('/')[1];
    if (!fs.existsSync(path.join(root, repo))) { res.writeHead(404); res.end(); return; }
    const cgi = spawn('git', ['http-backend'], { env: {
      ...process.env, GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: '1', PATH_INFO: url.pathname, REMOTE_USER: user,
      REQUEST_METHOD: req.method, QUERY_STRING: url.search.slice(1), CONTENT_TYPE: req.headers['content-type'] || '',
      HTTP_CONTENT_ENCODING: req.headers['content-encoding'] || '', HTTP_GIT_PROTOCOL: req.headers['git-protocol'] || '',
    } });
    req.pipe(cgi.stdin);
    const chunks = [];
    cgi.stdout.on('data', (c) => chunks.push(c));
    cgi.on('close', () => {
      const out = Buffer.concat(chunks);
      const end = out.indexOf('\r\n\r\n');
      const headers = {};
      let status = 200;
      for (const line of out.subarray(0, end).toString().split('\r\n')) {
        const [k, ...v] = line.split(':');
        if (/^status$/i.test(k)) status = parseInt(v.join(':'), 10); else if (k) headers[k] = v.join(':').trim();
      }
      res.writeHead(status, headers);
      res.end(out.subarray(end + 4));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  tt.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const bare = (name) => {
    execFileSync('git', ['init', '--bare', '--quiet', '--initial-branch=main', path.join(root, name)]);
    return `${base}/${name}`;
  };
  return { base, bare, seen };
}

function identitiesIn(dir) {
  // a stand-in for safeStorage: reversible, and never the token as it is
  return createIdentities({ file: path.join(dir, 'identities.json'), canEncrypt: () => true,
    encrypt: (s) => Buffer.from(`enc:${s}`).toString('base64'),
    decrypt: (b) => { const v = Buffer.from(b, 'base64').toString(); if (!v.startsWith('enc:')) throw new Error('bad'); return v.slice(4); } });
}

/** One person, with identities; credentials resolved as main.js does. */
function person(dir) {
  const trusted = new Set();
  const ids = identitiesIn(dir);
  const git = createGit({
    isTrusted: (r) => trusted.has(r),
    credentials: async ({ url, root, identity }) => {
      const id = identity || (root ? ids.resolve(await git.configGet(root, 'mdquill.identity'), await git.identity(root)) : null);
      return id ? ids.credentials(id, hostOf(url)) : null;
    },
  });
  const sync = createSync({ git, t, gitInfo: () => ({ gitPath: 'git', version: '2.46.0', source: 'system' }),
                            isTrusted: (r) => trusted.has(r), trust: (r) => trusted.add(r) });
  return { git, sync, ids, trusted };
}

// ------------------------------------------------------------------ identities
test('identities: add, default, accounts encrypted, session only, resolve', () => {
  const dir = tmp('ids');
  const ids = identitiesIn(dir);
  assert.throws(() => ids.add({ name: 'Anna', email: 'nope' }), (e) => e.code === 'BAD_EMAIL');
  const work = ids.add({ label: 'Studio', name: 'Anna Rossi', email: 'anna@studio.it' });
  const home = ids.add({ name: 'Anna', email: 'anna@example.com' });
  assert.equal(ids.defaultId(), work.id, 'the first is the default');
  assert.equal(ids.list()[0].label, 'Studio');
  assert.equal(home.label, 'Anna', 'no label: the name');

  ids.addAccount(work.id, { host: 'GitHub.com', user: 'anna-r', token: 'ghp_secret' });
  const onDisk = fs.readFileSync(path.join(dir, 'identities.json'), 'utf8');
  assert.ok(!onDisk.includes('ghp_secret'), 'the token is not on disk as it is');
  assert.deepEqual(ids.credentials(work.id, 'github.com'), { user: 'anna-r', token: 'ghp_secret' });
  assert.equal(ids.credentials(home.id, 'github.com'), null, 'accesses belong to one identity');

  ids.addAccount(home.id, { host: 'gitlab.com', user: 'a', token: 'glpat', remember: false });
  assert.ok(!fs.readFileSync(path.join(dir, 'identities.json'), 'utf8').includes('glpat'));
  assert.deepEqual(ids.credentials(home.id, 'gitlab.com'), { user: 'a', token: 'glpat' });
  const again = identitiesIn(dir);           // the app started again
  assert.equal(again.credentials(home.id, 'gitlab.com'), null, 'not remembered: gone');
  assert.deepEqual(again.credentials(work.id, 'github.com'), { user: 'anna-r', token: 'ghp_secret' });
  assert.equal(again.get(home.id).accounts[0].usable, false);

  assert.equal(ids.resolve(home.id, { name: 'X', email: 'anna@studio.it' }), home.id, 'the chosen one');
  assert.equal(ids.resolve('', { name: 'Whoever', email: 'ANNA@studio.it' }), work.id, 'else by email');
  assert.equal(ids.resolve('gone', { email: 'other@example.com' }), null);

  ids.setDefault(home.id);
  assert.equal(ids.defaultId(), home.id);
  ids.remove(home.id);
  assert.equal(ids.defaultId(), work.id, 'removing the default makes another one default');
  ids.removeAccount(work.id, 'github.com');
  assert.equal(ids.credentials(work.id, 'github.com'), null);

  const none = identitiesIn(tmp('ids2'));
  assert.equal(none.importGlobal({ name: 'Nobody', email: 'nobody@example.com' }).label, 'Nobody');
  assert.equal(none.importGlobal({ name: 'Other', email: 'o@example.com' }), null, 'only when there is none');
});

test('identities: a computer that cannot encrypt keeps tokens in memory only', () => {
  const dir = tmp('ids3');
  const ids = createIdentities({ file: path.join(dir, 'identities.json'), canEncrypt: () => false });
  const x = ids.add({ name: 'Anna', email: 'anna@example.com' });
  ids.addAccount(x.id, { host: 'github.com', user: 'a', token: 'zz-secret-zz' });
  assert.ok(!fs.readFileSync(path.join(dir, 'identities.json'), 'utf8').includes('zz-secret-zz'));
  assert.deepEqual(ids.credentials(x.id, 'github.com'), { user: 'a', token: 'zz-secret-zz' });
  assert.equal(ids.get(x.id).accounts[0].remembered, false);
});

// ------------------------------------------------------------------ errors of a remote
test('addresses and errors of a remote, from git and ssh words', () => {
  assert.equal(hostOf('https://GitHub.com/team/p.git'), 'github.com');
  assert.equal(hostOf('git@gitlab.example.it:team/p.git'), 'gitlab.example.it');
  assert.equal(hostOf('ssh://git@host:2222/p.git'), 'host:2222');
  assert.equal(hostOf('/Volumes/NAS/p.git'), null);
  assert.ok(isHttpUrl('https://x/y') && !isHttpUrl('git@x:y'));
  const code = (stderr) => netError(new GitError('failed', 'FAILED', stderr), 'https://github.com/a/b.git').code;
  assert.equal(code("fatal: could not read Username for 'https://github.com': terminal prompts disabled"), 'AUTH');
  assert.equal(code("remote: Invalid username or password.\nfatal: Authentication failed for 'https://github.com/a/b.git/'"), 'AUTH');
  assert.equal(code("remote: Permission to a/b.git denied to anna.\nfatal: unable to access 'https://github.com/a/b.git/': The requested URL returned error: 403"), 'FORBIDDEN');
  assert.equal(code("remote: Repository not found.\nfatal: repository 'https://github.com/a/b.git/' not found"), 'MISSING');
  assert.equal(code("fatal: unable to access 'https://github.com/a/b.git/': Could not resolve host: github.com"), 'HOST');
  assert.equal(code("fatal: unable to access 'https://github.com/a/b.git/': Failed to connect to github.com port 443"), 'NETWORK');
  assert.equal(code('Host key verification failed.\nfatal: Could not read from remote repository.'), 'HOST_KEY');
  assert.equal(code('git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.'), 'SSH_AUTH');
  assert.equal(code('error: something else entirely'), 'FAILED');
  const e = netError(new GitError('failed', 'FAILED', 'fatal: Authentication failed'), 'https://GitHub.com/a/b.git');
  assert.equal(e.host, 'github.com');
  assert.equal(netError(new GitError('x', 'UNTRUSTED'), 'https://github.com/a').code, 'UNTRUSTED', 'other errors stay');
});

// ------------------------------------------------------------------ a server that asks for an access
test('server with tokens: refused without, clone and sync with the identity\'s access, read-only push forbidden', { skip }, async (tt) => {
  withHome(tt);
  const srv = await gitServer(tt, { anna: { token: 'tok-anna', write: true }, rita: { token: 'tok-rita', write: false } });
  const url = srv.bare('shared.git');
  const host = hostOf(url);

  // Anna's project, linked to the server: first without an access
  const anna = person(tmp('anna-data'));
  const a = tmp('anna');
  createProject(a, { name: 'Shared' });
  write(path.join(a, 'index.md'), '# Home\n');
  const studio = anna.ids.add({ label: 'Studio', name: 'Anna', email: 'anna@studio.it' });
  await anna.sync.enable(a, studio);
  assert.equal(await anna.sync.identityId(a), studio.id, 'the project works with the identity');
  await assert.rejects(anna.git.lsRemote(url), (e) => e.code === 'AUTH' && e.host === host);
  await assert.rejects(anna.git.lsRemote(url, { creds: { user: 'anna', token: 'wrong' } }), (e) => e.code === 'AUTH');
  await assert.rejects(anna.sync.connect(a, url), (e) => e.code === 'AUTH');
  assert.equal(await anna.git.remoteUrl(a), null, 'a link that could not be read is taken back');

  // the access, tried on the repository, then kept: linking sends the project
  await anna.git.lsRemote(url, { creds: { user: 'anna', token: 'tok-anna' } });
  anna.ids.addAccount(studio.id, { host, user: 'anna', token: 'tok-anna' });
  const linked = await anna.sync.connect(a, url);
  assert.equal(linked.state.upstream, 'origin/main');
  assert.ok(srv.seen.some((h) => h === `Basic ${Buffer.from('anna:tok-anna').toString('base64')}`), 'the token went as a header');

  // Bruno clones with an identity of his; then a change goes both ways
  const bruno = person(tmp('bruno-data'));
  const mine = bruno.ids.add({ name: 'Bruno', email: 'bruno@studio.it' });
  await assert.rejects(bruno.sync.clone(url, tmp('b0'), 'p', mine), (e) => e.code === 'AUTH', 'no access yet');
  bruno.ids.addAccount(mine.id, { host, user: 'anna', token: 'tok-anna' });
  const { root: b } = await bruno.sync.clone(url, tmp('b'), 'p', mine);
  assert.equal(await bruno.sync.identityId(b), mine.id);
  assert.equal((await bruno.git.identity(b)).email, 'bruno@studio.it', 'commits are signed by the identity');
  write(path.join(b, 'index.md'), '# Home\n\nBruno.\n');
  await bruno.sync.synchronize(b);
  await anna.sync.synchronize(a);
  assert.match(fs.readFileSync(path.join(a, 'index.md'), 'utf8'), /Bruno/);

  // Rita can read, not write
  const rita = person(tmp('rita-data'));
  const ro = rita.ids.add({ name: 'Rita', email: 'rita@studio.it' });
  rita.ids.addAccount(ro.id, { host, user: 'rita', token: 'tok-rita' });
  const { root: r } = await rita.sync.clone(url, tmp('r'), 'p', ro);
  write(path.join(r, 'index.md'), '# Home\n\nRita.\n');
  await assert.rejects(rita.sync.synchronize(r), (e) => e.code === 'FORBIDDEN');

  // another identity for the project: its (missing) access is used
  const other = anna.ids.add({ name: 'Anna', email: 'anna@example.com' });
  await anna.sync.setIdentity(a, other);
  assert.equal((await anna.git.identity(a)).email, 'anna@example.com');
  await assert.rejects(anna.sync.synchronize(a), (e) => e.code === 'AUTH');
});

test('server errors: a repository not there, a server not reachable', { skip }, async (tt) => {
  withHome(tt);
  const srv = await gitServer(tt, { anna: { token: 'tok', write: true } });
  const git = createGit({ isTrusted: () => true });
  await assert.rejects(git.lsRemote(`${srv.base}/nothing.git`, { creds: { user: 'anna', token: 'tok' } }), (e) => e.code === 'MISSING');
  const closed = http.createServer();
  await new Promise((r) => closed.listen(0, '127.0.0.1', r));
  const port = closed.address().port;
  await new Promise((r) => closed.close(r));
  await assert.rejects(git.lsRemote(`http://127.0.0.1:${port}/x.git`), (e) => e.code === 'NETWORK');
});
