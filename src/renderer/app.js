// Document window: editor, live preview, outline, toolbar, status bar, autosave.
import DOMPurify from 'dompurify';
import * as ed from './editor.js';
import { composeDocument, dirUrl } from '../shared/layout.js';
import { parseFrontMatter, metaText } from '../shared/frontmatter.js';
import { makeT, LANGUAGES } from '../shared/i18n.js';
import { sanitizeConfig } from './dom-utils.js';
import * as fmd from './frontmatter-dialog.js';

const $ = (s) => document.querySelector(s);
const qp = window.qp;

const ICONS = {
  new: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 11v6M9 14h6"/>',
  open: '<path d="M3 7V5h6l2 2h10v12H3z"/><path d="M3 10h18"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><path d="M8 20v-6h8v6"/>',
  h: '<path d="M5 5v14M14 5v14M5 12h9"/><path d="M18 19v-6l-2 1"/>',
  ul: '<circle cx="5" cy="7" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="17" r="1"/><path d="M9 7h11M9 12h11M9 17h11"/>',
  ol: '<path d="M4 6h2v4M4 10h3M4 14h3l-3 4h3"/><path d="M10 7h10M10 12h10M10 17h10"/>',
  task: '<rect x="3" y="5" width="6" height="6" rx="1"/><path d="M4.5 8l1.2 1.2L8 6.8"/><rect x="3" y="14" width="6" height="6" rx="1"/><path d="M12 8h9M12 17h9"/>',
  quote: '<path d="M6 7h4v5H7c0 2 1 3 3 3"/><path d="M14 7h4v5h-3c0 2 1 3 3 3"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-9 8"/>',
  codeblock: '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>',
  table: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 10h18M3 15h18M9 5v14M15 5v14"/>',
  source: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13 6l-2 12"/>',
  split: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M12 5v14"/>',
  preview: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  outline: '<path d="M4 6h16M8 10h12M8 14h12M4 18h16"/>',
  pdf: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 13h6M9 16h4"/>',
  eye: '<path d="M6 3h8l4 4v6"/><path d="M6 3v18h6"/><circle cx="17" cy="17" r="3"/><path d="M19.2 19.2L21 21"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  layout: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M4 7h16M4 17h16M8 11h8M8 14h5"/>',
  frontmatter: '<path d="M8 4H6v16h2M16 4h2v16h-2"/><path d="M9.5 9h5M9.5 12h5M9.5 15h3"/>',
  autosave: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><path d="M12 13.5a2.5 2.5 0 1 0 2.4 3.2M14.6 13.2v1.9h-1.9"/>',
  rename: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13 7l4 4"/>',
  move: '<path d="M3 7V5h6l2 2h10v12H3z"/><path d="M10 13h7M14 10l3 3-3 3"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`;

let t = (k) => k;
let settings;
let editor;
let view;
let state = { filePath: null, savedDoc: '', readOnly: false, title: null };
let templates = [];
// Templates chosen in the toolbar for the live preview and for the PDF; the front matter `template:`
// sets both.
let previewTemplate = null;
let exportTemplate = null;
const tplCache = new Map();
let tplVersion = 0;
let frameReady = false;
let pendingRender = null;
let renderTimer = null;
let autosaveTimer = null;
let activePane = 'editor';
let lastHeadings = [];

// ------------------------------------------------------------------ boot
async function boot() {
  const init = await qp.init();
  settings = init.settings;
  t = makeT(init.lang);
  templates = init.templates;
  document.body.classList.toggle('mac', init.platform === 'darwin');
  document.documentElement.lang = init.lang;
  state = { filePath: init.filePath, savedDoc: init.saved ?? init.content, readOnly: init.readOnly, title: init.title };
  previewTemplate = validTemplate(settings.defaultTemplate);
  exportTemplate = validTemplate(settings.exportTemplate);

  translate();
  buildFileBar();
  buildToolbar();
  fillTemplateSelect();

  editor = ed.createEditor($('#editor-pane'), {
    doc: init.content, settings, readOnly: init.readOnly,
    onChange: onDocChanged, onSelection: updatePosition, onScroll: onEditorScroll, onDropFiles,
  });
  view = editor.view;
  setViewMode(settings.viewMode, false);
  document.body.classList.toggle('show-outline', !!settings.outline);
  setupSplitter();
  updateTitle();
  updatePosition(view.state);
  updateWords();
  schedulePreview(0);
  view.focus();

  qp.onLoad(onLoad);
  qp.onSaveAndClose(async () => { if (await save(false)) qp.closeNow(); });
  qp.onMenu(onMenu);
  qp.onSettings(onSettings);
  qp.onTemplates((list) => {
    templates = list; tplCache.clear(); tplVersion++;
    previewTemplate = validTemplate(previewTemplate);
    exportTemplate = validTemplate(exportTemplate);
    fillTemplateSelect(); schedulePreview(0);
  });
  window.addEventListener('message', onFrameMessage);
  window.addEventListener('blur', () => { if (settings.autosave && isDirty() && state.filePath) save(false, true); });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])];
    for (const f of files) { const p = qp.pathForFile(f); if (/\.(md|markdown|mdown|mkd|txt)$/i.test(p)) qp.openPath(p); }
  });
  $('#st-template').addEventListener('click', () => qp.manageTemplates(currentTemplateId()));
  if (isDirty()) { lastDirty = true; qp.setState(true); updateTitle(); }
}

