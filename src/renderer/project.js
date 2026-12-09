// Project window: home, folders as cards, table of every document. The main process gives the
// listing (main/project.js projectListing); this window never touches the file system.
import { makeT } from '../shared/i18n.js';
import { statusDisplay, statusKey } from '../shared/versions.js';
import { buildMetaForm } from './meta-form.js';
import { openSettingsDialog } from './settings-dialog.js';
import { createMoreMenu } from './more-menu.js';
import { confirmRestore } from './restore-dialog.js';
import { openNewFromTemplate } from './new-from-template.js';
import { createPathChip } from './path-chip.js';
import { mountTopNav, contentRight } from './topnav.js';

let hosted = false;     // in a window with the shell: the head is the window's top bar (topnav.js)
let pathChip = null;   // the path of the project (or the folder shown) beside the crumbs
let revealRel = '';

const $ = (s) => document.querySelector(s);
const api = window.qpPrj;
let t = (k) => k;
let lang = 'en';
let listing = null;
let home = null;        // home page (no project): {projects, documents, version}
let templates = [];
let settings = {};
let syncSt = null;      // history and sharing of the project (main/sync.js state), null until loaded
let ids = { identities: [], canEncrypt: true, defaultId: null };   // the user's identities (main/identities.js)
const view = { name: 'home', folder: '', sort: { key: 'code', dir: 1 }, filters: {} };

/** Element builder: attributes, then children (strings become text nodes, never HTML). */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(d) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
}
const FOLDER_ICON = 'M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z';

// ------------------------------------------------------------------ helpers
const STATUS_KIND = [
  [/^(draft|bozza|working|in lavorazione)/i, 'draft'],
  [/^(review|in review|in revisione|revisione|da approvare|to approve)/i, 'review'],
  [/^(approved|approvato|approvata|released|emesso|emessa|valid|valido|in vigore)/i, 'approved'],
  [/^(obsolete|obsoleto|obsoleta|withdrawn|ritirato|superseded|superato)/i, 'obsolete'],
];
const statusKind = (s) => statusKey(s) || STATUS_KIND.find(([re]) => re.test(s.trim()))?.[1] || '';
/** Statuses are stored as state keys (older files: labels of any language): shown in the UI language. */
const localized = (docs) => { for (const d of docs || []) d.status = statusDisplay(d.status, lang); return docs; };
const statusBadge = (s) => (s ? h('span', { class: `badge ${statusKind(s)}` }, s) : null);

const dateFmt = () => new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });
const fmtDate = (ms) => (ms ? dateFmt().format(new Date(ms)) : '');
const collator = () => new Intl.Collator(lang, { numeric: true, sensitivity: 'base' });

function crumbsFor(folder) {
  const parts = folder ? folder.split('/') : [];
  return parts.map((p, i) => ({ label: p, folder: parts.slice(0, i + 1).join('/') }));
}

function warningText(w) {
  switch (w.kind) {
    case 'duplicate-code': return t('pm.w.duplicateCode', { code: w.code, n: w.paths.length });
    case 'code-mismatch': return t('pm.w.codeMismatch', { code: w.code, path: w.path });
    case 'orphan': return t('pm.w.orphan', { path: w.path });
    case 'ambiguous': return t('pm.w.ambiguous', { path: w.path });
    case 'relinked': return t('pm.w.relinked', { path: w.path });
    case 'duplicate-record': return t('pm.w.duplicateRecord', { path: w.path });
    case 'yaml': return t('pm.w.yaml', { file: w.file, message: w.message });
    default: return w.kind;
  }
}

// ------------------------------------------------------------------ cards
function docCard(d, { showFolder = false } = {}) {
  const warn = d.duplicateCode || d.codeMismatch || d.yamlError;
  return h('button', { class: 'pm-card doc', title: d.path, ondblclick: (e) => e.preventDefault(), onclick: (e) => api.open(d.path, 0, e.metaKey || e.ctrlKey), oncontextmenu: (e) => itemMenu(e, { kind: 'doc', path: d.path }) },
    h('div', { class: 'top' },
      d.code ? h('span', { class: 'code' }, d.code) : null,
      h('span', { class: 'title' }, d.title),
      warn ? h('span', { class: 'warn', title: d.duplicateCode ? t('pm.duplicateCode') : d.codeMismatch ? t('pm.codeMismatch') : d.yamlError }, '⚠') : null),
    h('div', { class: 'meta' },
      statusBadge(d.status),
      d.isNew ? h('span', { class: 'badge new', title: t('pm.newHint') }, t('pm.new')) : null,
      d.version ? h('span', {}, `v${d.version}`) : null,
      d.owner ? h('span', {}, d.owner) : null,
      h('span', {}, fmtDate(d.mtime))),
    h('div', { class: 'file' }, showFolder && d.folder ? `${d.folder}/${d.name}` : d.name));
}

function folderCard(f) {
  return h('button', { class: 'pm-card folder', title: f.path, onclick: () => go('folder', f.path), oncontextmenu: (e) => itemMenu(e, { kind: 'folder', path: f.path }) },
    svg(FOLDER_ICON),
    h('div', {}, h('div', { class: 'title' }, f.name), h('div', { class: 'count' }, [
      f.docs || !f.images ? t(f.docs === 1 ? 'pm.docCount1' : 'pm.docCount', { n: f.docs }) : null,
      f.images ? t(f.images === 1 ? 'pm.imageCount1' : 'pm.imageCount', { n: f.images }) : null,
    ].filter(Boolean).join(' · '))));
}

const fmtSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
// thumbnails load when the card comes into view
const thumbObserver = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    thumbObserver.unobserve(en.target);
    const box = en.target;
    api.thumb(box.dataset.path).then((url) => {
      if (url) box.replaceChildren(h('img', { src: url, alt: '', draggable: 'false' }));
      else box.classList.add('none');
    });
  }
}, { rootMargin: '200px' });

function imageCard(im) {
  const pic = h('div', { class: 'pic', 'data-path': im.path });
  thumbObserver.observe(pic);
  return h('button', { class: 'pm-card image', title: im.path, onclick: () => api.openImage(im.path),
                       oncontextmenu: (e) => itemMenu(e, { kind: 'image', path: im.path }) },
    pic,
    h('div', { class: 'title' }, im.name),
    h('div', { class: 'meta' }, h('span', {}, fmtSize(im.size)), h('span', {}, fmtDate(im.mtime))));
}

// ------------------------------------------------------------------ views
function renderHome(root) {
  const { project, docs, folders, warnings } = listing;
  if (project.description) root.append(h('p', { class: 'pm-desc' }, project.description));

  const byStatus = new Map();
  for (const d of docs) if (d.status) byStatus.set(d.status, (byStatus.get(d.status) || 0) + 1);
  const shown = warnings.filter((w) => w.kind !== 'relinked');
  root.append(h('h2', { class: 'pm-h' }, t('pm.overview')),
    h('div', { class: 'pm-stats' },
      h('button', { class: 'pm-stat', onclick: () => go('table', '', {}) }, h('div', { class: 'n' }, docs.length), h('div', { class: 'l' }, t('pm.documents'))),
      h('button', { class: 'pm-stat', onclick: () => go('folder', '') }, h('div', { class: 'n' }, folders.length), h('div', { class: 'l' }, t('pm.foldersN'))),
      ...[...byStatus].sort((a, b) => b[1] - a[1]).map(([s, n]) => h('button', { class: 'pm-stat', onclick: () => go('table', '', { status: s }) },
        h('div', { class: 'n' }, n), h('div', { class: 'l' }, statusBadge(s)))),
      docs.some((d) => d.isNew) ? h('button', { class: 'pm-stat', onclick: () => go('table', '', { _new: true }) },
        h('div', { class: 'n' }, docs.filter((d) => d.isNew).length), h('div', { class: 'l' }, t('pm.withoutMeta'))) : null));

  if (shown.length) {
    root.append(h('h2', { class: 'pm-h' }, t('pm.warnings')),
      h('ul', { class: 'pm-warnings' }, shown.map((w) => {
        const target = w.path && docs.find((d) => d.path === w.path) ? w.path : w.paths?.[0];
        return h('li', {}, warningText(w), target ? [' ', h('button', { onclick: () => api.open(target) }, t('pm.open'))] : null);
      })));
  }

  const recent = [...docs].sort((a, b) => b.mtime - a.mtime).slice(0, 8);
  root.append(h('h2', { class: 'pm-h' }, t('pm.recent')),
    recent.length ? h('div', { class: 'pm-grid' }, recent.map((d) => docCard(d, { showFolder: true }))) : h('p', { class: 'pm-empty' }, t('pm.noDocs')));
}

function renderFolder(root) {
  const { docs, folders } = listing;
  const subs = folders.filter((f) => f.parent === view.folder);
  const here = docs.filter((d) => d.folder === view.folder).sort((a, b) => collator().compare(a.code || a.title, b.code || b.title));
  if (subs.length) root.append(h('h2', { class: 'pm-h' }, t('pm.foldersN')), h('div', { class: 'pm-grid' }, subs.map(folderCard)));
  if (here.length) root.append(h('h2', { class: 'pm-h' }, t('pm.documents')), h('div', { class: 'pm-grid' }, here.map((d) => docCard(d))));
  const pics = (listing.images || []).filter((im) => im.folder === view.folder).sort((a, b) => collator().compare(a.name, b.name));
  if (pics.length) root.append(h('h2', { class: 'pm-h' }, t('pm.images')), h('div', { class: 'pm-grid images' }, pics.map(imageCard)));
  if (!here.length && !subs.length && !pics.length) root.append(h('p', { class: 'pm-empty' }, t('pm.emptyFolder')));
}

function columns() {
  return [
    { key: 'code', label: t('pm.col.code'), mono: true },
    { key: 'title', label: t('pm.col.title') },
    { key: 'status', label: t('pm.col.status'), badge: true },
    { key: 'version', label: t('pm.col.version') },
    { key: 'owner', label: t('pm.col.owner') },
    { key: 'approver', label: t('pm.col.approver') },
    ...listing.project.fields.map((f) => ({ key: `fields.${f.key}`, label: f.label })),
    { key: 'folder', label: t('pm.col.folder'), dim: true },
    { key: 'mtime', label: t('pm.col.modified'), date: true, dim: true },
  ];
}
const valueOf = (d, key) => (key.startsWith('fields.') ? d.fields[key.slice(7)] || '' : d[key] ?? '');

