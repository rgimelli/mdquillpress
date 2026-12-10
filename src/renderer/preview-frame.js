// Live preview, inside an iframe so the template's style sheet cannot touch the app's UI.
// Talks to the editor window with postMessage only.
import { renderMermaid } from './dom-utils.js';

const paper = document.getElementById('paper');
const tplLink = document.getElementById('template-css');
const pageVars = document.getElementById('page-vars');
let base = null;
let blocks = [];            // [{line, el}] sorted by line
let suppressScrollUntil = 0;
let renderSeq = 0;
let coverPage = null;
const coverWrap = document.getElementById('cover-wrap');
const cover = document.getElementById('cover');
const PX_PER_MM = 96 / 25.4;

/** The cover is laid out at full page size, then scaled down to fit the preview width. */
function fitCover() {
  if (!coverPage || coverWrap.hidden) return;
  const w = coverPage.width * PX_PER_MM;
  const h = coverPage.height * PX_PER_MM;
  // zoomed in, the cover keeps its size and the frame scrolls sideways, as the paper does
  const scale = zoomedIn() ? 1 : Math.min(1, (document.documentElement.clientWidth - 32) / w);
  cover.style.width = `${w}px`;
  cover.style.height = `${h}px`;
  cover.style.transform = `scale(${scale})`;
  coverWrap.style.width = `${w * scale}px`;
  coverWrap.style.height = `${h * scale}px`;
}

function post(msg) { window.parent.postMessage(msg, '*'); }

function collectBlocks() {
  blocks = [...paper.querySelectorAll('[data-line]')]
    .map((el) => ({ line: Number(el.dataset.line), el }))
    .filter((b) => b.el.offsetParent !== null)
    .sort((a, b) => a.line - b.line);
}

async function render(msg) {
  const seq = ++renderSeq;
  if (msg.baseHref) {
    if (!base) { base = document.createElement('base'); document.head.prepend(base); }
    base.href = msg.baseHref;
  } else if (base) { base.remove(); base = null; }
  if (msg.templateCssUrl && tplLink.getAttribute('href') !== msg.templateCssUrl) tplLink.href = msg.templateCssUrl;
  document.documentElement.classList.toggle('dark', !!msg.dark);
  document.body.className = `qp-preview qp-template-${msg.templateId || ''}`;
  const p = msg.page;
  if (p) {
    pageVars.textContent = `:root { --qp-page-width: ${p.width}mm; --qp-page-height: ${p.height}mm;
      --qp-content-width: ${p.width - p.margin.left - p.margin.right}mm;
      --qp-margin-top: ${Math.min(p.margin.top, 30)}mm; --qp-margin-right: ${p.margin.right}mm;
      --qp-margin-bottom: ${Math.min(p.margin.bottom, 30)}mm; --qp-margin-left: ${p.margin.left}mm; }`;
  }
  for (const [k, uri] of Object.entries(msg.assets || {})) document.documentElement.style.setProperty(`--qp-asset-${k}`, `url("${uri}")`);
  const y = window.scrollY;
  coverPage = p;
  coverWrap.hidden = !msg.coverHtml;
  cover.innerHTML = msg.coverHtml || '';
  fitCover();
  paper.innerHTML = msg.html;
  window.scrollTo(0, y);
  await renderMermaid(paper, { dark: false });
  if (seq !== renderSeq) return;
  collectBlocks();
  if (msg.scrollLine !== undefined) scrollToLine(msg.scrollLine);
}

function scrollToLine(line) {
  if (!blocks.length) collectBlocks();
  if (!blocks.length) return;
  let i = blocks.findIndex((b) => b.line > line);
  if (i === -1) i = blocks.length;
  const prev = blocks[i - 1];
  const next = blocks[i];
  const top = (el) => el.getBoundingClientRect().top + window.scrollY;
  let y;
  if (!prev) y = 0;
  else if (!next) y = top(prev.el);
  else {
    const f = (line - prev.line) / Math.max(1, next.line - prev.line);
    y = top(prev.el) + f * (top(next.el) - top(prev.el));
  }
  suppressScrollUntil = Date.now() + 250;
  window.scrollTo({ top: Math.max(0, y - 24), behavior: 'instant' });
}

function lineAtTop() {
  if (!blocks.length) return 0;
  const y = 30;
  let prev = blocks[0];
  for (const b of blocks) {
    const r = b.el.getBoundingClientRect();
    if (r.top > y) {
      const pt = prev.el.getBoundingClientRect().top;
      const f = r.top === pt ? 0 : Math.min(1, Math.max(0, (y - pt) / (r.top - pt)));
      return prev.line + f * (b.line - prev.line);
    }
    prev = b;
  }
  return prev.line;
}

window.addEventListener('message', (e) => {
  if (e.source !== window.parent) return;
  const msg = e.data || {};
  if (msg.type === 'render') render(msg);
  else if (msg.type === 'scrollToLine') scrollToLine(msg.line);
  else if (msg.type === 'zoom') setZoom(msg.zoom);
  else if (msg.type === 'reveal') {
    scrollToLine(msg.line);
    const b = [...blocks].reverse().find((x) => x.line <= msg.line);
    if (b) { b.el.classList.remove('qp-flash'); void b.el.offsetWidth; b.el.classList.add('qp-flash'); }
  }
});

window.addEventListener('scroll', () => {
  if (Date.now() < suppressScrollUntil) return;
  post({ type: 'scroll', line: lineAtTop() });
}, { passive: true });

window.addEventListener('resize', () => { fitCover(); collectBlocks(); });

// zoom (⌘+ / ⌘− in the editor window, settings.previewZoom): the whole frame, as a browser does,
// keeping the same line at the top
function zoomedIn() { return document.documentElement.classList.contains('qp-zoomed'); }
function setZoom(z) {
  const line = lineAtTop();
  document.documentElement.style.zoom = String(z);
  // above 100% the paper keeps its page width instead of shrinking to the pane: it scrolls sideways
  document.documentElement.classList.toggle('qp-zoomed', z > 1);
  fitCover();
  collectBlocks();
  if (window.scrollY > 0) scrollToLine(line);
}
// pinch on a trackpad, or Ctrl/⌘ + wheel: the window zooms the preview (not the page)
let wheelAcc = 0;
window.addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) < 40) return;
  post({ type: 'zoom-step', dir: wheelAcc < 0 ? 1 : -1 });
  wheelAcc = 0;
}, { passive: false });

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute('href');
  if (href.startsWith('#')) {
    const target = document.getElementById(decodeURIComponent(href.slice(1)));
    if (target) target.scrollIntoView({ block: 'start' });
  } else post({ type: 'link', href });
});

document.addEventListener('dblclick', (e) => {
  const el = e.target.closest('[data-line]');
  if (el) post({ type: 'reveal-source', line: Number(el.dataset.line) });
});

post({ type: 'frame-ready' });