function translate() {
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
}

// ------------------------------------------------------------------ toolbar
function button(parent, { id, icon: ic, text, label, title, onClick, cls = '' }) {
  const b = document.createElement('button');
  b.className = `tb-btn ${cls}`;
  if (id) b.id = id;
  b.title = title || label || '';
  b.innerHTML = (ic ? icon(ic) : '') + (text ? `<span class="txt">${text}</span>` : '') + (label ? `<span class="lbl">${label}</span>` : '');
  b.addEventListener('click', onClick);
  parent.append(b);
  return b;
}

function buildToolbar() {
  const f = $('#tb-file');
  button(f, { icon: 'new', title: t('tb.new'), onClick: () => qp.newDoc() });
  button(f, { icon: 'open', title: t('tb.open'), onClick: () => qp.openDialog() });
  button(f, { icon: 'save', title: t('tb.save'), onClick: () => save(false) });

  const fm = $('#tb-format');
  button(fm, { text: 'B', title: t('menu.bold'), onClick: () => command('bold') });
  button(fm, { text: '<i>I</i>', title: t('menu.italic'), onClick: () => command('italic') });
  button(fm, { text: '<s>S</s>', title: t('menu.strike'), onClick: () => command('strike') });
  button(fm, { icon: 'h', title: t('menu.heading'), onClick: () => command('cycleHeading') });
  button(fm, { icon: 'ul', title: t('menu.bullet'), onClick: () => command('bullet') });
  button(fm, { icon: 'ol', title: t('menu.numbered'), onClick: () => command('numbered') });
  button(fm, { icon: 'task', title: t('menu.task'), onClick: () => command('task') });
  button(fm, { icon: 'quote', title: t('menu.quote'), onClick: () => command('quote') });
  button(fm, { icon: 'link', title: t('menu.link'), onClick: () => command('link') });
  button(fm, { icon: 'image', title: t('menu.image'), onClick: () => command('image') });
  button(fm, { icon: 'codeblock', title: t('menu.codeBlock'), onClick: () => command('codeBlock') });
  button(fm, { icon: 'table', title: t('menu.table'), onClick: () => command('table') });
  button(fm, { icon: 'frontmatter', title: t('menu.frontMatter'), onClick: () => command('frontMatter') });

  const v = $('#tb-view');
  button(v, { id: 'btn-outline', icon: 'outline', title: t('tb.outline'), onClick: () => qp.setSettings({ outline: !settings.outline }) });
  for (const [mode, ic] of [['source', 'source'], ['split', 'split'], ['preview', 'preview']]) {
    button(v, { id: `btn-${mode}`, icon: ic, title: t(`menu.${mode}`), onClick: () => setViewMode(mode) });
  }

  const p = $('#tb-pdf');
  button(p, { icon: 'layout', title: t('menu.manageTemplates'), onClick: () => qp.manageTemplates(currentTemplateId()) });
  button(p, { icon: 'eye', label: t('tb.pdfPreview'), title: t('tb.pdfPreview'), onClick: () => exportPdf(true) });
  button(p, { icon: 'pdf', label: t('tb.exportPdf'), title: t('menu.exportPdf'), cls: 'primary', onClick: () => exportPdf(false) });
  button(p, { icon: 'gear', title: t('tb.settings'), onClick: openSettings });
  $('#template-select').addEventListener('change', (e) => chooseTemplate(e.target.value));
  $('#export-select').addEventListener('change', (e) => { exportTemplate = e.target.value; updateTemplateStatus(); });
}