function renderTable(root) {
  const cols = columns();
  const inFolder = view.folder ? listing.docs.filter((d) => d.folder === view.folder || d.folder.startsWith(`${view.folder}/`)) : listing.docs;
  const f = view.filters;
  const rows = inFolder.filter((d) => (!f._new || d.isNew) && cols.every((c) => {
    const q = (f[c.key] || '').trim().toLocaleLowerCase(lang);
    if (!q) return true;
    const v = c.date ? fmtDate(d.mtime) : String(valueOf(d, c.key));
    return v.toLocaleLowerCase(lang).includes(q);
  }));
  const { key, dir } = view.sort;
  const cmp = collator();
  rows.sort((a, b) => {
    if (key === 'mtime') return dir * (a.mtime - b.mtime);
    const x = String(valueOf(a, key));
    const y = String(valueOf(b, key));
    if (!x !== !y) return x ? -1 : 1;          // empty values last, in both directions
    return dir * cmp.compare(x, y) || cmp.compare(a.title, b.title);
  });

  const head = h('tr', {}, cols.map((c) => h('th', {
    onclick: () => { view.sort = { key: c.key, dir: view.sort.key === c.key ? -view.sort.dir : 1 }; render(); },
  }, c.label, view.sort.key === c.key ? h('span', { class: 'dir' }, view.sort.dir > 0 ? '▲' : '▼') : null)));
  const filters = h('tr', { class: 'filters' }, cols.map((c) => h('th', {},
    h('input', { type: 'search', value: f[c.key] || '', 'aria-label': t('pm.filterBy', { col: c.label }), 'data-key': c.key,
      oninput: (e) => { view.filters[c.key] = e.target.value; renderKeepingFocus(c.key); } }))));
  const body = h('tbody', {}, rows.map((d) => h('tr', { title: d.path, onclick: (e) => api.open(d.path, 0, e.metaKey || e.ctrlKey), oncontextmenu: (e) => itemMenu(e, { kind: 'doc', path: d.path }) }, cols.map((c) => {
    const v = c.date ? fmtDate(d.mtime) : valueOf(d, c.key);
    if (c.badge) return h('td', {}, statusBadge(v));
    if (c.mono) return h('td', {}, v ? h('span', { class: 'code' }, v) : '', d.codeMismatch || d.duplicateCode ? h('span', { class: 'warn' }, ' ⚠') : null);
    if (c.key === 'title') return h('td', {}, v, d.isNew ? [' ', h('span', { class: 'badge new' }, t('pm.new'))] : null);
    return h('td', { class: `${c.dim ? 'dim' : ''}${c.date ? ' nowrap' : ''}` }, v);
  }))));
  root.append(h('p', { class: 'pm-count' }, f._new ? [t('pm.onlyNew'), ' · '] : null, t('pm.rowsCount', { n: rows.length, total: inFolder.length })),
    h('table', { class: 'pm-table' }, h('thead', {}, head, filters), body));
}

function renderKeepingFocus(key) {
  const el = document.activeElement;
  const pos = el?.selectionStart;
  render();
  const input = document.querySelector(`.filters input[data-key="${CSS.escape(key)}"]`);
  if (input) { input.focus(); if (pos !== undefined && pos !== null) input.setSelectionRange(pos, pos); }
}

// ------------------------------------------------------------------ settings and folder metadata
const KEY = /^[A-Za-z][\w-]*$/;

/** Project settings: name, description, code pattern, extra fields; then the defaults form. */
function generalSection(ctx) {
  const fs = h('fieldset', {}, h('legend', {}, t('mf.general')));
  const name = h('input', { type: 'text', id: 'ps-name', value: ctx.project.name });
  const desc = h('textarea', { id: 'ps-desc' });
  desc.value = ctx.project.description;
  const pattern = h('input', { type: 'text', id: 'ps-pattern', value: ctx.project.codePattern === '^[^ _]+' ? '' : ctx.project.codePattern, placeholder: '^[^ _]+' });
  fs.append(
    h('div', { class: 'ps-row' }, h('label', { for: 'ps-name' }, t('mf.name')), name),
    h('div', { class: 'ps-row' }, h('label', { for: 'ps-desc' }, t('mf.description')), desc),
    h('div', { class: 'ps-row' }, h('label', { for: 'ps-pattern' }, t('mf.codePattern')), pattern, h('small', {}, t('mf.codePatternHint'))));
  const archive = h('input', { type: 'checkbox', id: 'ps-archive', checked: !!ctx.project.archivePdf });
  fs.append(h('div', { class: 'ps-row ps-check' }, h('label', { for: 'ps-archive' }, t('mf.archivePdf')),
    h('label', {}, archive, ' ', t('mf.archivePdfOn')), h('small', {}, t('mf.archivePdfHint'))));

  const body = h('tbody');
  const addField = (f = { key: '', label: '', type: 'text', options: [], inherit: true }) => {
    const type = h('select', {}, ['text', 'select', 'date'].map((x) => h('option', { value: x }, t(`mf.type.${x}`))));
    type.value = f.type;
    const tr = h('tr', {},
      h('td', {}, h('input', { type: 'text', class: 'k', value: f.key, 'aria-label': t('mf.fieldKey') })),
      h('td', {}, h('input', { type: 'text', class: 'l', value: f.label, 'aria-label': t('mf.fieldLabel') })),
      h('td', {}, type),
      h('td', {}, h('input', { type: 'text', class: 'o', value: f.options.join(', '), 'aria-label': t('mf.fieldOptions') })),
      h('td', { class: 'c' }, h('input', { type: 'checkbox', class: 'i', checked: f.inherit, 'aria-label': t('mf.fieldInherit') })),
      h('td', {}, h('button', { type: 'button', onclick: () => tr.remove() }, t('mf.remove'))));
    body.append(tr);
  };
  for (const f of ctx.project.fields) addField(f);
  const fields = h('fieldset', {}, h('legend', {}, t('mf.fieldsEdit')), h('p', { class: 'hint' }, h('small', {}, t('mf.fieldsHint'))),
    h('table', { class: 'ps-fields' },
      h('thead', {}, h('tr', {}, [t('mf.fieldKey'), t('mf.fieldLabel'), t('mf.fieldType'), t('mf.fieldOptions'), t('mf.fieldInherit'), ''].map((x) => h('th', {}, x)))),
      body),
    h('button', { type: 'button', class: 'ps-add', onclick: () => addField() }, t('mf.addField')));

  const read = () => {
    const list = [...body.rows].map((tr) => ({
      key: tr.querySelector('.k').value.trim(), label: tr.querySelector('.l').value.trim(), type: tr.querySelector('select').value,
      options: tr.querySelector('.o').value.split(',').map((x) => x.trim()).filter(Boolean), inherit: tr.querySelector('.i').checked,
    })).filter((f) => f.key || f.label);
    const bad = list.find((f) => !KEY.test(f.key));
    if (bad) throw new Error(`${bad.key || bad.label}: ${t('mf.badKey')}`);
    return { name: name.value, description: desc.value, codePattern: pattern.value.trim(), fields: list, archivePdf: archive.checked };
  };
  return { nodes: [fs, fields], read };
}

async function openMeta(target) {
  const ctx = await api.context(target);
  if (!ctx) return;
  const dlg = $('#meta-dialog');
  const isProject = target.kind === 'project';
  $('#meta-title').textContent = isProject ? t('mf.projectTitle') : t('mf.folderTitle', { name: target.rel.split('/').pop() });
  $('#meta-hint').textContent = isProject ? t('mf.projectHint') : t('mf.folderHint');
  $('#meta-error').textContent = '';
  const box = $('#meta-fields');
  const formBox = h('div');
  const general = isProject ? generalSection(ctx) : null;
  box.replaceChildren(...(general ? [...general.nodes, h('h3', { class: 'pm-h' }, t('mf.defaults'))] : []), formBox);
  const form = buildMetaForm({ t, box: formBox, ctx, templates, lang });
  $('#meta-form').onsubmit = async (e) => {
    if (e.submitter?.value !== 'apply') return;
    e.preventDefault();
    form.clearErrors();
    $('#meta-error').textContent = '';
    let r;
    try {
      const defaults = form.values();
      r = isProject ? await api.saveProject({ ...general.read(), defaults }) : await api.saveFolder(target.rel, defaults);
    } catch (err) {
      if (err.key) form.setError(err.key, err.message); else $('#meta-error').textContent = err.message;
      return;
    }
    if (r?.error) { $('#meta-error').textContent = r.error; return; }
    dlg.close();
    refresh();
  };
  dlg.showModal();
}

// ------------------------------------------------------------------ files and folders
/**
 * A small form: fields [{id, label, value, options?}], `ok` gets the values and returns an
 * error message (the dialog stays open) or nothing. `hint(values)` updates the line below.
 */
function ask({ title, okLabel, fields, ok, hint }) {
  const dlg = $('#ask-dialog');
  $('#ask-title').textContent = title;
  $('#ask-ok').textContent = okLabel;
  $('#ask-error').textContent = '';
  const inputs = fields.map((f) => {
    const input = f.options
      ? h('select', { id: `ask-${f.id}` }, f.options.map(([v, l]) => h('option', { value: v }, l)))
      : h('input', { type: f.type || 'text', id: `ask-${f.id}`, value: f.value || '', placeholder: f.placeholder || '', spellcheck: 'false', autocomplete: 'off' });
    if (f.options) input.value = f.value ?? '';
    // browse: a button next to the field that fills it (a folder chosen in a system dialog)
    const browse = f.browse ? h('button', { type: 'button', class: 'ask-browse', onclick: async () => {
      const v = await f.browse.pick();
      if (v) { input.value = v; input.dispatchEvent(new Event('input')); }
    } }, f.browse.label) : null;
    return [f.id, input, h('div', { class: `ps-row${browse ? ' with-browse' : ''}` }, h('label', { for: `ask-${f.id}` }, f.label), input, browse)];
  });
  $('#ask-fields').replaceChildren(...inputs.map((x) => x[2]));
  const values = () => Object.fromEntries(inputs.map(([id, input]) => [id, input.value]));
  const update = () => { $('#ask-hint small').textContent = hint ? hint(values()) : ''; };
  for (const [, input] of inputs) input.addEventListener('input', update);
  update();
  const okBtn = $('#ask-ok');
  okBtn.disabled = false;
  okBtn.classList.remove('busy');
  $('#ask-form').onsubmit = async (e) => {
    if (e.submitter?.value === 'cancel') return;
    e.preventDefault();
    if (okBtn.disabled) return;                  // already under way
    $('#ask-error').textContent = '';
    // a slow one (linking, cloning: the network) shows a spinner; a quick one ends before it appears
    okBtn.disabled = true;
    const slow = setTimeout(() => { okBtn.classList.add('busy'); okBtn.prepend(h('span', { class: 'spinner', 'aria-hidden': 'true' })); }, 150);
    let err;
    try { err = await ok(values()); } finally {
      clearTimeout(slow);
      okBtn.disabled = false;
      okBtn.classList.remove('busy');
      okBtn.textContent = okLabel;
    }
    if (err) $('#ask-error').textContent = err; else if (err !== false) dlg.close();   // false: stays open, nothing to say
  };
  dlg.showModal();
  const first = inputs.find(([, i]) => i.tagName === 'INPUT')?.[1] || inputs[0]?.[1];
  first?.focus();
  if (first?.select) {
    const v = first.value;
    const dot = /\.(md|markdown)$/i.exec(v);
    first.setSelectionRange(0, dot ? dot.index : v.length);
  }
}

