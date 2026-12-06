// PDF export: the document is laid out by a hidden window (dist/renderer/export.html) with the
// same renderer as the preview, then printed with Chromium. Header and footer are Chromium's
// print header/footer templates (HTML, with page numbers); the cover page, when the template has
// one, is printed separately without header/footer and placed in front with pdf-lib.
import { BrowserWindow, ipcMain, app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRef } from 'pdf-lib';
import { metaText } from '../shared/frontmatter.js';
import { resolveMeta, templateIdOf } from '../shared/metadata.js';
import { loadTemplate } from './templates.js';
import { findProjectRoot } from './project.js';

const jobs = new Map();

// Chromium draws header and footer in a separate context where the page's web fonts are not
// loaded: the bundled families they use are embedded as data URIs (latin subset).
const FONT_FILES = { 'Inter': 'inter', 'Source Serif 4': 'source-serif-4', 'Karla': 'karla', 'Rubik': 'rubik',
                     'JetBrains Mono': 'jetbrains-mono', 'Roboto': 'roboto' };
const fontCache = new Map();
function embedFonts(html) {
  if (html === '<span></span>') return html;
  let css = '';
  for (const [family, slug] of Object.entries(FONT_FILES)) {
    if (!html.includes(family)) continue;
    for (const [weight, style] of [['400', 'normal'], ['700', 'normal'], ['400', 'italic'], ['500', 'normal']]) {
      const file = path.join(app.getAppPath(), 'dist/fonts', `${slug}-latin-${weight}-${style}.woff2`);
      if (!fontCache.has(file)) fontCache.set(file, fs.existsSync(file) ? fs.readFileSync(file).toString('base64') : '');
      const b64 = fontCache.get(file);
      if (b64) css += `@font-face{font-family:"${family}";font-weight:${weight};font-style:${style};src:url(data:font/woff2;base64,${b64}) format("woff2");}`;
    }
  }
  return css ? `<style>${css}</style>${html}` : html;
}
const MM_PER_IN = 25.4;

ipcMain.handle('export:get-job', (e) => jobs.get(e.sender.id)?.job ?? null);
ipcMain.on('export:ready', (e, info) => jobs.get(e.sender.id)?.resolve(info));
ipcMain.on('export:error', (e, msg) => jobs.get(e.sender.id)?.reject(new Error(msg)));