function fillTemplateSelect() {
  for (const [sel, kind] of [[$('#template-select'), 'preview'], [$('#export-select'), 'export']]) {
    sel.innerHTML = '';
    for (const tp of templates) sel.add(new Option(tp.name, tp.id));
    sel.value = currentTemplateId(kind);
  }
  syncTemplateSelects();
}

/** With `template:` in the front matter both selectors show it and are locked. */
function syncTemplateSelects() {
  const fm = frontMatterTemplate();
  for (const [sel, kind] of [[$('#template-select'), 'preview'], [$('#export-select'), 'export']]) {
    const id = currentTemplateId(kind);
    if (sel.value !== id) sel.value = id;
    sel.disabled = !!fm;
    sel.title = fm ? t('tb.fromFrontMatter') : '';
  }
  updateTemplateStatus();
}

function updateTemplateStatus() {
  const name = (id) => templates.find((x) => x.id === id)?.name || id;
  const p = currentTemplateId('preview');
  const x = currentTemplateId('export');
  $('#st-template').textContent = p === x ? `${t('tb.template')}: ${name(p)}`
    : `${t('tb.previewTemplate')}: ${name(p)} · ${t('tb.exportTemplate')}: ${name(x)}`;
}

// ------------------------------------------------------------------ file bar
function buildFileBar() {
  const fb = (id, ic, label, title) => {
    const b = $(id);
    b.innerHTML = `${icon(ic)}<span class="lbl">${label}</span>`;
    b.title = title || label;
    return b;
  };
  fb('#fb-rename', 'rename', t('fb.rename')).addEventListener('click', startRename);
  fb('#fb-move', 'move', t('fb.move'), t('fb.moveHint')).addEventListener('click', moveFile);
  fb('#fb-autosave', 'autosave', t('fb.autosave'), t('fb.autosaveHint')).addEventListener('click',
    () => qp.setSettings({ autosave: !settings.autosave }));
  $('#fb-name').addEventListener('click', startRename);
  $('#fb-dir').addEventListener('click', () => qp.reveal());
  const input = $('#fb-name-input');
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finishRename(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finishRename(false); }
  });
  input.addEventListener('blur', () => finishRename(true));
  updateAutosaveButton();
}

function updateAutosaveButton() {
  const b = $('#fb-autosave');
  b.classList.toggle('on', !!settings.autosave);
  b.setAttribute('aria-pressed', String(!!settings.autosave));
  b.title = `${t('fb.autosaveHint')} — ${settings.autosave ? t('fb.on') : t('fb.off')}`;
}

function startRename() {
  if (!state.filePath) { save(true); return; }
  const input = $('#fb-name-input');
  const name = displayName();
  input.value = name;
  input.hidden = false;
  $('#fb-name').hidden = true;
  input.style.width = `${Math.max(240, name.length * 9 + 40)}px`;
  input.focus();
  input.setSelectionRange(0, name.replace(/\.[^.]+$/, '').length);
}

