// The user guide window (Help › User Guide): help/<lang>.md, one chapter per "#" heading, with the
// chapters on the left, previous / next at the bottom and a search over every section.
import MarkdownIt from 'markdown-it';
import anchor from 'markdown-it-anchor';
import container from 'markdown-it-container';

const api = window.qpHelp;
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const slugify = (s) => fold(s).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

const md = new MarkdownIt({ html: false, linkify: false, typographer: false })
  .use(anchor, { slugify, level: [1, 2] })
  .use(container, 'tip', { render: (tokens, i) => (tokens[i].nesting === 1 ? '<div class="tip">\n' : '</div>\n') });

let chapters = [];          // [{ id, title, nodes: [Element], sections: [{ id, title }] }]
let strings = {};
let current = -1;
const LAST = 'qp-help-last';

/** Splits the rendered guide at each h1: the chapters, with their h2 sections. */
function build(markdown) {
  const box = document.createElement('div');
  box.innerHTML = md.render(markdown);
  for (const img of box.querySelectorAll('img')) {
    const src = img.getAttribute('src') || '';
    if (!/^[a-z]+:/i.test(src)) img.setAttribute('src', `../help/${src}`);
    img.loading = 'lazy';
  }
  const list = [];
  for (const node of [...box.children]) {
    if (node.tagName === 'H1') list.push({ id: node.id, title: node.textContent, nodes: [], sections: [] });
    if (!list.length) continue;
    const ch = list[list.length - 1];
    ch.nodes.push(node);
    if (node.tagName === 'H2') ch.sections.push({ id: node.id, title: node.textContent });
  }
  return list;
}

function renderNav() {
  const nav = $('#hp-nav');
  nav.replaceChildren();
  chapters.forEach((ch, i) => {
    const b = el('button', `ch${i === current ? ' on' : ''}`, ch.title);
    b.addEventListener('click', () => show(i));
    nav.append(b);
    if (i !== current || !ch.sections.length) return;
    const secs = el('div', 'secs');
    for (const s of ch.sections) {
      const sb = el('button', 'sec', s.title);
      sb.dataset.id = s.id;
      sb.addEventListener('click', () => show(i, s.id));
      secs.append(sb);
    }
    nav.append(secs);
  });
}

/** Shows chapter i, at the section `id` when given. */
function show(i, id = null) {
  if (i < 0 || i >= chapters.length) return;
  const changed = i !== current;
  current = i;
  try { localStorage.setItem(LAST, chapters[i].id); } catch { /* not kept */ }
  if (changed || $('#hp-article').classList.contains('hp-results')) {
    $('#hp-article').className = '';
    $('#hp-article').replaceChildren(...chapters[i].nodes);
    renderPager();
    renderNav();
  }
  const page = $('#hp-page');
  const target = id && document.getElementById(id);
  if (target && target.tagName !== 'H1') {
    target.scrollIntoView({ block: 'start' });
    target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash');
  } else page.scrollTop = 0;
  markSection();
}

function renderPager() {
  const pager = $('#hp-pager');
  pager.replaceChildren();
  const add = (j, cls, label) => {
    if (j < 0 || j >= chapters.length) { pager.append(el('span', 'gap')); return; }
    const b = el('button', cls);
    b.append(el('small', null, label), el('b', null, chapters[j].title));
    b.addEventListener('click', () => show(j));
    pager.append(b);
  };
  add(current - 1, 'prev', `‹ ${strings.prev}`);
  add(current + 1, 'next', `${strings.next} ›`);
}

/** Highlights in the left column the section being read. */
function markSection() {
  const page = $('#hp-page');
  const top = page.getBoundingClientRect().top + 80;
  let on = null;
  for (const h of $('#hp-article').querySelectorAll('h2')) if (h.getBoundingClientRect().top <= top) on = h.id;
  for (const b of document.querySelectorAll('#hp-nav .sec')) b.classList.toggle('on', b.dataset.id === on);
}

