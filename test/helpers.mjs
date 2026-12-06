// Shared helpers for the tests: built-in templates loaded from templates/print/, the documents used
// as fixtures, and a fixed clock so that {{today}} and {{isodate}} give the same text every run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTemplateFrom } from '../src/main/template-files.js';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FIXED_NOW = new Date('2026-01-15T10:00:00Z');

export const builtInTemplateIds = () => fs.readdirSync(path.join(root, 'templates', 'print'), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => d.name).sort();

export const loadBuiltIn = (id) => loadTemplateFrom({ id, dir: path.join(root, 'templates', 'print', id), builtIn: true, scope: 'builtin' });

/** [{name, path, markdown}]: the two user guides and every test/fixtures/*.md */
export function documents() {
  const files = [path.join(root, 'samples/guide.md'), path.join(root, 'samples/guida.md'),
    ...fs.readdirSync(path.join(root, 'test/fixtures')).filter((f) => f.endsWith('.md')).sort()
      .map((f) => path.join(root, 'test/fixtures', f))];
  return files.map((p) => ({ name: path.basename(p, '.md'), path: p, markdown: fs.readFileSync(p, 'utf8') }));
}

/** Freezes Date for the duration of a test (node:test `t`). */
export function freezeClock(t) {
  t.mock.timers.enable({ apis: ['Date'], now: FIXED_NOW });
}