let renaming = false;
async function finishRename(apply) {
  const input = $('#fb-name-input');
  if (input.hidden || renaming) return;
  renaming = true;
  const name = input.value.trim();
  input.hidden = true;
  $('#fb-name').hidden = false;
  if (apply && name && name !== displayName()) {
    const r = await qp.rename(name);
    if (r?.error) status(r.error, true);
    else if (r?.filePath) { state.filePath = r.filePath; status(t('st.renamed', { name: displayName() })); }
  }
  renaming = false;
  updateTitle();
  if (document.activeElement === document.body) view.focus();
}

async function moveFile() {
  if (!state.filePath) { save(true); return; }
  const r = await qp.move();
  if (r?.error) status(r.error, true);
  else if (r?.filePath) { state.filePath = r.filePath; updateTitle(); schedulePreview(0); status(t('st.moved', { path: r.filePath })); }
}

// ------------------------------------------------------------------ front matter dialog
async function openFrontMatter() {
  const dlg = $('#fm-dialog');
  const text = content();
  const { meta, error } = parseFrontMatter(text);
  $('#fm-error').textContent = error ? t('st.yamlError', { msg: error }) : '';
  const box = $('#fm-fields');
  box.innerHTML = '';
  const fields = [];
  const known = new Set();
  const addRow = (fs, key, kind, options, placeholder = '') => {
    known.add(key);
    const row = document.createElement('div');
    row.className = 'fm-row';
    const label = document.createElement('label');
    label.textContent = key;
    label.title = t(`fm.k.${key}`) === `fm.k.${key}` ? key : t(`fm.k.${key}`);
    const v = meta[key];
    const multiline = v !== null && typeof v === 'object';
    const orig = fmd.valueText(v);
    let input;
    if (multiline) {
      input = document.createElement('textarea');
      input.rows = Math.min(8, orig.split('\n').length + 1);
    } else if (kind === 'select' || kind === 'template') {
      input = document.createElement('select');
      const opts = kind === 'template' ? [['', '—'], ...templates.map((x) => [x.id, `${x.name} (${x.id})`])] : options;
      for (const [val, lbl] of opts) input.add(new Option(lbl, val));
      if (orig && ![...input.options].some((o) => o.value === orig)) input.add(new Option(orig, orig));
    } else {
      input = document.createElement('input');
      input.type = 'text';
      input.placeholder = placeholder;
    }
    input.value = orig;
    input.id = `fm-${key}`;
    label.htmlFor = input.id;
    const mark = () => input.classList.toggle('set', input.value.trim() !== '');
    input.addEventListener('input', mark);
    mark();
    row.append(label, input);
    fs.append(row);
    fields.push({ key, kind, input, orig, multiline });
  };
  const group = (title) => {
    const fs = document.createElement('fieldset');
    const lg = document.createElement('legend');
    lg.textContent = title;
    fs.append(lg);
    box.append(fs);
    return fs;
  };
  for (const [title, list] of fmd.fieldGroups(t)) {
    const fs = group(title);
    for (const [key, kind, options] of list) addRow(fs, key, kind, options);
  }
  try {
    const tpl = await getTemplate(currentTemplateId('preview'));
    const vars = Object.entries(tpl.manifest.variables || {}).filter(([k]) => !known.has(k));
    if (vars.length) {
      const fs = group(t('fm.variables', { name: templates.find((x) => x.id === tpl.id)?.name || tpl.id }));
      for (const [k, def] of vars) addRow(fs, k, 'text', null, String(def).split('\n')[0]);
    }
  } catch { /* template not readable: no variables */ }
  const others = fmd.otherKeys(meta, known);
  if (others.length) {
    const fs = group(t('fm.other'));
    for (const k of others) addRow(fs, k, 'text');
  }

  $('#fm-form').onsubmit = (e) => {
    if (e.submitter?.value !== 'apply') return;
    const changes = fields.filter((f) => f.input.value !== f.orig)
      .map((f) => ({ key: f.key, value: f.input.value, kind: f.kind, multiline: f.multiline }));
    if (!changes.length) return;
    let next;
    try { next = fmd.applyChanges(content(), changes); }
    catch (err) { e.preventDefault(); $('#fm-error').textContent = err.message; return; }
    const cur = content();
    view.dispatch({ changes: { from: 0, to: cur.length, insert: next }, userEvent: 'input.frontmatter' });
    schedulePreview(0);
  };
  dlg.showModal();
  box.querySelector('input, select, textarea')?.focus();
}

