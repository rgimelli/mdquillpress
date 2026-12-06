// Output of the document composition for every fixture × built-in template × mode, compared with
// the copy saved in test/golden/. Refactorings must leave it unchanged; when a change to the
// output is intended, regenerate with `npm run test:update-golden` and review the diff.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { composeDocument, headerFooterHtml, exportFileName } from '../src/shared/layout.js';
import { root, builtInTemplateIds, loadBuiltIn, documents, freezeClock } from './helpers.mjs';

const UPDATE = process.env.UPDATE_GOLDEN === '1';
const goldenDir = path.join(root, 'test/golden');

function snapshot(doc, template) {
  const base = { markdown: doc.markdown, template, filePath: `/docs/${doc.name}.md`, lang: 'en' };
  const out = {};
  for (const mode of ['preview', 'body', 'cover']) {
    const r = composeDocument({ ...base, mode });
    out[mode] = { html: r.html, coverHtml: r.coverHtml ?? null, watermark: r.watermark ?? null, layout: r.layout, page: r.page };
    if (mode === 'body') {
      out.header = headerFooterHtml('header', r.layout.header, r.ctx, r.page);
      out.footer = headerFooterHtml('footer', r.layout.footer, r.ctx, r.page);
      out.toc = r.result.toc.map((h) => h.text);
      out.title = r.result.title;
      out.error = r.result.error;
    }
  }
  out.fileName = exportFileName(base);
  return out;
}

for (const doc of documents()) {
  for (const id of builtInTemplateIds()) {
    test(`golden: ${doc.name} × ${id}`, (t) => {
      freezeClock(t);
      const actual = JSON.parse(JSON.stringify(snapshot(doc, loadBuiltIn(id))));
      const file = path.join(goldenDir, `${doc.name}.${id}.json`);
      if (UPDATE) {
        fs.mkdirSync(goldenDir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(actual, null, 1) + '\n');
        return;
      }
      assert.ok(fs.existsSync(file), `missing ${path.relative(root, file)}: run npm run test:update-golden`);
      assert.deepEqual(actual, JSON.parse(fs.readFileSync(file, 'utf8')));
    });
  }
}
