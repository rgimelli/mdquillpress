// Template scopes: project, user (global) and built-in folders, lookup order, migration of the
// user templates saved by 1.4 and earlier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { root } from './helpers.mjs';
import { scopeDirs, listIn, findIn, uniqueIdIn, migrateUserTemplates, projectTemplatesDir } from '../src/main/template-store.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'qp-tpl-'));
const builtInRoot = path.join(root, 'templates');

function makeTemplate(dir, id, name) {
  fs.mkdirSync(path.join(dir, id), { recursive: true });
  fs.writeFileSync(path.join(dir, id, 'template.json'), JSON.stringify({ name }));
}

function setup() {
  const base = tmp();
  const userRoot = path.join(base, 'user', 'templates');
  const projectRoot = path.join(base, 'project');
  fs.mkdirSync(path.join(projectRoot, '.mdquill'), { recursive: true });
  return { base, userRoot, projectRoot };
}

test('built-in print templates are in templates/print', () => {
  const ids = listIn(scopeDirs({ builtInRoot, userRoot: tmp() })).map((x) => x.id);
  assert.deepEqual(ids.sort(), ['classic', 'corporate', 'modern']);
});

test('lookup order: project, then user, then built-in', () => {
  const { userRoot, projectRoot } = setup();
  makeTemplate(path.join(userRoot, 'print'), 'modern', 'My Modern');
  makeTemplate(path.join(userRoot, 'print'), 'letter', 'Letter');
  makeTemplate(projectTemplatesDir(projectRoot), 'letter', 'Project Letter');
  const dirs = scopeDirs({ builtInRoot, userRoot, projectRoot });

  assert.equal(findIn(dirs, 'letter').scope, 'project');
  assert.equal(findIn(dirs, 'modern').scope, 'user');
  assert.equal(findIn(dirs, 'classic').scope, 'builtin');
  assert.equal(findIn(dirs, 'classic').builtIn, true);
  assert.equal(findIn(dirs, 'letter', 'print', 'user').dir, path.join(userRoot, 'print', 'letter'));
  assert.equal(findIn(dirs, 'missing'), null);
  assert.equal(findIn(dirs, '../print/modern'), null);
  assert.equal(findIn(dirs, '..'), null);

  // without the project, its templates are not there
  const global = scopeDirs({ builtInRoot, userRoot });
  assert.equal(findIn(global, 'letter').scope, 'user');
});

test('list: one entry per id, by scope, with the scopes it hides', () => {
  const { userRoot, projectRoot } = setup();
  makeTemplate(path.join(userRoot, 'print'), 'modern', 'My Modern');
  makeTemplate(projectTemplatesDir(projectRoot), 'modern', 'QA Modern');
  makeTemplate(projectTemplatesDir(projectRoot), 'alpha', 'Alpha');
  fs.mkdirSync(path.join(projectTemplatesDir(projectRoot), 'not-a-template'));
  const list = listIn(scopeDirs({ builtInRoot, userRoot, projectRoot }));
  assert.deepEqual(list.map((x) => [x.scope, x.id]), [
    ['project', 'alpha'], ['project', 'modern'], ['builtin', 'classic'], ['builtin', 'corporate'],
  ]);
  const modern = list.find((x) => x.id === 'modern');
  assert.equal(modern.name, 'QA Modern');
  assert.deepEqual(modern.shadows, ['user', 'builtin']);
  assert.equal('manifest' in modern, false);
});

test('a new id is free in every scope', () => {
  const { userRoot, projectRoot } = setup();
  makeTemplate(projectTemplatesDir(projectRoot), 'report', 'Report');
  const dirs = scopeDirs({ builtInRoot, userRoot, projectRoot });
  assert.equal(uniqueIdIn(dirs, 'Report'), 'report-2');
  assert.equal(uniqueIdIn(dirs, 'Modern'), 'modern-2');
  assert.equal(uniqueIdIn(dirs, 'Relazione Qualità'), 'relazione-qualita');
  assert.equal(uniqueIdIn(dirs, '***'), 'template');
});

test('migration moves 1.4 user templates into print/, once', () => {
  const { userRoot } = setup();
  makeTemplate(userRoot, 'mine', 'Mine');
  makeTemplate(userRoot, 'print', 'A template called print');
  fs.mkdirSync(path.join(userRoot, 'stray'), { recursive: true });   // not a template: stays
  const moved = migrateUserTemplates(userRoot);
  assert.deepEqual(moved.map((m) => m.from).sort(), ['mine', 'print']);
  assert.ok(fs.existsSync(path.join(userRoot, 'print', 'mine', 'template.json')));
  assert.ok(fs.existsSync(path.join(userRoot, 'print', 'print', 'template.json')));
  assert.ok(fs.existsSync(path.join(userRoot, 'stray')));
  assert.ok(!fs.existsSync(path.join(userRoot, 'mine')));
  const names = listIn(scopeDirs({ builtInRoot, userRoot })).filter((x) => x.scope === 'user').map((x) => x.name).sort();
  assert.deepEqual(names, ['A template called print', 'Mine']);
  assert.deepEqual(migrateUserTemplates(userRoot), []);
});

test('migration keeps a template already in print/ and renames the newcomer', () => {
  const { userRoot } = setup();
  makeTemplate(path.join(userRoot, 'print'), 'mine', 'New layout');
  makeTemplate(userRoot, 'mine', 'Old layout');
  assert.deepEqual(migrateUserTemplates(userRoot), [{ from: 'mine', to: 'mine-2' }]);
  assert.ok(fs.existsSync(path.join(userRoot, 'print', 'mine-2')));
});

test('migration with no user folder does nothing', () => {
  assert.deepEqual(migrateUserTemplates(path.join(tmp(), 'none')), []);
});