// ------------------------------------------------------------------ document state
const content = () => (view ? view.state.doc.toString() : state.savedDoc);
const isDirty = () => content() !== state.savedDoc;

function displayName() {
  if (state.filePath) return state.filePath.split(/[\\/]/).pop();
  return state.title || t('app.untitled');
}

function updateTitle() {
  const dirty = isDirty();
  document.title = `${displayName()}${dirty ? ' •' : ''} — mdQuillPress`;
  $('#fb-name').textContent = displayName();
  $('#fb-name').title = state.filePath ? t('fb.renameHint') : t('fb.saveHint');
  $('#fb-dirty').hidden = !dirty;
  $('#fb-readonly').hidden = !state.readOnly;
  $('#fb-readonly').textContent = t('fb.readOnly');
  const dir = state.filePath ? state.filePath.replace(/[\\/][^\\/]*$/, '') : '';
  $('#fb-dir').textContent = dir ? `— ${dir.replace(/^\/Users\/[^/]+/, '~')}` : '';
  $('#fb-dir').title = dir ? t('menu.revealFile') : '';
  $('#fb-dir').hidden = !dir;
  $('#fb-move').disabled = !state.filePath;
  $('#st-file').textContent = state.filePath || '';
  $('#st-file').title = state.filePath || '';
}

let lastDirty = null;
function onDocChanged() {
  const dirty = isDirty();
  if (dirty !== lastDirty) { qp.setState(dirty); lastDirty = dirty; updateTitle(); }
  else if (!dirty) qp.setState(false);
  updateWords();
  schedulePreview();
  scheduleAutosave();
}

function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  if (!settings.autosave || !state.filePath || state.readOnly) return;
  autosaveTimer = setTimeout(() => { if (isDirty()) save(false, true); }, Math.max(1, settings.autosaveDelay || 2) * 1000);
}

async function save(saveAs, auto = false) {
  clearTimeout(autosaveTimer);
  const text = content();
  const r = await qp.save(text, saveAs);
  if (!r) return false;
  state.filePath = r.filePath;
  state.savedDoc = text;
  state.readOnly = false;
  editor.setReadOnly(false);
  lastDirty = isDirty();
  qp.setState(lastDirty, text);
  updateTitle();
  status(auto ? t('st.autosaved') : t('st.saved'));
  if (lastDirty) scheduleAutosave();
  schedulePreview(0);
  return true;
}

function onLoad({ filePath, content: text, keepView }) {
  const sel = view.state.selection.main.head;
  const scroll = view.scrollDOM.scrollTop;
  state.filePath = filePath;
  state.savedDoc = text;
  state.readOnly = false;
  editor.setReadOnly(false);
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text },
                  selection: { anchor: keepView ? Math.min(sel, text.length) : 0 } });
  if (keepView) view.scrollDOM.scrollTop = scroll;
  lastDirty = false;
  qp.setState(false, text);
  updateTitle();
  schedulePreview(0);
}

let statusTimer;
function status(msg, error = false) {
  const el = $('#st-msg');
  el.textContent = msg;
  el.classList.toggle('error', error);
  clearTimeout(statusTimer);
  if (!error) statusTimer = setTimeout(() => { el.textContent = ''; }, 4000);
}

function updatePosition(st) {
  const head = st.selection.main.head;
  const line = st.doc.lineAt(head);
  $('#st-pos').textContent = t('st.line', { l: line.number, c: head - line.from + 1 });
}

