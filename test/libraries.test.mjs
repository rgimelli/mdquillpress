// Shared template libraries against a bare repository on disk: add, publish, sync (server wins), refused writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createGit } from '../src/main/git.js';
import { createLibraries, nameFromUrl } from '../src/main/libraries.js';
import { scopeDirs, listIn, findIn } from '../src/main/template-store.js';

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function setup() {
  const server = path.join(tmp('qp-lib-srv-'), 'team.git');
  sh(os.tmpdir(), 'init', '--quiet', '--bare', '--initial-branch=main', server);
  const git = createGit({ isTrusted: () => true });
  const mk = () => {
    let saved = [];
    return createLibraries({ git, dir: tmp('qp-lib-'), get: () => saved, set: (l) => { saved = l; }, trust: () => {},
      identity: () => ({ id: 'me', name: 'Tester', email: 't@example.com' }) });
  };
  return { server, git, mk };
}
const writeDocTemplate = (root, id, name) => {
  fs.mkdirSync(path.join(root, 'documents', id), { recursive: true });
  fs.writeFileSync(path.join(root, 'documents', id, 'template.yml'), `name: ${name}\n`);
  fs.writeFileSync(path.join(root, 'documents', id, 'template.md'), '# {{title}}\n');
};

test('name from the address', () => {
  assert.equal(nameFromUrl('https://git.example.com/acme/qa-templates.git'), 'qa-templates');
  assert.equal(nameFromUrl('git@host:acme/lib.git'), 'lib');
  assert.equal(nameFromUrl('/srv/git/team/'), 'team');
});

test('an empty library: first template sent, a second computer gets it, lookup finds it', async () => {
  const { server, mk } = setup();
  const a = mk();
  const lib = await a.add({ url: server, identityId: 'me' });
  assert.equal(lib.name, 'team');
  writeDocTemplate(a.rootOf(lib.id), 'offer', 'Offer');
  assert.equal(await a.publish(lib.id), 'sent');
  assert.equal(await a.publish(lib.id), 'none');

  const b = mk();
  const lb = await b.add({ url: server, identityId: 'me' });
  const dirs = scopeDirs({ builtInRoot: tmp('qp-b-'), userRoot: tmp('qp-u-'), libraries: b.roots() }, 'documents');
  const l = listIn(dirs, 'documents', 'en');
  assert.deepEqual(l.map((x) => [x.id, x.scope, x.libraryName]), [['offer', 'library', 'team']]);
  assert.equal(findIn(dirs, 'offer', 'documents', `library:${lb.id}`).library, lb.id);
  assert.equal(findIn(dirs, 'offer', 'documents', 'library:other'), null);
});

test('the server wins: local edits not sent are dropped on sync; a rejected push goes back too', async () => {
  const { server, mk } = setup();
  const a = mk(); const b = mk();
  const la = await a.add({ url: server, identityId: 'me' });
  writeDocTemplate(a.rootOf(la.id), 'one', 'One');
  assert.equal(await a.publish(la.id), 'sent');
  const lb = await b.add({ url: server, identityId: 'me' });

  // A changes and sends; B changed the same template meanwhile and sends late: refused, B gets A's
  writeDocTemplate(a.rootOf(la.id), 'one', 'One by A');
  assert.equal(await a.publish(la.id), 'sent');
  writeDocTemplate(b.rootOf(lb.id), 'one', 'One by B');
  assert.equal(await b.publish(lb.id), 'REJECTED');
  assert.equal(b.list()[0].error, 'REJECTED');
  assert.equal(fs.readFileSync(path.join(b.rootOf(lb.id), 'documents', 'one', 'template.yml'), 'utf8'), 'name: One by A\n');
  assert.equal(b.writable(lb.id), true);

  // an untracked file is dropped by sync
  fs.writeFileSync(path.join(b.rootOf(lb.id), 'stray.txt'), 'x');
  assert.equal(await b.sync(lb.id), true);
  assert.ok(!fs.existsSync(path.join(b.rootOf(lb.id), 'stray.txt')));
  assert.equal(b.list()[0].error, null);
});

test('library.yml names it; remove deletes the clone; a bad address leaves nothing', async () => {
  const { server, mk } = setup();
  const a = mk();
  const la = await a.add({ url: server, identityId: 'me' });
  fs.writeFileSync(path.join(a.rootOf(la.id), 'library.yml'), 'name: Modelli QA\n');
  await a.publish(la.id);
  const b = mk();
  const lb = await b.add({ url: server });
  assert.equal(lb.name, 'Modelli QA');
  await assert.rejects(b.add({ url: server }), { code: 'EXISTS' });
  await assert.rejects(b.add({ url: path.join(os.tmpdir(), 'qp-no-such-repo.git') }));
  assert.equal(b.list().length, 1);
  b.remove(lb.id);
  assert.equal(b.list().length, 0);
  assert.ok(!fs.existsSync(b.rootOf(lb.id)));
});