const done = async (r) => { if (r?.error) return r.error; await refresh(); return null; };

function newFromTemplate() {
  return openNewFromTemplate({ t, lang: document.documentElement.lang, folder: listing ? view.folder || '' : '',
    api: { list: api.docTemplates, context: api.docTemplateContext, create: api.createFromTemplate } });
}

async function newDocument() {
  const folder = view.folder || '';
  const code = await api.nextCode(folder);
  ask({
    title: t('pm.newDocTitle', { folder: folder ? folder.split('/').pop() : listing.project.name }),
    okLabel: t('pm.create'),
    fields: [{ id: 'code', label: t('mf.l.doc.code'), value: code }, { id: 'title', label: t('mf.l.title'), value: '' }],
    hint: (v) => (v.code.trim() || v.title.trim() ? t('pm.fileName', { name: `${[v.code.trim(), v.title.trim()].filter(Boolean).join(' ')}.md` }) : ''),
    ok: (v) => (!v.code.trim() && !v.title.trim() ? t('pm.err.badName') : api.newDoc(folder, v).then(done)),
  });
}

// "+ New ▾" of the folder view: document, from template, folder, in the folder shown
const NEW_ICONS = {
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>',
  tpl: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M4 7.5h16M8 11h8M8 14h5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5h5"/>',
};
// ------------------------------------------------------------------ the folder shown, in the top bar
// Its name with a menu of the folders above it, as in the Finder: the folder shown (ticked), its
// parent, ... up to Folders (or Table). ⌘↑ goes one up; the rail's Folders, clicked again, to the top.
const ICON_FOLDER = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>';
const ICON_TICK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
const ICON_CHEV = '<path d="m6 9 6 6 6-6"/>';
const topLabel = () => (view.name === 'table' ? t('pm.table') : t('pm.folders'));
let folderMenu = null;

function folderPicker() {
  const list = crumbsFor(view.folder);
  if (!list.length) return h('span', { class: 'current' }, topLabel());
  const b = h('button', { class: 'current folder-pick', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
                          title: `${t('pm.parents')} (${document.body.classList.contains('mac') ? '⌘↑' : 'Ctrl+↑'})`,
                          onclick: () => (folderMenu ? closeFolderMenu() : openFolderMenu(b)) },
    h('span', { class: 'lbl' }, list[list.length - 1].label));
  b.insertAdjacentHTML('beforeend', `<svg class="chev" viewBox="0 0 24 24" aria-hidden="true">${ICON_CHEV}</svg>`);
  return b;
}