let wordsTimer;
function updateWords() {
  clearTimeout(wordsTimer);
  wordsTimer = setTimeout(() => {
    const text = parseFrontMatter(content()).body;
    const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;
    $('#st-words').textContent = `${t('st.words', { n: words.toLocaleString() })} · ${t('st.chars', { n: text.length.toLocaleString() })}`;
  }, 200);
}

// ------------------------------------------------------------------ templates
function validTemplate(id) {
  return templates.some((x) => x.id === id) ? id : (templates.find((x) => x.id === 'modern') || templates[0])?.id;
}

function frontMatterTemplate() {
  const id = metaText(parseFrontMatter(content()).meta.template);
  return id && templates.some((x) => x.id === id) ? id : null;
}

/** @param {'preview'|'export'} kind */
function currentTemplateId(kind = 'preview') {
  return frontMatterTemplate() || (kind === 'export' ? exportTemplate : previewTemplate);
}

function chooseTemplate(id) {
  previewTemplate = id;
  syncTemplateSelects();
  schedulePreview(0);
}

async function getTemplate(id) {
  if (!tplCache.has(id)) tplCache.set(id, await qp.loadTemplate(id));
  return tplCache.get(id);
}

// ------------------------------------------------------------------ preview
function schedulePreview(delay) {
  clearTimeout(renderTimer);
  const d = delay ?? Math.min(400, 60 + view.state.doc.length / 2000);
  renderTimer = setTimeout(renderPreview, d);
}

async function renderPreview() {
  const text = content();
  const id = currentTemplateId('preview');
  syncTemplateSelects();
  let tpl;
  try { tpl = await getTemplate(id); } catch (e) { status(e.message, true); return; }
  const doc = composeDocument({ markdown: text, template: tpl, filePath: state.filePath, lang: document.documentElement.lang,
                                mode: 'preview', sanitize: (h) => DOMPurify.sanitize(h, sanitizeConfig) });
  if (doc.result.error) status(t('st.yamlError', { msg: doc.result.error }), true);
  else if ($('#st-msg').classList.contains('error')) status('');
  renderOutline(doc.result.headings, doc.result.title);
  const msg = {
    type: 'render', html: doc.html, templateId: tpl.id, templateCssUrl: `${tpl.cssUrl}?v=${tplVersion}`,
    baseHref: state.filePath ? dirUrl(state.filePath) : '', page: doc.page, assets: tpl.assets, coverHtml: doc.coverHtml,
  };
  if (!frameReady) { pendingRender = msg; return; }
  $('#preview').contentWindow.postMessage(msg, '*');
}