// ---- search: every section (and each chapter's opening) whose text has all the words
function sectionsIndex() {
  const out = [];
  chapters.forEach((ch, i) => {
    let cur = { chapter: i, id: null, title: ch.title, text: '' };
    out.push(cur);
    for (const n of ch.nodes) {
      if (n.tagName === 'H1') continue;
      if (n.tagName === 'H2') { cur = { chapter: i, id: n.id, title: n.textContent, text: '' }; out.push(cur); continue; }
      cur.text += ` ${n.textContent}`;
    }
  });
  return out.map((s) => ({ ...s, text: s.text.replace(/\s+/g, ' ').trim(), hay: fold(`${s.title} ${s.text}`) }));
}
let index = [];

function snippet(text, words) {
  const f = fold(text);
  const at = Math.max(0, Math.min(...words.map((w) => f.indexOf(w)).filter((n) => n >= 0)) - 60);
  const part = (at > 0 ? '…' : '') + text.slice(at, at + 200) + (at + 200 < text.length ? '…' : '');
  const span = el('div', 'snip');
  // mark the words without building HTML from the text
  const fp = fold(part);
  let pos = 0;
  const hits = [];
  for (const w of words) { let k = fp.indexOf(w); while (k >= 0) { hits.push([k, k + w.length]); k = fp.indexOf(w, k + w.length); } }
  hits.sort((a, b) => a[0] - b[0]);
  for (const [a, b] of hits) {
    if (a < pos) continue;
    span.append(part.slice(pos, a), el('mark', null, part.slice(a, b)));
    pos = b;
  }
  span.append(part.slice(pos));
  return span;
}

function search(q) {
  const words = fold(q).split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) { if (current >= 0) { const i = current; current = -1; show(i); } return; }
  const hits = index.filter((s) => words.every((w) => s.hay.includes(w)))
    .map((s) => ({ ...s, score: words.reduce((n, w) => n + (fold(s.title).includes(w) ? 10 : 0), 0) }))
    .sort((a, b) => b.score - a.score || a.chapter - b.chapter);
  const art = $('#hp-article');
  art.className = 'hp-results';
  art.replaceChildren(el('h1', null, strings.results.replace('{q}', q.trim())));
  if (!hits.length) art.append(el('p', 'hp-none', strings.noResults));
  for (const s of hits.slice(0, 40)) {
    const b = el('button', 'hp-hit');
    b.append(el('div', 'where', s.id ? chapters[s.chapter].title : ''), el('div', 'what', s.title), snippet(s.text || s.title, words));
    b.addEventListener('click', () => { $('#hp-q').value = ''; current = -1; show(s.chapter, s.id); });
    art.append(b);
  }
  $('#hp-pager').replaceChildren();
  $('#hp-page').scrollTop = 0;
}

/** A link to "#id": the chapter or section with that id. */
function go(id) {
  const i = chapters.findIndex((ch) => ch.id === id || ch.sections.some((s) => s.id === id));
  if (i >= 0) { $('#hp-q').value = ''; show(i, id); }
}

async function boot() {
  if (/Mac/.test(navigator.platform)) document.body.classList.add('mac');
  const data = await api.get();
  strings = data.strings;
  document.documentElement.lang = data.lang;
  document.title = strings.title;
  $('#hp-title').textContent = strings.title;
  $('#hp-q').placeholder = strings.search;
  chapters = build(data.markdown);
  index = sectionsIndex();
  let start = 0;
  try { start = Math.max(0, chapters.findIndex((ch) => ch.id === localStorage.getItem(LAST))); } catch { /* first chapter */ }
  show(start);

  $('#hp-page').addEventListener('scroll', markSection, { passive: true });
  $('#hp-article').addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href.startsWith('#')) { e.preventDefault(); go(decodeURIComponent(href.slice(1))); }
    else if (/^https?:/i.test(href)) { e.preventDefault(); window.open(href); }
    else e.preventDefault();
  });
  let timer = null;
  $('#hp-q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => search(e.target.value), 120); });
  $('#hp-q').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; search(''); }
    if (e.key === 'Enter') document.querySelector('.hp-hit')?.click();
  });
  document.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#hp-q').focus(); $('#hp-q').select(); }
    else if (e.target === $('#hp-q')) return;
    else if (e.key === '/') { e.preventDefault(); $('#hp-q').focus(); }
    else if (e.key === 'ArrowLeft' && mod) show(current - 1);
    else if (e.key === 'ArrowRight' && mod) show(current + 1);
  });
  api.onShow((id) => { if (id) go(id); });
}

boot();