function layoutWindow(job) {
  const win = new BrowserWindow({
    show: false, width: 1000, height: 1400,
    webPreferences: { preload: path.join(app.getAppPath(), 'dist/preload/export-preload.js'),
                      sandbox: true, contextIsolation: true, spellcheck: false },
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out laying out the document')), 90_000);
    jobs.set(win.webContents.id, {
      job,
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
  });
  const id = win.webContents.id;
  win.on('closed', () => jobs.delete(id));
  win.loadFile(path.join(app.getAppPath(), 'dist/renderer/export.html'));
  return { win, done };
}

/** Lays out and prints the document body (with header and footer). */
async function printBody(job) {
  const body = layoutWindow(job);
  try {
    const info = await body.done;
    const m = info.page.margin;
    const pdf = await body.win.webContents.printToPDF({
      printBackground: true,
      pageSize: { width: info.page.width / MM_PER_IN, height: info.page.height / MM_PER_IN },
      margins: { top: m.top / MM_PER_IN, right: m.right / MM_PER_IN, bottom: m.bottom / MM_PER_IN, left: m.left / MM_PER_IN },
      displayHeaderFooter: true,
      headerTemplate: embedFonts(info.headerTemplate),
      footerTemplate: embedFonts(info.footerTemplate),
      preferCSSPageSize: false,
      generateDocumentOutline: true,
      generateTaggedPDF: true,
    });
    return { info, pdf };
  } finally {
    body.win.destroy();
  }
}

const norm = (s) => String(s).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Page number (1-based, as printed in the footer) of each contents entry, read from the bookmarks
 * Chromium writes for the headings. Entries are matched in document order by their text.
 */
async function headingPages(pdfBytes, entries) {
  const doc = await PDFDocument.load(pdfBytes);
  const pageIndex = new Map(doc.getPages().map((p, i) => [p.ref.toString(), i + 1]));
  const outlines = doc.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
  const marks = [];
  const walk = (ref) => {
    for (let guard = 0; ref && guard < 10000; guard++) {
      const item = doc.context.lookup(ref, PDFDict);
      const title = item.lookup(PDFName.of('Title'));
      let dest = item.lookup(PDFName.of('Dest'));
      if (!dest) {
        const action = item.lookupMaybe(PDFName.of('A'), PDFDict);
        dest = action?.lookup(PDFName.of('D'));
      }
      const pageRef = dest instanceof PDFArray ? dest.get(0) : null;
      marks.push({ title: norm(title?.decodeText?.() ?? ''), page: pageRef instanceof PDFRef ? pageIndex.get(pageRef.toString()) : null });
      const first = item.get(PDFName.of('First'));
      if (first) walk(first);
      ref = item.get(PDFName.of('Next'));
    }
  };
  const first = outlines?.get(PDFName.of('First'));
  if (first) walk(first);

  let k = 0;
  return entries.map((text) => {
    const want = norm(text);
    for (let j = k; j < marks.length; j++) {
      if (marks[j].title === want || marks[j].title.endsWith(` ${want}`)) { k = j + 1; return marks[j].page || null; }
    }
    return null;
  });
}

/**
 * @param {{markdown: string, filePath?: string, templateId?: string, outPath: string, lang: string,
 *   forceTemplate?: boolean, layers?: object[], working?: boolean}} opts
 *   The metadata key `template:` wins over templateId unless forceTemplate is set; layers: metadata
 *   from outside the file (see shared/metadata.js); working: changed since its last version;
 *   projectRoot: whose project templates count (default: the project of filePath).
 * @returns {Promise<string>} the PDF path
 */
export async function exportPdf({ markdown, filePath, templateId, outPath, lang, forceTemplate = false, layers = [], working = false,
  projectRoot = filePath ? findProjectRoot(filePath) : null }) {
  const { meta } = resolveMeta(markdown, layers);
  const template = loadTemplate(forceTemplate ? templateId : templateIdOf(meta, templateId), projectRoot);
  const base = { markdown, filePath: filePath || '', template, lang, layers, working };

  let { info, pdf: bodyPdf } = await printBody({ ...base, mode: 'body' });
  // contents with page numbers: find each entry's page in the PDF bookmarks, then lay out again
  if (info.toc?.length) {
    const pages = await headingPages(bodyPdf, info.toc);
    if (pages.some(Boolean)) ({ info, pdf: bodyPdf } = await printBody({ ...base, mode: 'body', tocPages: pages }));
  }

  const doc = await PDFDocument.load(bodyPdf);
  if (info.cover) {
    const cover = layoutWindow({ ...base, mode: 'cover' });
    try {
      await cover.done;
      const coverPdf = await cover.win.webContents.printToPDF({
        printBackground: true,
        pageSize: { width: info.page.width / MM_PER_IN, height: info.page.height / MM_PER_IN },
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        pageRanges: '1',
        preferCSSPageSize: false,
      });
      const src = await PDFDocument.load(coverPdf);
      const [page] = await doc.copyPages(src, [0]);
      doc.insertPage(0, page);
    } finally {
      cover.win.destroy();
    }
  }

  if (info.title) doc.setTitle(info.title, { showInWindowTitleBar: true });
  if (info.author) doc.setAuthor(info.author);
  if (info.subject) doc.setSubject(info.subject);
  if (info.keywords?.length) doc.setKeywords(info.keywords);
  doc.setCreator(`mdQuillPress ${app.getVersion()} (template: ${template.manifest.name})`);
  doc.setProducer('mdQuillPress (Chromium, pdf-lib)');
  if (lang) doc.setLanguage(metaText(meta.lang) || lang);

  const bytes = await doc.save();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, bytes);
  return outPath;
}
