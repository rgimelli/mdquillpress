// Project selector: the projects of the window, the others' and the recent ones, the documents
// outside projects, and the actions to open or create a project. Typing filters; arrows and Enter
// choose; Esc or a click on the veil closes it.
import { makeT } from '../shared/i18n.js';

const api = window.qpSel;
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});
const ICONS = {
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  window: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
};
const icon = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

let t = makeT('en');
let st = null;
let rows = [];     // [{ node, pick }]
let hl = 0;

function render() {
  const q = $('#sel-q').value.trim().toLowerCase();
  const match = (...xs) => !q || xs.some((x) => String(x || '').toLowerCase().includes(q));
  const list = $('#sel-list');
  list.replaceChildren();
  rows = [];
  const section = (title, items) => {
    if (!items.length) return;
    if (list.children.length) list.append(el('div', 'sel-sep'));
    if (title) list.append(el('div', 'sel-sec', title));
    for (const it of items) list.append(it);
  };
  const row = ({ ico, name, sub, meta, warn, cur, pick, close }) => {
    const b = el('div', `sel-row${cur ? ' cur' : ''}`);
    b.setAttribute('role', 'option');
    b.innerHTML = icon(cur ? 'check' : ico);
    const txt = el('span', 'txt');
    const nm = el('span', 'nm', name);
    txt.append(nm);
    if (sub) txt.append(el('span', 'sub', sub));
    if (meta || warn) {
      const m = el('span', 'meta', meta || '');
      if (warn) { if (meta) m.append(' · '); m.append(el('span', 'warn', warn)); }
      txt.append(m);
    }
    b.append(txt);
    if (close) {
      const x = el('button', 'x');
      x.title = t('sel.closeProject');
      x.setAttribute('aria-label', `${t('sel.closeProject')} ${name}`);
      x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      x.addEventListener('click', (e) => { e.stopPropagation(); close(); });
      b.append(x);
    }
    const i = rows.length;
    b.addEventListener('click', pick);
    b.addEventListener('mousemove', () => { if (hl !== i) { hl = i; highlight(); } });
    rows.push({ node: b, pick });
    return b;
  };
  const counts = (w) => [t('sel.open', { n: w.open }), w.mode ? t(w.mode === 'edit' ? 'sel.inEdit' : 'sel.inProject') : null].filter(Boolean).join(' · ');
  section(t('sel.here'), st.here.filter((w) => match(w.name, w.path)).map((w) => row({
    ico: 'folder', name: w.name, sub: w.path, meta: counts(w), warn: w.unsaved ? t('sel.unsaved', { n: w.unsaved }) : null, cur: w.current,
    pick: () => api.pick('here', w.key), close: () => api.closeProject(w.key),
  })));
  if (st.loose && match(t('sel.loose'), ...st.loose.names)) {
    section(null, [row({ ico: 'file', name: t('sel.loose'), sub: st.loose.names.join(', '), meta: t('sel.open', { n: st.loose.open }),
      warn: st.loose.unsaved ? t('sel.unsaved', { n: st.loose.unsaved }) : null, cur: st.loose.current, pick: () => api.pick('loose') })]);
  }
  section(t('sel.elsewhere'), st.elsewhere.filter((w) => match(w.name, w.path)).map((w) => row({
    ico: 'window', name: w.name, sub: w.path, meta: t('sel.open', { n: w.open }), pick: () => api.pick('elsewhere', w.key) })));
  section(t('sel.recent'), st.recent.filter((w) => match(w.name, w.path)).map((w) => row({
    ico: 'clock', name: w.name, sub: w.path, pick: () => api.pick('recent', w.key) })));
  if (!rows.length) list.append(el('div', 'sel-none', t('sel.empty')));
  const actions = [['home', 'sel.home'], ['openProject', 'sel.openProject'], ['newProject', 'sel.newProject'], ['clone', 'sel.clone'], ['example', 'sel.example']]
    .filter(([, k]) => match(t(k)));
  if (actions.length) {
    list.append(el('div', 'sel-sep'));
    for (const [kind, k] of actions) { const r = row({ name: t(k), pick: () => api.pick(kind) }); r.classList.add('action'); r.querySelector('.ico').remove(); r.querySelector('.nm').style.fontWeight = '400'; list.append(r); }
  }
  hl = Math.min(hl, Math.max(0, rows.length - 1));
  highlight();
}

function highlight() {
  rows.forEach((r, i) => r.node.classList.toggle('hl', i === hl));
  rows[hl]?.node.scrollIntoView({ block: 'nearest' });
}

$('#sel-q').addEventListener('input', () => { hl = 0; render(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); api.close(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); hl = Math.min(rows.length - 1, hl + 1); highlight(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); hl = Math.max(0, hl - 1); highlight(); }
  else if (e.key === 'Enter') { e.preventDefault(); rows[hl]?.pick(); }
});
$('#sel-scrim').addEventListener('mousedown', () => api.close());
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#sel') && e.target.id !== 'sel-scrim' && e.clientY < 44) api.close(); });

api.onState((s) => {
  st = s;
  t = makeT(s.lang);
  document.documentElement.lang = s.lang;
  document.body.classList.toggle('mac', s.platform === 'darwin');
  $('#sel-q').placeholder = t('sel.search');
  $('#sel-key').textContent = s.platform === 'darwin' ? '⌘J' : 'Ctrl+J';
  // first the project shown now, so Enter goes back to it; the second one is a key press away
  const cur = s.here.findIndex((w) => w.current);
  hl = cur >= 0 && s.here.length > 1 ? (cur === 0 ? 1 : 0) : 0;
  render();
  $('#sel-q').focus();
});