function openFolderMenu(anchor) {
  closeFolderMenu();
  const list = crumbsFor(view.folder);
  const targets = [...list.reverse(), { label: topLabel(), folder: '' }];
  const name = view.name;
  folderMenu = h('div', { class: 'more-menu pm-folder-menu', role: 'menu' }, targets.map((c, i) => {
    const b = h('button', { type: 'button', role: 'menuitem', onclick: () => { closeFolderMenu(); if (i) go(name, c.folder); } },
      h('span', { class: 'lbl' }, c.label));
    b.insertAdjacentHTML('afterbegin', `<span class="tick">${i ? '' : `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON_TICK}</svg>`}</span>`
      + `<svg class="fold" viewBox="0 0 24 24" aria-hidden="true">${ICON_FOLDER}</svg>`);
    return b;
  }));
  document.body.append(folderMenu);
  const r = anchor.getBoundingClientRect();
  const w = folderMenu.offsetWidth;
  folderMenu.style.top = `${Math.round(r.bottom + 4)}px`;
  folderMenu.style.left = `${Math.round(Math.max(8, Math.min(r.left, contentRight() - w - 8)))}px`;
  folderMenu.style.maxHeight = `${Math.max(160, innerHeight - r.bottom - 16)}px`;
  folderMenu.anchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  document.addEventListener('mousedown', folderMenuOutside, true);
  document.addEventListener('keydown', folderMenuKey, true);
  (folderMenu.querySelectorAll('button')[1] || folderMenu.querySelector('button')).focus();
}
function closeFolderMenu() {
  if (!folderMenu) return;
  folderMenu.anchor.setAttribute('aria-expanded', 'false');
  folderMenu.remove();
  folderMenu = null;
  document.removeEventListener('mousedown', folderMenuOutside, true);
  document.removeEventListener('keydown', folderMenuKey, true);
}
function folderMenuOutside(e) { if (folderMenu && !folderMenu.contains(e.target) && !folderMenu.anchor.contains(e.target)) closeFolderMenu(); }
function folderMenuKey(e) {
  if (e.key === 'Escape') { e.stopPropagation(); const a = folderMenu.anchor; closeFolderMenu(); a.focus(); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  e.stopPropagation();
  const list = [...folderMenu.querySelectorAll('button')];
  const i = list.indexOf(document.activeElement);
  list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
}

/** ⌘↑ (Ctrl+↑, Alt+↑): the folder above the one shown, in Folders and Table. */
function folderUp(e) {
  if (e.key !== 'ArrowUp' || !(e.metaKey || e.ctrlKey || e.altKey) || e.shiftKey) return;
  if (!listing || !(view.name === 'folder' || view.name === 'table') || !view.folder) return;
  if (document.querySelector('dialog[open]') || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  closeFolderMenu();
  go(view.name, view.folder.split('/').slice(0, -1).join('/'));
}

let newMenu = null;
function closeNewMenu() {
  if (!newMenu) return;
  newMenu.remove();
  newMenu = null;
  $('#pm-new').setAttribute('aria-expanded', 'false');
  document.removeEventListener('mousedown', newMenuOutside, true);
  document.removeEventListener('keydown', newMenuKey, true);
}
function newMenuOutside(e) { if (newMenu && !newMenu.contains(e.target) && !$('#pm-new').contains(e.target)) closeNewMenu(); }
function newMenuKey(e) {
  if (e.key === 'Escape') { e.stopPropagation(); closeNewMenu(); $('#pm-new').focus(); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const list = [...newMenu.querySelectorAll('button')];
  const i = list.indexOf(document.activeElement);
  list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
}
function toggleNewMenu() {
  if (newMenu) return closeNewMenu();
  const where = view.folder ? view.folder.split('/').pop() : listing.project.name;
  const entry = (icon, label, hint, run) => {
    const b = h('button', { type: 'button', role: 'menuitem', class: `pm-new-item ${icon}`, onclick: () => { closeNewMenu(); run(); } },
      h('span', { class: 'lbl' }, h('b', {}, label), h('small', {}, hint)));
    b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" aria-hidden="true">${NEW_ICONS[icon]}</svg>`);
    return b;
  };
  newMenu = h('div', { class: 'more-menu pm-new-menu', role: 'menu' },
    entry('doc', t('pm.newMenu.doc'), t('pm.newMenu.docHint', { folder: where }), newDocument),
    entry('tpl', t('dtp.fromTemplate'), t('pm.newMenu.tplHint'), newFromTemplate),
    h('div', { class: 'more-sep', role: 'separator' }),
    entry('folder', t('pm.newMenu.folder'), t('pm.newMenu.folderHint', { folder: where }), newFolder));
  document.body.append(newMenu);
  const r = $('#pm-new').getBoundingClientRect();
  const w = newMenu.offsetWidth;
  newMenu.style.top = `${Math.round(r.bottom + 4)}px`;
  newMenu.style.left = `${Math.round(Math.max(8, Math.min(r.left, contentRight() - w - 8)))}px`;
  $('#pm-new').setAttribute('aria-expanded', 'true');
  document.addEventListener('mousedown', newMenuOutside, true);
  document.addEventListener('keydown', newMenuKey, true);
  newMenu.querySelector('button').focus();
}

function newFolder() {
  ask({
    title: t('pm.newFolder'), okLabel: t('pm.create'),
    fields: [{ id: 'name', label: t('pm.name'), value: '' }],
    ok: (v) => api.newFolder(view.folder || '', v.name).then(done),
  });
}

function renameItem(item) {
  const name = item.path.split('/').pop();
  ask({
    title: t('pm.renameTitle', { name }), okLabel: t('pm.renameItem').replace(/…$/, ''),
    fields: [{ id: 'name', label: t('pm.name'), value: name }],
    ok: (v) => (v.name.trim() === name ? null : api.move(item.path, { name: v.name }).then(async (r) => {
      if (!r?.error && item.kind === 'folder' && view.folder === item.path) view.folder = r.rel;
      return done(r);
    })),
  });
}

function moveItem(item) {
  const name = item.path.split('/').pop();
  const parent = item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : '';
  const blocked = (f) => item.kind === 'folder' && (f === item.path || f.startsWith(`${item.path}/`));
  const options = [['', listing.project.name], ...listing.folders.filter((f) => !blocked(f.path)).map((f) => [f.path, f.path.replaceAll('/', ' › ')])];
  ask({
    title: t('pm.moveTitle', { name }), okLabel: t('pm.moveItem').replace(/…$/, ''),
    fields: [{ id: 'folder', label: t('pm.moveTo'), value: parent, options }],
    ok: (v) => (v.folder === parent ? null : api.move(item.path, { folder: v.folder }).then(done)),
  });
}

async function itemMenu(e, item) {
  e.preventDefault();
  const action = await api.itemMenu({ kind: item.kind });
  if (action === 'open') { if (item.kind === 'folder') go('folder', item.path); else if (item.kind === 'image') api.openImage(item.path); else api.open(item.path); }
  else if (action === 'rename') renameItem(item);
  else if (action === 'move') moveItem(item);
  else if (action === 'meta') openMeta({ kind: 'folder', rel: item.path });
  else if (action === 'reveal') api.reveal(item.path);
  else if (action === 'saveAsTemplate') api.saveAsTemplate(item.path);
}

// ------------------------------------------------------------------ search
/** `text` with the ranges [start, end) wrapped in <mark>. */
function marked(text, ranges = []) {
  const out = [];
  let at = 0;
  for (const [a, b] of ranges) {
    if (a > at) out.push(text.slice(at, a));
    out.push(h('mark', {}, text.slice(a, b)));
    at = b;
  }
  out.push(text.slice(at));
  return out;
}

let searchSeq = 0;
let searchTimer = null;
async function runSearch() {
  const seq = ++searchSeq;
  const q = view.query.trim();
  const r = q ? await api.search(q) : { results: [], total: 0 };
  localized(r.results);
  if (seq !== searchSeq) return;
  view.search = { ...r, query: q };
  if (view.name === 'search') { render(); $('#pm-content').scrollTop = 0; }
}

function onSearchInput() {
  const q = $('#pm-search').value;
  clearTimeout(searchTimer);
  if (!q.trim()) { if (view.name === 'search') go(view.back?.name || 'home', view.back?.folder ?? ''); return; }
  if (view.name !== 'search') { view.back = { name: view.name, folder: view.folder }; view.name = 'search'; view.search = null; }
  view.query = q;
  searchTimer = setTimeout(runSearch, 180);
}

function renderSearch(root) {
  const s = view.search;
  if (!s) return;
  if (!s.total) { root.append(h('p', { class: 'pm-empty' }, t('pm.noResults', { q: s.query }))); return; }
  root.append(h('h2', { class: 'pm-h' }, t(s.total === 1 ? 'pm.results1' : 'pm.results', { n: s.total, q: s.query })));
  root.append(h('div', { class: 'pm-hits' }, s.results.map((d) => h('div', { class: 'pm-hit' },
    h('button', { class: 'pm-hit-head', title: d.path, onclick: () => api.open(d.path, d.hits[0]?.line || 0), oncontextmenu: (e) => itemMenu(e, { kind: 'doc', path: d.path }) },
      d.code ? h('span', { class: 'code' }, marked(d.code, d.codeRanges)) : null,
      h('span', { class: 'title' }, marked(d.title, d.titleRanges)),
      statusBadge(d.status),
      h('span', { class: 'path' }, d.folder || listing.project.name)),
    d.hits.length ? h('ul', {}, d.hits.map((hit) => h('li', {},
      h('button', { onclick: () => api.open(d.path, hit.line) },
        h('span', { class: 'ln' }, hit.line), h('span', { class: 'txt' }, marked(hit.text, hit.ranges)))))) : null,
    d.more ? h('div', { class: 'more' }, t('pm.moreHits', { n: d.more })) : null))));
}

// ------------------------------------------------------------------ frame
function go(name, folder = null, filters = null) {
  if (name !== 'search' && view.name === 'search') { $('#pm-search').value = ''; view.query = ''; searchSeq++; }
  view.name = name;
  if (folder !== null) view.folder = folder;
  if (name === 'home') view.folder = '';
  if (filters) view.filters = { ...filters };
  else if (name !== 'table') view.filters = {};
  render();
  $('#pm-content').scrollTop = 0;
}

function render() {
  closeFolderMenu();
  $('#rail-profile').classList.toggle('active', view.name === 'profile');
  if (view.name === 'profile') { renderProfilePage(); return; }
  if (!listing) { if (home) renderHomePage(); return; }
  document.title = listing.project.name;
  for (const b of document.querySelectorAll('#rail-nav [data-view]')) b.classList.toggle('active', b.dataset.view === view.name);
  $('#rail-search').classList.toggle('active', view.name === 'search');
  if (view.folder && !listing.folders.some((f) => f.path === view.folder)) view.folder = '';

  const crumbs = $('#pm-crumbs');
  crumbs.replaceChildren(view.name === 'home' && !view.folder
    ? h('span', { class: 'current project', title: listing.project.root }, hosted ? t('shell.home') : listing.project.name)
    : h('button', { class: 'project', title: listing.project.root, onclick: () => go('home') }, hosted ? t('shell.home') : listing.project.name));
  const add = (el) => crumbs.append(h('span', { class: 'sep' }, '›'), el);
  if (view.name === 'search') add(h('span', { class: 'current' }, t('pm.search')));
  else if (view.name === 'history') add(h('span', { class: 'current' }, t('sync.title')));
  else if (view.name === 'table' || view.name === 'folder') {
    const list = crumbsFor(view.folder);
    const top = view.name === 'table' ? t('pm.table') : t('pm.folders');
    add(list.length ? h('button', { onclick: () => go(view.name, '') }, top) : h('span', { class: 'current' }, top));
    list.forEach((c, i) => add(i === list.length - 1 ? h('span', { class: 'current' }, c.label) : h('button', { onclick: () => go(view.name, c.folder) }, c.label)));
  }
  // in the window's top bar the project button already names the project and the rail has Home:
  // below the home page the crumbs start with the view; in Folders and Table only the folder shown
  // is named, and its menu lists the folders above it up to the top (folderMenu)
  if (hosted && (view.name === 'folder' || view.name === 'table')) crumbs.replaceChildren(folderPicker());
  else if (hosted && crumbs.children.length > 1) for (let i = 0; i < 2; i++) crumbs.firstElementChild.remove();
  // where it is on disk: the project, or the folder shown
  const sub = (view.name === 'folder' || view.name === 'table') ? view.folder : '';
  const sep = listing.project.root.includes('\\') ? '\\' : '/';
  pathChip.set(sub ? `${listing.project.root}${sep}${sub.split('/').join(sep)}` : listing.project.root);
  revealRel = sub;
  $('#pm-folder-meta').hidden = !(view.name === 'folder' && view.folder);
  $('#pm-new').hidden = view.name !== 'folder';
  const root = $('#pm-content');
  root.replaceChildren();
  if (view.name === 'home') renderHome(root);
  else if (view.name === 'search') renderSearch(root);
  else if (view.name === 'table') renderTable(root);
  else if (view.name === 'history') renderHistory(root);
  else renderFolder(root);
}

// ------------------------------------------------------------------ page History and sharing
// The changes to every document (main/history.js), with View, Print and Restore; the sharing
// panel beside them.
const hist = { entries: null, git: false, error: null, q: '', doc: '', author: '', work: false, seq: 0 };
const KIND_CHIP = { approved: 'approved', review: 'review', draft: 'draft', obsolete: 'obsolete', restore: 'restore', work: 'work' };

async function loadHistory() {
  const seq = ++hist.seq;
  const r = await api.history();
  if (seq !== hist.seq) return;
  if (r?.error) { hist.error = r.error; hist.entries = []; } else Object.assign(hist, { entries: r.entries || [], git: !!r.git, error: null });
  if (view.name === 'history') renderHistoryList();
}

const docAt = (p) => listing?.docs.find((d) => d.path === p) || null;
const authorsOf = (entries) => [...new Set(entries.map((e) => e.author).filter(Boolean))].sort(collator().compare);

function renderHistory(root) {
  const docs = [...new Set((hist.entries || []).map((e) => e.path))].map((p) => ({ p, d: docAt(p) }))
    .sort((a, b) => collator().compare(a.d?.code || a.p, b.d?.code || b.p));
  const select = (key, label, options) => h('label', { class: 'hist-filter' }, label,
    h('select', { onchange: (e) => { hist[key] = e.target.value; renderHistoryList(); } },
      h('option', { value: '' }, t('hist.all')), options.map(([v, text]) => h('option', { value: v, selected: hist[key] === v }, text))));
  const seg = (on, label, work) => h('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on),
    onclick: () => { hist.work = work; render(); } }, label);
  root.append(h('div', { class: 'hist' },
    h('section', { class: 'hist-main' },
      h('div', { class: 'hist-head' }, h('h1', { class: 'hist-title' }, t('hist.changes')), h('span', { class: 'hist-lead' }, t('hist.lead'))),
      h('div', { class: 'hist-bar filters' },
        h('input', { type: 'search', class: 'hist-q', 'data-key': 'hist-q', value: hist.q, placeholder: t('hist.search'), 'aria-label': t('hist.search'),
          oninput: (e) => { hist.q = e.target.value; renderHistoryList(); } }),
        select('doc', t('hist.doc'), docs.map(({ p, d }) => [p, d ? [d.code, d.title].filter(Boolean).join(' ') : p])),
        select('author', t('hist.author'), authorsOf(hist.entries || []).map((a) => [a, a])),
        h('div', { class: 'hist-seg', role: 'group' }, seg(!hist.work, t('hist.versions'), false), seg(hist.work, t('hist.withWork'), true))),
      h('div', { id: 'hist-list', class: 'hist-list' })),
    h('aside', { class: 'hist-side' }, syncPanel())));
  renderHistoryList();
  loadHistory();
}

function dayLabel(date) {
  if (!date) return '';
  const d = new Date(`${date.slice(0, 10)}T12:00:00`);
  const today = new Date();
  const yesterday = new Date(Date.now() - 864e5);
  if (d.toDateString() === today.toDateString()) return t('hist.today');
  if (d.toDateString() === yesterday.toDateString()) return t('hist.yesterday');
  return new Intl.DateTimeFormat(lang, { dateStyle: 'full' }).format(d);
}
const timeOf = (e) => (e.at && e.at.length > 10 ? new Intl.DateTimeFormat(lang, { timeStyle: 'short' }).format(new Date(e.at)) : '');

function historyRows() {
  const q = hist.q.trim().toLocaleLowerCase(lang);
  return (hist.entries || []).filter((e) => {
    if (!hist.work && e.kind === 'work') return false;
    if (hist.doc && e.path !== hist.doc) return false;
    if (hist.author && e.author !== hist.author) return false;
    if (!q) return true;
    const d = docAt(e.path);
    return [d?.code, d?.title, e.path, e.note, e.author, e.approver, e.subject, e.version].filter(Boolean).join(' ').toLocaleLowerCase(lang).includes(q);
  });
}

function renderHistoryList() {
  const box = $('#hist-list');
  if (!box) return;
  box.replaceChildren();
  if (hist.entries === null) return;
  if (hist.error) { box.append(h('p', { class: 'pm-sync-error' }, hist.error)); return; }
  if (!hist.git && hist.entries.length) box.append(h('p', { class: 'hist-note' }, t('hist.noGit')));
  const rows = historyRows();
  if (!rows.length) { box.append(h('p', { class: 'pm-empty' }, hist.entries.length ? t('hist.noResults') : t('hist.empty'))); return; }
  let day = null;
  for (const e of rows) {
    const label = dayLabel(e.at || e.date);
    if (label !== day) { day = label; box.append(h('div', { class: 'hist-day' }, label)); }
    box.append(historyRow(e));
  }
}

function historyRow(e) {
  const d = docAt(e.path);
  const kind = e.kind === 'version' || e.kind === 'obsolete' ? e.status : e.kind;
  const chipText = e.kind === 'restore' ? t('hist.kind.restore') : e.kind === 'work' ? t('hist.kind.work') : statusDisplay(e.status, lang);
  const note = e.kind === 'restore' ? (e.annulled.length ? t('hist.restored', { version: e.version, list: e.annulled.join(', ') }) : t('hist.restoredNone', { version: e.version }))
    : e.kind === 'work' ? t('hist.workFiles', { files: e.files.map((f) => f.split('/').pop()).join(', ') }) : e.note;
  const viewable = hist.git && !!d && (e.kind === 'version' || e.kind === 'obsolete' || e.kind === 'work' || e.kind === 'restore');
  const target = e.kind === 'work' ? { path: e.path, commit: e.commit, date: e.date, author: e.author } : { path: e.path, version: e.version };
  const act = (fn) => async () => { const r = await fn(); if (r?.error) flash(r.error); };
  return h('div', { class: 'hist-row', title: e.path },
    h('span', { class: 'hist-time' }, timeOf(e)),
    h('span', { class: 'hist-doc' }, h('span', { class: 'hist-doc-title' }, d?.title || e.path.split('/').pop()),
      h('span', { class: 'hist-doc-code' }, d ? d.code || d.path : t('hist.missing'))),
    h('span', { class: 'hist-ver' }, e.version ? h('span', { class: 'hist-v' }, e.version) : null,
      h('span', { class: `hist-chip ${KIND_CHIP[kind] || 'work'}` }, chipText), e.current ? h('span', { class: 'hist-cur' }, t('ver.current')) : null),
    h('span', { class: 'hist-note-cell' }, note || ''),
    h('span', { class: 'hist-who' }, e.author || e.approver || ''),
    h('span', { class: 'hist-acts' },
      h('button', { type: 'button', class: 'hist-btn', disabled: !viewable, onclick: act(() => api.historyView(target)) }, t('hist.view')),
      h('button', { type: 'button', class: 'hist-btn', disabled: !viewable, onclick: act(() => api.historyPrint(target)) }, t('hist.print')),
      h('button', { type: 'button', class: 'hist-btn more', 'aria-label': t('hist.more'), title: t('hist.more'),
        disabled: !(viewable && e.kind === 'version'), onclick: () => historyMenu(e, d) }, '⋯')));
}

let flashTimer = null;
function flash(msg) {
  const box = $('#hist-list');
  if (!box) return;
  box.querySelector('.hist-flash')?.remove();
  box.prepend(h('p', { class: 'hist-flash' }, msg));
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => box.querySelector('.hist-flash')?.remove(), 8000);
}

async function historyMenu(e, d) {
  const action = await api.historyMenu();
  if (action === 'compare') { const r = await api.historyView({ path: e.path, version: e.version, compare: true }); if (r?.error) flash(r.error); }
  if (action !== 'restore') return;
  // what came after it: the later versions of that document, newest first
  const later = hist.entries.filter((x) => x.kind === 'version' && x.path === e.path);
  const idx = later.findIndex((x) => x.version === e.version);
  const r = await confirmRestore({
    t, name: d?.code || e.path.split('/').pop(), version: e.version, status: e.status, shared: !!syncSt?.remote,
    later: later.slice(0, Math.max(0, idx)).map((x) => ({ version: x.version, status: x.status, date: x.date, note: x.note })),
    run: () => api.historyRestore({ path: e.path, version: e.version }),
  });
  if (!r) return;
  await loadHistory();
  flash(r.warning || t('hist.done', { version: r.version }));
  loadSync();
}

// ------------------------------------------------------------------ history and sharing
const MIN_GIT = '2.31';

/** When something happened, in words: "today 10:42", "3 Dec 10:42". */
function whenText(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(lang, sameDay ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' }).format(d);
}

let syncBusy = null;      // the operation started from this window that is under way ('sync', 'create', …)
let syncMsg = null;       // the message of the last failed operation

/** The panel of the project home: git, the repository, the shared repository, conflicts. */
function syncPanel() {
  const st = syncSt;
  const el = h('section', { id: 'pm-sync', class: 'pm-sync' });
  const box = { append: (...nodes) => el.append(...nodes.filter(Boolean)) };   // optional lines are null
  if (!st) { el.hidden = true; return el; }
  const head = h('div', { class: 'pm-sync-head' }, h('h2', { class: 'pm-h' }, t('sync.title')));
  box.append(head);
  if (st.error) { box.append(h('p', { class: 'pm-sync-error' }, st.error)); return el; }
  const g = st.git;
  if (!g.available) {
    box.append(h('p', {}, g.version ? t('sync.oldGit', { min: MIN_GIT, version: g.version }) : t('sync.noGit')),
      h('p', { class: 'pm-sync-sub' }, t(`sync.install.${['darwin', 'win32'].includes(g.platform) ? g.platform : 'linux'}`)));
    return el;
  }
  const gitLine = h('p', { class: 'pm-sync-sub' }, t('sync.gitInfo', { version: g.version, source: t(`sync.src.${g.source}`) }));
  if (!st.repo) {
    box.append(h('p', {}, t('sync.off')),
      h('div', { class: 'pm-sync-actions' }, h('button', { class: 'primary', onclick: enableHistory }, t('sync.enable'))), gitLine);
    return el;
  }
  const where = st.repo.parent ? h('p', { class: 'pm-sync-sub' }, t('sync.inParent', { path: st.repo.root })) : null;
  if (!st.repo.trusted) {
    box.append(h('p', {}, t('sync.untrusted')), where,
      h('div', { class: 'pm-sync-actions' }, h('button', { onclick: trustRepository }, t('sync.trust'))), gitLine);
    return el;
  }
  head.append(h('span', { class: 'pm-sync-state on' }, st.branch ? t('sync.on', { branch: st.branch }) : t('sync.onNoBranch')));
  box.append(...identityLine(st));
  const doing = syncBusy || st.busy || null;     // st.busy: one started elsewhere (another window, the background fetch)
  const busy = !!doing;
  /** A button of the panel: disabled while anything runs, with a spinner while its own operation does. */
  const act = (label, onclick, { kind, primary, busyLabel } = {}) => {
    const mine = busy && [].concat(kind).includes(doing);
    return h('button', { class: [primary && 'primary', mine && 'busy'].filter(Boolean).join(' ') || null, disabled: busy, onclick },
      mine ? h('span', { class: 'spinner', 'aria-hidden': 'true' }) : null, mine && busyLabel ? busyLabel : label);
  };
  const errorLine = syncMsg ? h('p', { class: 'pm-sync-error', title: syncMsg.detail || '' }, syncMsg.error) : null;
  const notice = st.notice ? h('p', { class: 'pm-sync-notice' }, t(`sync.notice.${st.notice}`), ' ',
    h('button', { type: 'button', class: 'link', onclick: async () => { await api.syncDismiss(); loadSync(); } }, t('sync.ok'))) : null;
  const n = st.changes.length;

  if (!st.remote) {
    box.append(
      h('p', { class: 'pm-sync-line' }, h('span', { class: `dot ${n ? 'pending' : 'ok'}` }),
        n ? t(n === 1 ? 'sync.changes1' : 'sync.changes', { n }) : t('sync.noChanges')),
      h('p', {}, t('sync.local')), errorLine,
      h('div', { class: 'pm-sync-actions' },
        act(t('sync.createShared'), createShared, { kind: 'create', primary: true }),
        act(t('sync.connect'), () => connectRemote(), { kind: 'connect' })),
      where, gitLine);
    return el;
  }

  const remoteLine = h('p', { class: 'pm-sync-sub pm-sync-remote' }, `${t('sync.remote')}: `, h('span', { class: 'url', title: st.remote }, `‎${st.remote}‎`),
    h('button', { type: 'button', class: 'link', disabled: busy, onclick: () => connectRemote(st.remote) }, t('sync.change')),
    h('button', { type: 'button', class: 'link', disabled: busy, onclick: disconnectRemote }, t('sync.disconnect')));

  if (st.merging) {
    const k = st.conflicts.length;
    box.append(
      h('p', { class: 'pm-sync-line' }, h('span', { class: 'dot conflict' }),
        k ? t(k === 1 ? 'sync.conflicts1' : 'sync.conflicts', { n: k }) : t('sync.rs.done')),
      errorLine,
      h('div', { class: 'pm-sync-actions' },
        act(k ? t('sync.resolve') : t('sync.rs.finish'), k ? openResolver : finishSync, { kind: ['finish', 'sync'], primary: true }),
        act(t('sync.abort'), abortSync, { kind: 'abort' })),
      remoteLine, where);
    return el;
  }

  const toSend = n > 0 || st.ahead > 0 || !st.upstream;
  const parts = [];
  if (toSend) parts.push(st.upstream ? t('sync.toSend') : t('sync.notSent'));
  if (st.behind > 0) parts.push(t('sync.toReceive'));
  if (!parts.length) parts.push(t('sync.upToDate'));
  box.append(
    h('p', { class: 'pm-sync-line' }, h('span', { class: `dot ${toSend || st.behind ? 'pending' : 'ok'}` }), parts.join(' · '),
      h('span', { class: 'sep' }, '·'), h('span', { class: 'pm-sync-when' }, st.lastSync ? t('sync.lastSync', { when: whenText(st.lastSync) }) : t('sync.never'))),
    notice, errorLine,
    h('div', { class: 'pm-sync-actions' },
      act(t('sync.syncNow'), runSync, { kind: ['sync', 'fetch', 'connect'], primary: true, busyLabel: t('sync.syncing') }),
      h('label', { class: 'pm-sync-check' }, h('input', { type: 'checkbox', checked: settings.syncAutoFetch !== false,
        onchange: async (e) => { settings = await api.setSettings({ syncAutoFetch: e.target.checked }); } }), t('sync.autoFetch'))),
    remoteLine, where, gitLine);
  return el;
}

/** Runs an operation of the panel: busy meanwhile, its error shown, the panel refreshed. */
async function syncAction(kind, fn) {
  syncBusy = kind;
  syncMsg = null;
  await loadSync();
  let r;
  try { r = await fn(); } finally { syncBusy = null; }
  if (r?.login) {                // the server wants an access: sign in, then the same operation again
    await loadSync();
    const id = await loginDialog({ host: r.host, url: r.url, identityId: syncSt?.identityId });
    if (id) {
      if (!syncSt?.identityId) await api.syncSetIdentity(id);
      return syncAction(kind, fn);
    }
  }
  if (r?.error) syncMsg = r;
  else if (r?.state) syncSt = r.state;
  await loadSync();
  if (r?.conflicts?.length) openResolver();
  return r;
}

const runSync = () => syncAction('sync', () => api.syncRun());
const abortSync = () => syncAction('abort', () => api.syncAbort());
async function createShared() {
  const folder = await api.syncPickFolder('create');
  if (folder) syncAction('create', () => api.syncCreateShared(folder));
}
function connectRemote(current = '') {
  ask({
    title: t('sync.connectTitle'), okLabel: t('sync.connectBtn'), hint: () => t('sync.urlHint'),
    fields: [{ id: 'url', label: t('sync.url'), value: current, placeholder: 'https://… · /Volumes/NAS/project.git',
               browse: { label: t('sync.browse'), pick: () => api.syncPickFolder('link') } }],
    ok: async ({ url }) => {
      if (!url.trim()) return t('sync.err.BAD_URL');
      const r = await syncAction('connect', () => api.syncConnect(url.trim()));
      return r?.error || null;
    },
  });
}
const disconnectRemote = () => syncAction('disconnect', () => api.syncDisconnect());

/** Every conflict resolved: the merge is concluded and the synchronization goes on. */
async function finishSync() {
  const dlg = $('#sync-dialog');
  const r = await syncAction('finish', () => api.syncFinish());
  if (r?.error) { if (dlg.open) $('#sync-error').textContent = r.error; return; }
  if (!r?.conflicts?.length) { rs.files = []; if (dlg.open) dlg.close(); }
}

// ---- conflicts: one file at a time, block by block
const rs = { files: [], current: null, file: null, choices: [] };

async function openResolver() {
  const dlg = $('#sync-dialog');
  const st = await api.syncState();
  if (st && !st.error) syncSt = st;
  const pending = (syncSt?.conflicts || []).map((c) => c.path);
  rs.files = [...new Set([...rs.files.filter((f) => syncSt?.merging), ...pending])];
  rs.pending = new Set(pending);
  if (!rs.pending.has(rs.current)) rs.current = pending[0] || null;
  rs.file = null;
  if (rs.current) {
    const f = await api.syncConflict(rs.current);
    rs.file = f?.error ? null : f;
    rs.choices = rs.file?.kind === 'text' ? rs.file.blocks.filter((b) => 'ours' in b).map(() => null) : [];
  }
  renderResolver();
  if (!dlg.open) dlg.showModal();
}

function renderResolver() {
  const dlg = $('#sync-dialog');
  const shownOf = (p) => syncSt?.conflicts?.find((c) => c.path === p)?.shown || p;
  const list = h('ul', { class: 'rs-files' }, rs.files.map((p) => h('li', {},
    h('button', { type: 'button', class: `${p === rs.current ? 'current' : ''}${rs.pending.has(p) ? '' : ' done'}`, disabled: !rs.pending.has(p),
      onclick: async () => { rs.current = p; await openResolver(); } }, shownOf(p), rs.pending.has(p) ? null : h('small', {}, ` · ${t('sync.rs.resolved')}`)))));
  const body = h('div', { class: 'rs-body' });
  const resolve = async (choice) => {
    const r = await api.syncResolve(rs.current, choice);
    if (r?.error) { $('#sync-error').textContent = r.error; return; }
    rs.current = null;
    await openResolver();
    loadSync();
  };
  const f = rs.file;
  if (!rs.pending.size) {
    body.append(h('p', { class: 'rs-done' }, t('sync.rs.done')));
  } else if (f?.kind === 'text') {
    const total = rs.choices.length;
    let n = 0;
    for (const b of f.blocks) {
      if ('text' in b) { body.append(h('pre', { class: 'rs-common' }, b.text)); continue; }
      const i = n++;
      const pick = (c) => { rs.choices[i] = c; renderResolver(); };
      const side = (key, text) => h('button', { type: 'button', class: `rs-side${rs.choices[i] === key || rs.choices[i] === 'both' ? ' chosen' : ''}`, onclick: () => pick(key) },
        h('div', { class: 'rs-label' }, t(key === 'ours' ? 'sync.rs.mine' : 'sync.rs.theirs')), h('pre', {}, text || t('sync.rs.empty')));
      body.append(h('div', { class: 'rs-block' },
        h('div', { class: 'rs-block-head' }, t('sync.rs.block', { n: i + 1, total }),
          h('button', { type: 'button', class: `link${rs.choices[i] === 'both' ? ' chosen' : ''}`, onclick: () => pick('both') }, t('sync.rs.both'))),
        h('div', { class: 'rs-sides' }, side('ours', b.ours), side('theirs', b.theirs))));
    }
  } else if (f?.kind === 'binary') {
    body.append(h('p', {}, t('sync.rs.binary')), h('div', { class: 'rs-sides' },
      h('button', { type: 'button', class: 'rs-side', onclick: () => resolve('ours') }, h('div', { class: 'rs-label' }, t('sync.rs.mine')), t('sync.rs.size', { n: f.size.ours })),
      h('button', { type: 'button', class: 'rs-side', onclick: () => resolve('theirs') }, h('div', { class: 'rs-label' }, t('sync.rs.theirs')), t('sync.rs.size', { n: f.size.theirs }))));
  } else if (f?.kind === 'deleted') {
    const keep = f.ours ? 'ours' : 'theirs';
    body.append(h('p', {}, t(f.ours ? 'sync.rs.deletedTheirs' : 'sync.rs.deletedOurs')), f.text !== null ? h('pre', { class: 'rs-common' }, f.text) : null,
      h('div', { class: 'pm-sync-actions' },
        h('button', { type: 'button', onclick: () => resolve(keep) }, t('sync.rs.keep')),
        h('button', { type: 'button', onclick: () => resolve(keep === 'ours' ? 'theirs' : 'ours') }, t('sync.rs.delete'))));
  }
  const textFile = f?.kind === 'text' && rs.pending.size;
  $('#sync-files').replaceChildren(list);
  $('#sync-body').replaceChildren(...[body].filter(Boolean));
  $('#sync-error').textContent = '';
  $('#sync-actions').replaceChildren(...[
    h('button', { type: 'button', onclick: async () => { dlg.close(); await abortSync(); } }, t('sync.abort')),
    h('span', { class: 'spacer' }),
    textFile ? h('button', { type: 'button', onclick: () => resolve('ours') }, t('sync.rs.useMine')) : null,
    textFile ? h('button', { type: 'button', onclick: () => resolve('theirs') }, t('sync.rs.useTheirs')) : null,
    textFile ? h('button', { type: 'button', class: 'primary', onclick: () => {
      if (rs.choices.some((c) => !c)) { $('#sync-error').textContent = t('sync.rs.choose'); return; }
      resolve({ choices: rs.choices });
    } }, t('sync.rs.apply')) : null,
    !rs.pending.size ? h('button', { type: 'button', class: 'primary', onclick: finishSync }, t('sync.rs.finish')) : null,
    h('button', { type: 'button', onclick: () => dlg.close() }, t('sync.rs.close')),
  ].filter(Boolean));
}

async function loadSync() {
  if (!listing) return;
  try { syncSt = await api.syncState(); } catch { syncSt = null; }
  const el = $('#pm-sync');
  if (el) el.replaceWith(syncPanel());
}

async function enableHistory() {
  await loadIdentities();
  const done = (r) => { if (r?.error) return t('sync.failed', { msg: r.error }); syncSt = r.state; render(); return null; };
  if (ids.identities.length === 1) {          // the only identity: nothing to choose
    const err = done(await api.syncEnable({ id: ids.identities[0].id }));
    if (err) { syncSt = { ...syncSt, error: err }; render(); }
    return;
  }
  if (ids.identities.length) {
    ask({
      title: t('sync.identityTitle'), okLabel: t('sync.enable'), hint: () => t('sync.identityHint'),
      fields: [{ id: 'identity', label: t('id.loginIdentity'), options: ids.identities.map(identityOption), value: ids.defaultId }],
      ok: async ({ identity }) => done(await api.syncEnable({ id: identity })),
    });
    return;
  }
  const id = await api.syncIdentity();
  ask({
    title: t('sync.identityTitle'), okLabel: t('sync.enable'), hint: () => t('sync.identityHint'),
    fields: [{ id: 'name', label: t('sync.name'), value: id?.name || id?.suggested || '' },
             { id: 'email', label: t('sync.email'), value: id?.email || '', placeholder: 'name@example.com' }],
    ok: async ({ name, email }) => {
      if (!name.trim() || !email.trim()) return t('sync.identityMissing');
      if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) return t('sync.badEmail');
      return done(await api.syncEnable({ name, email }));
    },
  });
}

async function trustRepository() {
  const r = await api.syncTrust();
  if (r?.trusted) await loadSync();
}

// ------------------------------------------------------------------ home page (no project)
async function cloneProject() {
  await loadIdentities();
  const fields = [{ id: 'url', label: t('sync.url'), value: '', placeholder: 'https://github.com/… · git@… · /Volumes/NAS/project.git',
                    browse: { label: t('sync.browse'), pick: () => api.syncPickFolder('link') } }];
  if (ids.identities.length) {
    fields.push({ id: 'identity', label: t('id.cloneIdentity'), value: ids.defaultId,
                  options: [...ids.identities.map(identityOption), ['', t('id.noneOption')]] });
  }
  ask({
    title: t('sync.cloneTitle'), okLabel: t('sync.cloneBtn'), hint: () => t('sync.cloneHint'), fields,
    ok: async ({ url, identity }) => {
      if (!url.trim()) return t('sync.err.BAD_URL');
      const folder = await api.syncPickFolder('clone');
      if (!folder) return false;
      let id = identity || null;
      for (;;) {
        const r = await api.syncClone({ url: url.trim(), folder, identity: id });
        if (!r?.login) return r?.error || null;
        const got = await loginDialog({ host: r.host, url: r.url, identityId: id });
        if (!got) return r.error;
        id = got;
      }
    },
  });
}

// ------------------------------------------------------------------ identities
// Who signs the changes, and the accesses to servers (main/identities.js). The page is the
// avatar of the rail, in a project window and on the home page; the sharing panel chooses one.
const identityOption = (x) => [x.id, `${x.label} · ${x.email}`];
const urlHost = (u) => { try { return /^https?:/i.test(u) ? new URL(u).host.toLowerCase() : null; } catch { return null; } };
const initials = (s) => String(s || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

async function loadIdentities() {
  try { const r = await api.identities(); if (r && !r.error) ids = r; } catch { /* keep the last list */ }
  return ids;
}

/** Where a server's tokens are made, and what to give them. */
function tokenHelp(host) {
  const h = String(host || '');
  if (h === 'github.com' || h.endsWith('.ghe.com')) return { kind: 'github', url: `https://${h}/settings/personal-access-tokens/new` };
  if (h === 'gitlab.com' || /(^|\.)gitlab\./.test(h)) return { kind: 'gitlab', url: `https://${h}/-/user_settings/personal_access_tokens` };
  if (h === 'codeberg.org' || /(^|\.)(gitea|forgejo)\./.test(h)) return { kind: 'gitea', url: `https://${h}/user/settings/applications` };
  if (h === 'bitbucket.org') return { kind: 'bitbucket', url: 'https://id.atlassian.com/manage-profile/security/api-tokens' };
  return { kind: 'other', url: null };
}

/** "Sign in to <host>": user and token, tried on the repository; resolves to the identity's id, or null. */
function loginDialog({ host, url, identityId = null }) {
  return new Promise((resolve) => {
    const help = tokenHelp(host);
    const list = ids.identities;
    let result = null;
    const row = (label, input, id) => h('div', { class: 'ps-row', id }, h('label', {}, label), input);
    const idSel = list.length ? h('select', {}) : null;
    if (idSel) {
      idSel.replaceChildren(...list.map((x) => h('option', { value: x.id }, identityOption(x)[1])), h('option', { value: '__new' }, t('id.newOption')));
      idSel.value = list.some((x) => x.id === identityId) ? identityId : ids.defaultId || list[0].id;
    }
    const name = h('input', { type: 'text', spellcheck: 'false' });
    const email = h('input', { type: 'text', spellcheck: 'false', placeholder: 'name@example.com' });
    const user = h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off' });
    const token = h('input', { type: 'password', autocomplete: 'off' });
    const remember = h('input', { type: 'checkbox', checked: ids.canEncrypt, disabled: !ids.canEncrypt });
    const err = h('p', { class: 'fm-error' });
    const ok = h('button', { class: 'primary', value: 'ok' }, t('id.loginBtn'));
    const newRows = [row(t('sync.name'), name), row(t('sync.email'), email)];
    const fillUser = () => {
      const x = list.find((i) => i.id === idSel?.value);
      const a = x?.accounts.find((y) => y.host === host);
      if (a?.user) user.value = a.user;
      const fresh = !idSel || idSel.value === '__new';
      for (const r of newRows) r.hidden = !fresh;
    };
    idSel?.addEventListener('change', fillUser);
    const form = h('form', { method: 'dialog' },
      h('h2', {}, t('id.loginTitle', { host })),
      h('p', { class: 'fm-hint' }, h('small', {}, t('id.loginIntro', { url }))),
      idSel ? row(t('id.loginIdentity'), idSel) : null, ...newRows,
      row(t('id.user'), user), row(t('id.token'), token),
      h('p', { class: 'login-help' }, h('small', {}, t(`id.help.${help.kind}`), help.url ? ' ' : null,
        help.url ? h('a', { href: help.url, target: '_blank' }, t('id.help.link')) : null)),
      h('label', { class: 'login-remember' }, remember, ' ', t('id.remember')),
      ids.canEncrypt ? null : h('p', {}, h('small', {}, t('id.noKeyring'))),
      err,
      h('div', { class: 'actions' }, h('button', { value: 'cancel', type: 'submit' }, t('dlg.cancel')), ok));
    const dlg = h('dialog', { class: 'login-dialog' }, form);
    form.addEventListener('submit', async (e) => {
      if (e.submitter?.value === 'cancel') return;
      e.preventDefault();
      const fresh = !idSel || idSel.value === '__new';
      if (fresh && (!name.value.trim() || !email.value.trim())) { err.textContent = t('id.err.IDENTITY_INCOMPLETE'); return; }
      if (!token.value.trim()) { err.textContent = t('id.err.ACCOUNT_INCOMPLETE'); return; }
      ok.disabled = true;
      ok.textContent = t('id.checking');
      err.textContent = '';
      const r = await api.identityLogin({ identity: fresh ? { name: name.value, email: email.value } : idSel.value,
                                          url, user: user.value, token: token.value, remember: remember.checked });
      ok.disabled = false;
      ok.textContent = t('id.loginBtn');
      if (r?.error) { err.textContent = r.error; return; }
      token.value = '';
      result = r.identity;
      await loadIdentities();
      dlg.close();
    });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    document.body.append(dlg);
    fillUser();
    dlg.showModal();
    (idSel && idSel.value === '__new' ? name : user.value ? token : user).focus();
  });
}

function editIdentity(x = null) {
  ask({
    title: t(x ? 'id.editTitle' : 'id.newTitle'), okLabel: t('id.save'), hint: () => t('sync.identityHint'),
    fields: [{ id: 'name', label: t('sync.name'), value: x?.name || '' },
             { id: 'email', label: t('sync.email'), value: x?.email || '', placeholder: 'name@example.com' },
             { id: 'label', label: t('id.label'), value: x && x.label !== x.name ? x.label : '', placeholder: t('id.labelHint') }],
    ok: async (v) => (await api.identitySave({ id: x?.id, ...v }))?.error || null,
  });
}

function addAccount(x) {
  ask({
    title: t('id.addTitle'), okLabel: t('id.save'), hint: () => t('id.addHint'),
    fields: [{ id: 'host', label: t('id.host'), value: '', placeholder: 'github.com' },
             { id: 'user', label: t('id.user'), value: '' },
             { id: 'token', label: t('id.token'), value: '', type: 'password' }],
    ok: async (v) => (await api.identityAddAccount(x.id, { ...v, remember: true }))?.error || null,
  });
}

function identityCard(x) {
  return h('article', { class: 'pf-card' },
    h('div', { class: 'pf-card-head' },
      h('span', { class: 'pf-avatar' }, initials(x.name)),
      h('div', { class: 'pf-who' },
        h('div', { class: 'pf-label' }, x.label, x.default ? h('span', { class: 'pf-badge' }, t('id.default')) : null),
        h('div', { class: 'pf-sub' }, `${x.name} · ${x.email}`)),
      h('div', { class: 'pf-card-actions' },
        h('button', { onclick: () => editIdentity(x) }, t('id.edit')),
        x.default ? null : h('button', { onclick: () => api.identityDefault(x.id) }, t('id.makeDefault')),
        h('button', { onclick: () => api.identityRemove(x.id) }, t('id.remove')))),
    h('div', { class: 'pf-accounts' },
      h('h3', {}, t('id.accounts')),
      x.accounts.length
        ? h('ul', {}, x.accounts.map((a) => h('li', {},
          h('span', { class: 'pf-host' }, a.host), h('span', { class: 'pf-user' }, a.user || '—'),
          a.remembered ? null : h('span', { class: 'pf-session' }, a.usable ? t('id.sessionOnly') : '—'),
          h('button', { class: 'link', onclick: () => api.identityRemoveAccount(x.id, a.host) }, t('id.removeAccount')))))
        : h('p', { class: 'pf-empty' }, t('id.noAccounts')),
      h('button', { class: 'link pf-add', onclick: () => addAccount(x) }, t('id.addAccount'))));
}

function renderProfilePage() {
  for (const b of document.querySelectorAll('#rail-nav [data-view]')) b.classList.remove('active');
  $('#rail-search')?.classList.remove('active');
  document.title = listing ? listing.project.name : 'mdQuillPress';
  $('#pm-crumbs').replaceChildren(...(listing && !hosted
    ? [h('button', { class: 'project', title: listing.project.root, onclick: () => go('home') }, listing.project.name), h('span', { class: 'sep' }, '›')]
    : []), h('span', { class: 'current' }, t('id.title')));
  for (const id of ['#pm-folder-meta', '#pm-new']) $(id).hidden = true;
  $('#pm-content').replaceChildren(h('div', { class: 'pf' },
    h('div', { class: 'pf-top' },
      h('div', {}, h('h1', {}, t('id.title')), h('p', { class: 'pf-intro' }, t('id.intro'))),
      h('button', { class: 'primary', onclick: () => editIdentity() }, t('id.new'))),
    ids.canEncrypt ? null : h('p', { class: 'pf-note' }, t('id.noKeyring')),
    ids.identities.length ? h('div', { class: 'pf-list' }, ids.identities.map(identityCard)) : h('p', { class: 'pm-empty' }, t('id.none')),
    h('p', { class: 'pf-foot' }, t('id.ssh'))));
}

/** "Works as" of the sharing panel: the project's identity, and whether it can reach the server. */
function identityLine(st) {
  const list = ids.identities;
  const sel = h('select', { class: 'pm-sync-id', disabled: syncBusy || !!st.busy });
  sel.append(...(st.identityId ? [] : [h('option', { value: '' }, st.identity?.email ? t('id.notListed', st.identity) : t('id.choose'))]),
    ...list.map((x) => h('option', { value: x.id }, identityOption(x)[1])), h('option', { value: '__manage' }, t('id.manage')));
  sel.value = st.identityId || '';
  sel.addEventListener('change', async () => {
    const v = sel.value;
    if (v === '__manage') { sel.value = st.identityId || ''; go('profile'); return; }
    if (!v) return;
    const r = await api.syncSetIdentity(v);
    if (r?.error) syncMsg = r; else if (r?.state) syncSt = r.state;
    loadSync();
  });
  const host = urlHost(st.remote);
  const x = list.find((i) => i.id === st.identityId);
  const warn = host && x && !x.accounts.some((a) => a.host === host && a.usable)
    ? h('p', { class: 'pm-sync-sub' }, t('id.noAccess', { host })) : null;
  return [h('p', { class: 'pm-sync-id-line' }, h('span', {}, `${t('id.workAs')}:`), sel), warn];
}

const ICON = {
  newProject: 'M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM12 10.5v5M9.5 13h5',
  openProject: 'M3 7V5h6l2 2h10v12H3zM3 10h18',
  cloneProject: 'M7 17a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8.5a3.75 3.75 0 0 1 .5 7.47M12 11v8M9 16l3 3 3-3',
  newDoc: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6',
  openDoc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 16h4',
  example: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z',
  guide: 'M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h6M8 10h6',
  project: 'M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4',
};
const tile = (d, color) => h('span', { class: 'ic', style: color ? `--c:${color}` : null }, svg(d));

function renderHomePage() {
  document.title = 'mdQuillPress';
  for (const b of document.querySelectorAll('#rail-nav [data-view]')) b.classList.toggle('active', b.dataset.view === 'home');
  $('#pm-crumbs').replaceChildren(...(hosted ? [] : [h('span', { class: 'current project none' }, t('pm.noProject'))]));
  pathChip?.set(null);
  for (const id of ['#pm-folder-meta', '#pm-new']) $(id).hidden = true;
  const root = $('#pm-content');
  const action = (key, d, color, fn) => h('button', { class: 'pm-action', style: `--c:${color}`, onclick: fn },
    tile(d, color), h('div', {}, h('div', { class: 't' }, t(`home.${key}`)), h('div', { class: 'd' }, t(`home.${key}Hint`))));
  const run = (a, arg) => () => api.app(a, arg);
  root.replaceChildren(
    h('div', { class: 'pm-hero' }, h('img', { src: '../icon.png', alt: '' }),
      h('div', {}, h('h1', {}, t('home.welcome')), h('p', {}, t('home.subtitle', { version: home.version })))),
    h('div', { class: 'pm-actions' },
      action('newProject', ICON.newProject, '#e39a1c', run('newProject')),
      action('openProject', ICON.openProject, '#5865f2', run('openProject')),
      action('newDoc', ICON.newDoc, '#1f9d63', run('newDoc')),
      action('openDoc', ICON.openDoc, '#2f7bf5', run('openDoc')),
      action('cloneProject', ICON.cloneProject, '#7a5af8', cloneProject),
      action('example', ICON.example, '#e0457b', run('exampleProject')),
      action('guide', ICON.guide, '#0e9aa7', run('guide'))));

  root.append(h('h2', { class: 'pm-h' }, t('home.recentProjects')));
  root.append(home.projects.length ? h('div', { class: 'pm-grid' }, home.projects.map((p) => h('button', {
    class: `pm-card project${p.exists ? '' : ' missing'}`, title: p.path, onclick: () => (p.exists ? api.app('openProject', p.path) : null),
  }, tile(ICON.project, '#5865f2'), h('div', {}, h('div', { class: 'title' }, p.name), h('div', { class: 'sub' }, p.exists ? p.path : t('home.missing'))),
  h('span', { class: 'forget', role: 'button', title: t('home.forget'), onclick: (e) => { e.stopPropagation(); api.app('forgetProject', p.path); } }, '×'))))
    : h('p', { class: 'pm-empty' }, t('home.noProjects')));

  root.append(h('h2', { class: 'pm-h' }, t('home.recentDocs')));
  root.append(home.documents.length ? h('div', { class: 'pm-grid' }, home.documents.map((d) => h('button', {
    class: `pm-card recent${d.exists ? '' : ' missing'}`, title: d.path, onclick: () => (d.exists ? api.app('openRecent', d.path) : null),
  }, tile(ICON.doc, '#2f7bf5'), h('div', {},
    h('div', { class: 'title' }, d.name),
    h('div', { class: 'sub' }, d.exists ? [d.project ? `${d.project} · ` : '', fmtDate(d.mtime)] : t('home.missing')),
    h('div', { class: 'file' }, d.dir)),
  h('span', { class: 'forget', role: 'button', title: t('home.forget'), onclick: (e) => { e.stopPropagation(); api.app('forgetDoc', d.path); } }, '×'))))
    : h('p', { class: 'pm-empty' }, t('home.noDocs')));
}

let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    if (!listing) { home = await api.home(); if (home) render(); return; }
    const next = await api.list();
    if (next) localized(next.docs);
    if (next && view.name === 'search') { listing = next; runSearch(); return; }
    if (next) { listing = next; if (!document.activeElement?.closest?.('.filters')) render(); else renderKeepingFocus(document.activeElement.dataset.key); }
    loadSync();
  } finally { refreshing = false; }
}

