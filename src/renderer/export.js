// Hidden layout window for the PDF export: renders the job from the main process, waits for
// diagrams, fonts and images, then reports the page setup and header/footer templates.
import DOMPurify from 'dompurify';
import { composeDocument, headerFooterHtml, dirUrl } from '../shared/layout.js';
import { metaText } from '../shared/frontmatter.js';
import { sanitizeConfig, renderMermaid, waitForImages } from './dom-utils.js';

async function main() {
  const job = await window.qpExport.getJob();
  if (!job) throw new Error('No export job');
  const { template, mode } = job;

  const base = document.createElement('base');
  base.href = job.filePath ? dirUrl(job.filePath) : document.baseURI;
  document.head.prepend(base);

  const doc = composeDocument({ markdown: job.markdown, template, filePath: job.filePath, lang: job.lang, mode, layers: job.layers || [],
                                sanitize: (h) => DOMPurify.sanitize(h, sanitizeConfig), tocPages: job.tocPages || null, working: !!job.working });
  const { page, layout, ctx, result } = doc;

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = template.cssUrl;
  const cssLoaded = new Promise((res) => { link.onload = res; link.onerror = res; });
  document.head.append(link);

  const style = document.createElement('style');
  const m = page.margin;
  style.textContent = mode === 'cover'
    ? `@page { size: ${page.width}mm ${page.height}mm; margin: 0; } html, body { margin: 0; }
       .qp-cover { width: ${page.width}mm; height: ${page.height}mm; }`
    : `@page { size: ${page.width}mm ${page.height}mm; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; }
       :root { --qp-page-width: ${page.width}mm; --qp-page-height: ${page.height}mm;
               --qp-content-width: ${page.width - m.left - m.right}mm; --qp-content-height: ${page.height - m.top - m.bottom}mm; }`;
  document.head.append(style);
  for (const [k, uri] of Object.entries(template.assets || {})) document.documentElement.style.setProperty(`--qp-asset-${k}`, `url("${uri}")`);

  document.documentElement.lang = metaText(result.meta.lang) || job.lang || 'en';
  document.body.className = `qp-print ${mode === 'cover' ? 'qp-cover-page' : 'qp-body-page'} qp-template-${template.id}`;
  document.body.innerHTML = doc.html;
  document.title = result.title || '';

  await cssLoaded;
  const failed = await renderMermaid(document.body);
  if (failed) throw new Error(`Mermaid: ${failed} diagram(s) with errors`);
  await document.fonts.ready;
  await waitForImages(document.body);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  window.qpExport.ready({
    page,
    cover: mode === 'body' && layout.cover.enabled && !!template.coverHtml.trim(),
    headerTemplate: headerFooterHtml('header', layout.header, ctx, page),
    footerTemplate: headerFooterHtml('footer', layout.footer, ctx, page),
    toc: mode === 'body' && layout.toc.enabled && layout.toc.pageNumbers !== false ? result.toc.map((h) => h.text) : [],
    title: result.title || '',
    author: metaText(result.meta.author),
    subject: metaText(result.meta.subject || result.meta.description || result.meta.subtitle),
    keywords: [].concat(result.meta.keywords || []).map(metaText).filter(Boolean),
  });
}

main().catch((e) => window.qpExport.error(e?.message || e));