function onFrameMessage(e) {
  if (e.source !== $('#preview').contentWindow) return;
  const msg = e.data || {};
  if (msg.type === 'frame-ready') {
    frameReady = true;
    if (pendingRender) { $('#preview').contentWindow.postMessage(pendingRender, '*'); pendingRender = null; }
  } else if (msg.type === 'scroll') {
    if (settings.syncScroll && activePane === 'preview' && settings.viewMode === 'split') ed.scrollToLine(view, msg.line);
  } else if (msg.type === 'link') {
    const href = msg.href;
    if (/^(https?:|mailto:)/i.test(href)) qp.openExternal(href);
    else if (/\.(md|markdown|mdown|mkd)(#.*)?$/i.test(href)) qp.openPath(decodeURIComponent(href.replace(/#.*$/, '')));
  } else if (msg.type === 'reveal-source') {
    if (settings.viewMode === 'preview') setViewMode('split');
    ed.goToLine(view, msg.line);
  }
}

function onEditorScroll() {
  if (!settings.syncScroll || activePane !== 'editor' || settings.viewMode !== 'split' || !frameReady) return;
  $('#preview').contentWindow.postMessage({ type: 'scrollToLine', line: ed.topLine(view) }, '*');
}

function renderOutline(headings, title) {
  const key = JSON.stringify(headings.map((h) => [h.level, h.text, h.line])) + title;
  if (key === lastHeadings) return;
  lastHeadings = key;
  const list = $('#outline-list');
  list.innerHTML = '';
  if (!headings.length) { list.innerHTML = `<div class="empty">${t('outline.empty')}</div>`; return; }
  for (const h of headings) {
    const a = document.createElement('a');
    a.className = `l${h.level}`;
    a.textContent = (h.number ? `${h.number} ` : '') + h.text;
    a.title = h.text;
    a.addEventListener('click', () => {
      ed.goToLine(view, h.line);
      if (frameReady) $('#preview').contentWindow.postMessage({ type: 'reveal', line: h.line }, '*');
    });
    list.append(a);
  }
}

// ------------------------------------------------------------------ view modes and splitter
function setViewMode(mode, persist = true) {
  const ws = $('#workspace');
  ws.classList.remove('mode-source', 'mode-split', 'mode-preview');
  ws.classList.add(`mode-${mode}`);
  for (const m of ['source', 'split', 'preview']) $(`#btn-${m}`)?.classList.toggle('active', m === mode);
  settings.viewMode = mode;
  if (persist) qp.setSettings({ viewMode: mode });
  if (mode !== 'preview') requestAnimationFrame(() => view.requestMeasure());
}

function setupSplitter() {
  const sp = $('#splitter');
  const ed1 = $('#editor-pane');
  const pv = $('#preview-pane');
  const apply = (ratio) => { ed1.style.flex = `${ratio} 1 0`; pv.style.flex = `${1 - ratio} 1 0`; };
  apply(settings.splitRatio || 0.5);
  sp.addEventListener('pointerdown', (e) => {
    sp.setPointerCapture(e.pointerId);
    sp.classList.add('dragging');
    document.body.classList.add('dragging-split');
    const left = ed1.getBoundingClientRect().left;
    const total = ed1.offsetWidth + pv.offsetWidth;
    let ratio = settings.splitRatio;
    const move = (ev) => { ratio = Math.min(0.85, Math.max(0.15, (ev.clientX - left) / total)); apply(ratio); };
    const up = () => {
      sp.removeEventListener('pointermove', move);
      sp.classList.remove('dragging');
      document.body.classList.remove('dragging-split');
      qp.setSettings({ splitRatio: ratio });
    };
    sp.addEventListener('pointermove', move);
    sp.addEventListener('pointerup', up, { once: true });
  });
  $('#editor-pane').addEventListener('pointerenter', () => { activePane = 'editor'; });
  $('#editor-pane').addEventListener('keydown', () => { activePane = 'editor'; }, true);
  $('#preview').addEventListener('pointerenter', () => { activePane = 'preview'; });
}

// ------------------------------------------------------------------ commands
let headingCycle = 0;
async function command(cmd, arg) {
  if (state.readOnly && !['save', 'saveAs', 'exportPdf', 'pdfPreview', 'find', 'view', 'settings', 'reveal', 'template'].includes(cmd)) return;
  switch (cmd) {
    case 'save': return save(false);
    case 'saveAs': return save(true);
    case 'exportPdf': return exportPdf(false);
    case 'pdfPreview': return exportPdf(true);
    case 'reveal': return qp.reveal();
    case 'settings': return openSettings();
    case 'view': return setViewMode(arg);
    case 'template': return chooseTemplate(arg);
    case 'find': return ed.find(view, false);
    case 'replace': return ed.find(view, true);
    case 'bold': return ed.toggleInline(view, '**');
    case 'italic': return ed.toggleInline(view, '*');
    case 'strike': return ed.toggleInline(view, '~~');
    case 'code': return ed.toggleInline(view, '`');
    case 'link': return ed.insertLink(view, false);
    case 'image': {
      const p = await qp.pickImage();
      if (p) ed.insertLink(view, true, p.replace(/ /g, '%20'));
      return;
    }
    case 'heading': return ed.setHeading(view, arg);
    case 'cycleHeading': {
      const line = view.state.doc.lineAt(view.state.selection.main.head).text;
      const cur = (line.match(/^#{1,6}(?=\s)/) || [''])[0].length;
      headingCycle = (cur + 1) % 4;
      return ed.setHeading(view, headingCycle);
    }
    case 'bullet': case 'numbered': case 'task': case 'quote': return ed.toggleLinePrefix(view, cmd);
    case 'codeBlock': return ed.insertCodeBlock(view);
    case 'table': return ed.insertTable(view);
    case 'formatTable': return ed.formatTable(view);
    case 'hr': return ed.insertBlock(view, '---');
    case 'pageBreak': return ed.insertBlock(view, '\\newpage');
    case 'frontMatter': return openFrontMatter();
    case 'rename': return startRename();
    case 'move': return moveFile();
    default: return undefined;
  }
}
const onMenu = (cmd, arg) => command(cmd, arg);

async function onDropFiles(files, pos) {
  for (const f of files) {
    const abs = qp.pathForFile(f);
    if (!abs) continue;
    if (/\.(md|markdown|mdown|mkd|txt)$/i.test(abs)) { qp.openPath(abs); continue; }
    if (/\.(png|jpe?g|gif|svg|webp)$/i.test(abs)) {
      const rel = (await qp.relativePath(abs)).replace(/ /g, '%20');
      const name = abs.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
      view.dispatch({ changes: { from: pos, insert: `![${name}](${rel})` }, userEvent: 'input.drop' });
    }
  }
}

async function exportPdf(preview) {
  status(t('st.exporting'));
  const r = await qp.exportPdf(content(), currentTemplateId('export'), preview);
  if (!r) { status(''); return; }
  if (r.error) status(r.error, true);
  else status(preview ? '' : t('st.exported', { name: r.outPath.split(/[\\/]/).pop() }));
}

// ------------------------------------------------------------------ settings
function onSettings(s) {
  const prev = settings;
  settings = s;
  if (prev.wrap !== s.wrap) editor.setWrap(s.wrap);
  if (prev.lineNumbers !== s.lineNumbers) editor.setLineNumbers(s.lineNumbers);
  if (prev.fontSize !== s.fontSize) editor.setFontSize(s.fontSize);
  document.body.classList.toggle('show-outline', !!s.outline);
  $('#btn-outline')?.classList.toggle('active', !!s.outline);
  if (prev.autosave !== s.autosave || prev.autosaveDelay !== s.autosaveDelay) { scheduleAutosave(); updateAutosaveButton(); }
  if (prev.autosave !== s.autosave) status(s.autosave ? t('st.autosaveOn') : t('st.autosaveOff'));
  if (prev.language !== s.language) { qp.setState(isDirty(), content()); location.reload(); return; }
  if (prev.defaultTemplate !== s.defaultTemplate) { previewTemplate = validTemplate(s.defaultTemplate); fillTemplateSelect(); schedulePreview(0); }
  if (prev.exportTemplate !== s.exportTemplate) { exportTemplate = validTemplate(s.exportTemplate); fillTemplateSelect(); }
}

function openSettings() {
  const dlg = $('#settings-dialog');
  const form = $('#settings-form');
  const lang = $('#s-language');
  lang.innerHTML = '';
  lang.add(new Option(t('set.auto'), 'auto'));
  for (const [code, name] of LANGUAGES) lang.add(new Option(name, code));
  for (const dt of [$('#s-defaultTemplate'), $('#s-exportTemplate')]) {
    dt.innerHTML = '';
    for (const tp of templates) dt.add(new Option(tp.name, tp.id));
  }
  for (const el of form.elements) {
    if (!el.name || !(el.name in settings)) continue;
    if (el.type === 'checkbox') el.checked = !!settings[el.name];
    else el.value = settings[el.name];
  }
  form.onchange = (e) => {
    const el = e.target;
    const v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
    qp.setSettings({ [el.name]: v });
  };
  dlg.showModal();
}

boot().catch((e) => { document.body.textContent = `Startup error: ${e.message}`; console.error(e); });