// ------------------------------------------------------------------ rail
function openSettings() {
  openSettingsDialog({ t, settings, templates, setSettings: (patch) => api.setSettings(patch) });
}

function setupRail() {
  const tip = $('#rail-tip');
  for (const b of document.querySelectorAll('#pm-rail [data-tip-key]')) {
    const [label, sub] = t(b.dataset.tipKey).replace('⌘', document.body.classList.contains('mac') ? '⌘' : 'Ctrl+').split('\n');
    b.setAttribute('aria-label', label);
    const show = () => {
      tip.replaceChildren(label, ...(sub ? [h('small', {}, sub)] : []));
      tip.hidden = false;
      const r = b.getBoundingClientRect();
      tip.style.left = `${r.right + 10}px`;
      tip.style.top = `${Math.max(6, Math.min(innerHeight - tip.offsetHeight - 6, r.top + r.height / 2 - tip.offsetHeight / 2))}px`;
    };
    b.addEventListener('mouseenter', show);
    b.addEventListener('focus', show);
    b.addEventListener('mouseleave', () => { tip.hidden = true; });
    b.addEventListener('blur', () => { tip.hidden = true; });
    b.addEventListener('click', () => { tip.hidden = true; });
  }
  for (const b of document.querySelectorAll('#rail-nav [data-view]')) {
    // Folders (and Table) clicked while shown: back to the top folder
    b.onclick = () => {
      if (!listing) { view.name = 'home'; render(); return; }
      const v = b.dataset.view;
      const again = v === view.name && (v === 'folder' || v === 'table');
      go(v, again ? '' : v === 'folder' ? view.folder : null);
    };
  }
  $('#rail-search').onclick = () => { const s = $('#pm-search'); s.focus(); s.select(); };
  $('#rail-project').onclick = () => openMeta({ kind: 'project' });
  $('#rail-projects').onclick = () => api.app('home');
  $('#rail-templates').onclick = () => api.app('templates');
  $('#rail-settings').onclick = openSettings;
  $('#rail-profile').onclick = () => { view.name = 'profile'; render(); $('#pm-content').scrollTop = 0; };
}

async function boot() {
  const init = await api.init();
  lang = init.lang;
  t = makeT(init.lang);
  pathChip = createPathChip({ t, copy: (p) => api.copyText(p), reveal: () => api.reveal(revealRel) });
  pathChip.set(null);
  $('#pm-crumbs').after(pathChip.el);
  document.documentElement.lang = init.lang;
  document.body.classList.toggle('mac', init.platform === 'darwin');
  document.body.classList.toggle('hosted', new URLSearchParams(location.search).has('hosted'));   // a page in a window with the shell (main/hosts.js)
  hosted = document.body.classList.contains('hosted');
  if (hosted) mountTopNav($('#pm-head'), api.nav);
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  templates = init.templates || [];
  settings = init.settings || {};
  listing = init.listing;
  localized(listing?.docs);
  home = init.home;
  document.body.classList.toggle('home', !listing);
  setupRail();
  await loadIdentities();
  api.onIdentities(async () => {
    await loadIdentities();
    if (view.name === 'profile') render(); else if (listing) loadSync();
  });
  createMoreMenu({
    t, host: $('#pm-head'), getSettings: () => settings, setSettings: (patch) => api.setSettings(patch),
    items: () => [
      ...(listing ? [{ label: t('pm.settings'), onClick: () => openMeta({ kind: 'project' }) },
                     { label: t('pm.reveal'), onClick: () => api.reveal(view.name === 'home' ? '' : view.folder) }, null] : []),
      { label: t('pm.templatesTip'), onClick: () => api.app('templates') },
      { label: `${t('set.title')}…`, onClick: openSettings },
    ],
  });
  api.onSettings((s) => { const relang = s.language !== settings.language; settings = s; if (relang) api.reload(); });
  api.onTemplates((list) => { templates = list; });
  api.onMenu((cmd) => { if (cmd === 'newFromTemplate') newFromTemplate(); else if (cmd === 'settings') openSettings(); else if (cmd === 'cloneProject' && !listing) cloneProject(); else if (cmd === 'find' && listing) { $('#pm-search').focus(); $('#pm-search').select(); } });
  const startView = new URLSearchParams(location.search).get('view');
  if (!listing) { api.onChanged(refresh); if (startView === 'profile') view.name = 'profile'; render(); return; }
  $('#pm-folder-meta').onclick = () => openMeta({ kind: 'folder', rel: view.folder });
  $('#pm-folder-meta').title = t('pm.folderMeta');
  $('#pm-new').onclick = toggleNewMenu;
  api.onChanged(refresh);
  const search = $('#pm-search');
  search.placeholder = t('pm.searchPlaceholder');
  search.addEventListener('input', onSearchInput);
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && search.value) { e.preventDefault(); search.value = ''; onSearchInput(); }
    if (e.key === 'Enter') { clearTimeout(searchTimer); runSearch(); }
  });
  window.addEventListener('keydown', folderUp);
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && !document.querySelector('dialog[open]')) { e.preventDefault(); search.focus(); search.select(); }
  });
  api.onSyncChanged(() => { loadSync(); if (view.name === 'history') loadHistory(); });
  loadSync();
  const start = new URLSearchParams(location.search).get('view');
  if (['folder', 'table'].includes(start)) go(start, start === 'folder' ? 'Procedure' : '');
  else if (start === 'history') go('history');
  else if (start === 'profile') go('profile');
  else render();
  if (start === 'settings') openMeta({ kind: 'project' });
  if (start === 'search') { search.value = 'qualita procedura'; onSearchInput(); }
  if (start === 'new-doc') { go('folder', 'Procedure/Produzione'); newDocument(); }
  if (start === 'move') { go('folder', 'Procedure'); moveItem({ kind: 'folder', path: 'Procedure/Acquisti' }); }
  if (start === 'folder-meta') { go('folder', 'Procedure/Acquisti'); openMeta({ kind: 'folder', rel: 'Procedure/Acquisti' }); }
}

boot();
