// Document window: editor, live preview, outline, toolbar, status bar, autosave.
import DOMPurify from 'dompurify';
import { createPathChip, tildePath } from './path-chip.js';
import { mountTopNav } from './topnav.js';
import * as ed from './editor.js';
import { composeDocument, dirUrl } from '../shared/layout.js';
import { parseFrontMatter, splitFrontMatter, setFrontMatterKey } from '../shared/frontmatter.js';
import { resolveMeta, templateIdOf, DOC_KEYS } from '../shared/metadata.js';
import { makeT } from '../shared/i18n.js';
import { sanitizeConfig } from './dom-utils.js';
import * as fmd from './frontmatter-dialog.js';
import { buildMetaForm } from './meta-form.js';
import { openSettingsDialog } from './settings-dialog.js';
import { createMoreMenu } from './more-menu.js';
import { boolSwitch } from './tristate.js';
import { undo, redo } from '@codemirror/commands';
import { createVersionsUi, renderDiff } from './versions-ui.js';
import { confirmRestore } from './restore-dialog.js';
import { openTemplatePicker, printThumb } from './template-picker.js';
import { openNewFromTemplate } from './new-from-template.js';
import { openSaveAsTemplate } from './save-as-template.js';

const $ = (s) => document.querySelector(s);
const qp = window.qp;

const ICONS = {
  project: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M8 13h8M8 16h5"/>',
  new: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 11v6M9 14h6"/>',
  fromTemplate: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M4 7.5h16M8 11h8M8 14h8M8 17h5"/>',
  saveTemplate: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M4 7.5h16M12 11v6M9 14h6"/>',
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
  frontmatter: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18"/><circle cx="7.5" cy="13.2" r="1"/><circle cx="7.5" cy="16.4" r="1"/><path d="M10.5 13.2h6.5M10.5 16.4h4.5"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  autosave: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><path d="M12 13.5a2.5 2.5 0 1 0 2.4 3.2M14.6 13.2v1.9h-1.9"/>',
  rename: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13 7l4 4"/>',
  move: '<path d="M3 7V5h6l2 2h10v12H3z"/><path d="M10 13h7M14 10l3 3-3 3"/>',
  commit: '<circle cx="12" cy="12" r="3.2"/><path d="M3 12h5.8M15.2 12H21"/>',
  diff: '<circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M6 8.2V17a1 1 0 0 0 1 1h5M18 15.8V7a1 1 0 0 0-1-1h-5"/><path d="M10 16l2 2-2 2M14 4l-2 2 2 2"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 3.5v5h5M12 7.5V12l3 2"/>',
  send: '<path d="M4 12l16-8-5.5 16-2.8-6.2z"/><path d="M11.7 13.8L20 4"/>',
  chev: '<path d="M7 10l5 5 5-5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`;

let t = (k) => k;
let settings;
let editor;
let view;
let state = { filePath: null, savedDoc: '', readOnly: false, title: null };
// metadata from outside the file (project, folder and document records, see shared/metadata.js)
let metaLayers = [];
let pathChip = null;      // the path beside the name (path-chip.js)
let project = null;          // {root, name} when the file belongs to a project
let templates = [];
// Two print templates, one for the live preview and one for the PDF: the one the metadata name
// (`template:`) for both, else each one's default of the settings. Another one chosen in the
// picker overrides it for this window only, for that side.
const TPL_KINDS = ['preview', 'export'];
const defaults = { preview: null, export: null };
const tplOverride = { preview: null, export: null };
const tplCache = new Map();
let tplVersion = 0;
let frameReady = false;
let pendingRender = null;
let renderTimer = null;
let autosaveTimer = null;
let activePane = 'editor';
let lastHeadings = [];
let versions = null;          // Version and Status groups of the toolbar (versions-ui.js)
let viewInfo = null;          // the version this window shows read only (page History and sharing), or null

// ------------------------------------------------------------------ boot
async function boot() {
  const init = await qp.init();
  settings = init.settings;
  t = makeT(init.lang);
  templates = init.templates;
  document.body.classList.toggle('mac', init.platform === 'darwin');
  document.body.classList.toggle('hosted', new URLSearchParams(location.search).has('hosted'));   // a view in a window with the shell (main/hosts.js)
  if (document.body.classList.contains('hosted')) mountTopNav($('#filebar'), qp.nav);
  document.documentElement.lang = init.lang;
  state = { filePath: init.filePath, savedDoc: init.saved ?? init.content, readOnly: init.readOnly, title: init.title };
  metaLayers = init.layers || [];
  project = init.project || null;
  viewInfo = init.view || null;
  document.body.classList.toggle('viewing', !!viewInfo);
  defaults.preview = validTemplate(settings.defaultTemplate);
  defaults.export = validTemplate(settings.exportTemplate || settings.defaultTemplate);

  translate();
  buildFileBar();
  buildToolbar();
  updateTemplateButton();

  editor = ed.createEditor($('#editor-host'), {
    doc: init.content, settings, readOnly: init.readOnly,
    onChange: onDocChanged, onSelection: updatePosition, onScroll: onEditorScroll, onDropFiles, onPasteImages,
  });
  view = editor.view;
  if (!viewInfo) {
    versions = createVersionsUi({
      qp, t, icon, button, isDirty, content, status,
      hasFile: () => !!state.filePath,
      saveDoc: () => save(false),
      onWorking: () => schedulePreview(0),
      extract: async () => { const ctx = await qp.metaContext(); return !!ctx && extractFrontMatter(ctx); },
    });
    versions.refresh();
    qp.onVerChanged?.(() => versions.refresh());
  } else setupViewBar();
  setViewMode(settings.viewMode, false);
  document.body.classList.toggle('show-outline', !!settings.outline);
  setupSplitter();
  if (init.gotoLine) requestAnimationFrame(() => ed.goToLine(view, init.gotoLine - 1));
  updateTitle();
  updatePosition(view.state);
  updateWords();
  schedulePreview(0);
  view.focus();

  qp.onLoad(onLoad);
  qp.onProject(onProject);
  qp.onGoto((line) => ed.goToLine(view, line - 1));
  qp.onSaveAndClose(async () => { if (await save(false)) qp.closeNow(); });
  qp.onMenu(onMenu);
  qp.onSettings(onSettings);
  qp.onTemplates((list) => {
    templates = list; tplCache.clear(); tplVersion++;
    for (const k of TPL_KINDS) {
      defaults[k] = validTemplate(defaults[k]);
      if (tplOverride[k] && !templates.some((x) => x.id === tplOverride[k])) tplOverride[k] = null;
    }
    updateTemplateButton(); schedulePreview(0);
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
  $('#st-font').addEventListener('click', () => zoom(0, 'editor'));
  $('#st-zoom').addEventListener('click', () => zoom(0, 'preview'));
  // pinch on a trackpad, or Ctrl/⌘ + wheel, over the editor: its text size (not the page's zoom)
  let wheelAcc = 0;
  $('#editor-pane').addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    wheelAcc += e.deltaY;
    if (Math.abs(wheelAcc) < 40) return;
    zoom(wheelAcc < 0 ? 1 : -1, 'editor');
    wheelAcc = 0;
  }, { passive: false });
  updateZoomStatus();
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
  button(f, { icon: 'fromTemplate', title: t('menu.newFromTemplate'), onClick: () => command('newFromTemplate') });
  button(f, { icon: 'open', title: t('tb.open'), onClick: () => qp.openDialog() });
  button(f, { icon: 'save', title: t('tb.save'), onClick: () => save(false) });
  button(f, { icon: 'saveTemplate', title: t('menu.saveAsTemplate'), onClick: () => command('saveAsTemplate') });

  button($('#tb-meta'), { id: 'btn-meta', icon: 'frontmatter', label: t('tb.frontMatter'), title: t('menu.frontMatter'), cls: 'meta', onClick: () => command('frontMatter') });

  const fm = $('#format-bar');
  fm.setAttribute('aria-label', t('tb.formatBar'));
  const sep = () => fm.append(Object.assign(document.createElement('span'), { className: 'fb-sep-v' }));
  button(fm, { icon: 'undo', title: t('menu.undo'), onClick: () => { undo(view); view.focus(); } });
  button(fm, { icon: 'redo', title: t('menu.redo'), onClick: () => { redo(view); view.focus(); } });
  sep();
  button(fm, { text: 'B', title: t('menu.bold'), onClick: () => command('bold') });
  button(fm, { text: '<i>I</i>', title: t('menu.italic'), onClick: () => command('italic') });
  button(fm, { text: '<s>S</s>', title: t('menu.strike'), onClick: () => command('strike') });
  button(fm, { icon: 'h', title: t('menu.heading'), onClick: () => command('cycleHeading') });
  sep();
  button(fm, { icon: 'ul', title: t('menu.bullet'), onClick: () => command('bullet') });
  button(fm, { icon: 'ol', title: t('menu.numbered'), onClick: () => command('numbered') });
  button(fm, { icon: 'task', title: t('menu.task'), onClick: () => command('task') });
  button(fm, { icon: 'quote', title: t('menu.quote'), onClick: () => command('quote') });
  sep();
  button(fm, { icon: 'link', title: t('menu.link'), onClick: () => command('link') });
  button(fm, { icon: 'image', title: t('menu.image'), onClick: () => command('image') });
  button(fm, { icon: 'codeblock', title: t('menu.codeBlock'), onClick: () => command('codeBlock') });
  button(fm, { icon: 'table', title: t('menu.table'), onClick: () => command('table') });
  fm.append(Object.assign(document.createElement('span'), { className: 'fb-grow' }));
  button(fm, { icon: 'search', title: t('menu.find'), onClick: () => command('find') });

  const v = $('#tb-view');
  button(v, { id: 'btn-outline', icon: 'outline', title: t('tb.outline'), onClick: () => qp.setSettings({ outline: !settings.outline }) });
  for (const [mode, ic] of [['source', 'source'], ['split', 'split'], ['preview', 'preview']]) {
    button(v, { id: `btn-${mode}`, icon: ic, title: t(`menu.${mode}`), onClick: () => setViewMode(mode) });
  }
  // the template of the live preview, after the eye: a click opens the picker
  const pv = button(v, { id: 'tpl-prev', label: '…', title: t('tpk.previewTitle'), cls: 'tpl-chip', onClick: () => openPrintPicker('preview') });
  pv.insertAdjacentHTML('afterbegin', '<svg class="tpl-doc" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>');
  pv.insertAdjacentHTML('beforeend', '<svg class="tpl-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');

  const p = $('#tb-pdf');
  const xb = button(p, { id: 'tpl-btn', icon: 'layout', label: '…', title: t('tpk.exportTitle'), cls: 'tpl-btn', onClick: () => openPrintPicker('export') });
  xb.querySelector('.lbl').insertAdjacentHTML('beforebegin', '<svg class="tpl-doc" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>');
  button(p, { icon: 'eye', label: t('tb.pdfPreview'), title: t('tb.pdfPreview'), onClick: () => exportPdf(true) });
  button(p, { icon: 'pdf', label: t('tb.exportPdf'), title: t('menu.exportPdf'), cls: 'primary', onClick: () => openPrintPicker('export') });
}

/**
 * The names of the two templates in the toolbar: the preview's after the eye, the PDF's beside
 * «Export PDF». A check: the document's own (`template:`); italic: chosen in this window only.
 */
function updateTemplateButton() {
  const fm = frontMatterTemplate();
  const name = (x) => templates.find((tp) => tp.id === x)?.name || x;
  for (const [kind, sel] of [['preview', '#tpl-prev'], ['export', '#tpl-btn']]) {
    const b = $(sel);
    if (!b) continue;
    const id = templateFor(kind);
    const over = !!tplOverride[kind] && id !== (fm || defaults[kind]);
    b.querySelector('.lbl').textContent = name(id);
    b.classList.toggle('tpl-override', over);
    b.classList.toggle('tpl-fromdoc', !!fm && id === fm);
    b.dataset.scope = templates.find((x) => x.id === id)?.scope || '';
    const what = t(kind === 'preview' ? 'tpk.previewTitle' : 'tpk.exportTitle');
    b.title = `${what}: ${name(id)} · ${over ? (fm ? t('tb.tplOverride', { name: name(fm), source: templateSourceText() }) : t('tb.tplHere'))
      : fm ? templateSourceText() : t(kind === 'preview' ? 'tb.tplDefaultPreview' : 'tb.tplDefaultExport')}`;
  }
  const p = templateFor('preview');
  const x = templateFor('export');
  $('#st-template').textContent = p === x ? `${t('tb.template')}: ${name(p)}` : `${t('tb.template')}: ${name(p)} · PDF: ${name(x)}`;
}

// ------------------------------------------------------------------ file bar
function buildFileBar() {
  const fb = (id, ic, label, title) => {
    const b = $(id);
    b.innerHTML = `${icon(ic)}<span class="lbl">${label}</span>`;
    b.title = title || label;
    return b;
  };
  fb('#fb-project', 'project', t('fb.noProject')).addEventListener('click', () => qp.showProject());
  // rename and move are seldom used: they are in the ⋮ menu, with language, theme and settings
  fb('#fb-autosave', 'autosave', t('fb.autosave'), t('fb.autosaveHint')).addEventListener('click',
    () => qp.setSettings({ autosave: !settings.autosave }));
  $('#fb-name').addEventListener('click', startRename);
  pathChip = createPathChip({ t, copy: (p) => qp.copyText(p), reveal: () => qp.reveal() });
  $('#fb-path').replaceWith(pathChip.el);
  createMoreMenu({
    t, host: $('.fb-actions'), getSettings: () => settings, setSettings: (patch) => qp.setSettings(patch),
    items: () => [
      { label: t('fb.rename'), onClick: startRename },
      { label: t('fb.move'), onClick: moveFile, disabled: !state.filePath },
      { label: t('pm.reveal'), onClick: () => qp.reveal(), disabled: !state.filePath },
      { label: t('menu.saveAsTemplate'), onClick: () => command('saveAsTemplate'), disabled: !!viewInfo },
      null,
      { label: `${t('set.title')}…`, onClick: openSettings },
    ],
  });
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

/** Where the locked template comes from: the front matter, the document's metadata, a folder or the project. */
function templateSourceText() {
  const src = resolveMeta(content(), metaLayers).origins.template;
  if (!src || src === 'frontmatter') return t('tb.fromFrontMatter');
  if (src === 'document') return t('tb.fromDocMeta');
  const layer = metaLayers.find((l) => l.source === src);
  return src === 'project' ? t('tb.fromProject', { name: layer?.label || '' }) : t('tb.fromFolder', { name: layer?.label || src.slice(7) });
}

// ------------------------------------------------------------------ document metadata (project)
/** Front matter keys of the file, as the form locks them ("doc" fields one by one). */
function frontMatterLocks() {
  const { meta } = parseFrontMatter(content());
  const locks = {};
  for (const [k, v] of Object.entries(meta)) {
    if (k === 'doc' && v && typeof v === 'object' && !Array.isArray(v)) for (const [f, x] of Object.entries(v)) locks[`doc.${f}`] = x;
    else locks[k] = v;
  }
  for (const k of DOC_KEYS) if (meta[k] !== undefined && locks[`doc.${k}`] === undefined) locks[`doc.${k}`] = meta[k];
  return locks;
}

/**
 * Moves the front matter of the file into the document's metadata in the project: the values
 * keep winning over folders and project, so the PDF does not change. The YAML block leaves the
 * file as one edit of the editor, so Undo brings it back.
 */
async function extractFrontMatter(ctx) {
  const text = content();
  const { meta, error } = parseFrontMatter(text);
  if (error) { $('#meta-error').textContent = t('st.yamlError', { msg: error }); status(t('st.yamlError', { msg: error }), true); return false; }
  const values = structuredClone(ctx.own);
  for (const [k, v] of Object.entries(meta)) {
    if (k === 'doc' && v && typeof v === 'object' && !Array.isArray(v)) values.doc = { ...values.doc, ...v };
    else if (DOC_KEYS.includes(k)) values.doc = { ...values.doc, [k]: v };
    else values[k] = v;
  }
  const r = await qp.saveMeta(values);
  if (r?.error) { $('#meta-error').textContent = r.error; status(r.error, true); return false; }
  const body = splitFrontMatter(text).body.replace(/^(\r?\n)+/, '');
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: body } });
  status(t('st.extracted'));
  return true;
}

async function openDocMeta() {
  const ctx = await qp.metaContext();
  if (!ctx) { openFrontMatter(); return; }
  const dlg = $('#meta-dialog');
  $('#meta-title').textContent = t('mf.docTitle');
  $('#meta-hint').textContent = t('mf.docHint', { project: project.name });
  const locks = frontMatterLocks();
  const notice = $('#meta-notice');
  notice.hidden = !Object.keys(locks).length;
  notice.replaceChildren();
  if (Object.keys(locks).length) {
    notice.append(t('mf.frontMatterNotice', { n: Object.keys(locks).length }),
      Object.assign(document.createElement('button'), { type: 'button', textContent: t('mf.extract'), title: t('mf.extractHint'),
        onclick: async () => { if (await extractFrontMatter(ctx)) openDocMeta(); } }));
  }
  $('#meta-error').textContent = '';
  let variables = [];
  try {
    const tpl = await getTemplate(currentTemplateId());
    variables = Object.entries(tpl.manifest.variables || {});
  } catch { /* no variables */ }
  const form = buildMetaForm({ t, box: $('#meta-fields'), ctx, templates, locked: locks, variables, lang: document.documentElement.lang });
  const cancel = $('#meta-form button[value=cancel]');
  const apply = $('#meta-form button[value=apply]');
  cancel.textContent = t('dlg.cancel');
  apply.hidden = false;

  $('#meta-form').onsubmit = async (e) => {
    if (e.submitter?.value !== 'apply') return;
    e.preventDefault();
    form.clearErrors();
    $('#meta-error').textContent = '';
    let values;
    try { values = form.values(); } catch (err) { if (err.key) form.setError(err.key, err.message); else $('#meta-error').textContent = err.message; return; }
    const r = await qp.saveMeta(values);
    if (r?.error) { if (r.key) form.setError(r.key, r.error); else $('#meta-error').textContent = r.error; return; }
    status(t('st.metaSaved'));
    if (!r?.newName) { dlg.close(); return; }
    // the code no longer matches the file name: offer to rename, never do it on our own
    notice.hidden = false;
    notice.replaceChildren(t('mf.codeMismatch'), Object.assign(document.createElement('button'), {
      type: 'button', textContent: t('mf.renameTo', { name: r.newName }),
      onclick: async () => {
        const rr = await qp.rename(r.newName);
        if (rr?.error) { $('#meta-error').textContent = rr.error; return; }
        if (rr?.filePath) { state.filePath = rr.filePath; updateTitle(); status(t('st.renamed', { name: displayName() })); }
        dlg.close();
      },
    }));
    apply.hidden = true;
    cancel.textContent = t('mf.close');
  };
  dlg.showModal();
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
    const isBool = !multiline && options === fmd.BOOL;
    if (isBool) label.htmlFor = `${input.id}-check`;
    // `watermark: ""`: none, not "not set" (an empty field removes the key)
    const none = !multiline && kind === 'text' && fmd.NONE_KEYS.has(key) ? fmd.noneToggle(t, input, { checked: v === '' }) : null;
    if (none) {
      const cell = document.createElement('div');
      cell.className = 'fm-cell';
      cell.append(input, none.el);
      row.append(label, cell);
    } else row.append(label, isBool ? boolSwitch(input, { t }) : input);
    fs.append(row);
    fields.push({ key, kind, input, orig, multiline, none: none?.box, origNone: v === '' });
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
    const tpl = await getTemplate(currentTemplateId());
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
    const changes = fields.filter((f) => f.input.value !== f.orig || !!f.none?.checked !== !!f.origNone)
      .map((f) => ({ key: f.key, value: f.input.value, kind: f.kind, multiline: f.multiline, none: !!f.none?.checked }));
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
/** The file whose folder the preview resolves images from: the document's, or the one of the version shown. */
const docPath = () => state.filePath || viewInfo?.basePath || null;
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
  // the bar shows the folder (the name is beside it); hover and copy give the whole path
  pathChip?.set(state.filePath || null, state.filePath ? tildePath(state.filePath.replace(/[\\/][^\\/]*$/, '')) : '');
  const pb = $('#fb-project');
  pb.classList.toggle('none', !project);
  pb.querySelector('.lbl').textContent = project ? project.name : t('fb.noProject');
  pb.title = project ? t('fb.projectHint', { name: project.name }) : t('fb.noProjectHint');
  const mb = $('#btn-meta');
  if (mb) {
    mb.querySelector('.lbl').textContent = project && state.filePath ? t('tb.metadata') : t('tb.frontMatter');
    mb.title = project && state.filePath ? t('tb.metadataHint') : t('menu.frontMatter');
  }
}

let lastDirty = null;
function onDocChanged() {
  const dirty = isDirty();
  if (dirty !== lastDirty) { qp.setState(dirty); lastDirty = dirty; updateTitle(); }
  else if (!dirty) qp.setState(false);
  updateWords();
  schedulePreview();
  scheduleAutosave();
  versions?.onEdit();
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
  return true;                 // the main process sends ver:changed after the save, which refreshes versions
}

/** The project of the file or its metadata changed: new layers for preview and PDF. */
function onProject(ctx) {
  if (ctx.filePath && ctx.filePath !== state.filePath) state.filePath = ctx.filePath;   // moved from the project window
  metaLayers = ctx.layers || [];
  project = ctx.project || null;
  updateTitle();
  schedulePreview(0);
  versions?.refresh();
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
  versions?.refresh();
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
  const id = templateIdOf(resolveMeta(content(), metaLayers).meta, null);
  return id && templates.some((x) => x.id === id) ? id : null;
}

/** The print template of this window for `kind` ('preview' or 'export'). */
function templateFor(kind) {
  const o = tplOverride[kind];
  return (o && templates.some((x) => x.id === o) ? o : null) || frontMatterTemplate() || defaults[kind];
}
/** The template of the live preview (and of the metadata form's variables). */
const currentTemplateId = () => templateFor('preview');

function chooseTemplate(kind, id) {
  tplOverride[kind] = id === (frontMatterTemplate() || defaults[kind]) ? null : id;
  updateTemplateButton();
  if (kind === 'preview') schedulePreview(0);
}

/**
 * Makes `id` the document's own template: `template:` in the project record of the document, or
 * in the front matter when the file has one there (it wins) or is not in a project.
 */
async function setDocumentTemplate(id) {
  const text = content();
  const ctx = project && state.filePath ? await qp.metaContext() : null;
  const inFrontMatter = /^template\s*:/m.test(splitFrontMatter(text).yaml ?? '');
  if (ctx && !inFrontMatter) {
    const r = await qp.saveMeta({ ...structuredClone(ctx.own), template: id });
    if (r?.error) return r.error;
  } else {
    const next = setFrontMatterKey(text, 'template', id);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
  }
  tplOverride.preview = tplOverride.export = null;
  return null;
}

/** Message for preview-frame.html: the document laid out with template `tpl`. */
function renderMessage(tpl, text = content()) {
  const doc = composeDocument({ markdown: text, template: tpl, filePath: docPath(), lang: document.documentElement.lang,
                                mode: 'preview', layers: metaLayers, working: versions ? versions.isWorking() : viewInfo ? viewInfo.kind === 'commit' : !state.filePath,
                                sanitize: (h) => DOMPurify.sanitize(h, sanitizeConfig) });
  return {
    doc,
    msg: { type: 'render', html: doc.html, templateId: tpl.id, templateCssUrl: `${tpl.cssUrl}?v=${tplVersion}`,
           baseHref: docPath() ? dirUrl(docPath()) : '', page: doc.page, assets: tpl.assets, coverHtml: doc.coverHtml },
  };
}

const scopeLabel = (scope) => (scope === 'project' && project ? t('tpl.scope.project', { name: project.name }) : t(`tpl.scope.${scope}`));

/**
 * The print template picker. `preview`: the template of the live preview; `export`: the
 * template of the PDF, and makes the PDF. A switch in the header goes from one to the other.
 */
async function openPrintPicker(mode) {
  const fm = frontMatterTemplate();
  const exp = mode === 'export';
  const actions = exp
    ? [{ value: 'use', label: t('tpk.use') }, { value: 'export', label: t('tpk.exportPdf'), primary: true }]
    : [{ value: 'use', label: t('tpk.use'), primary: true }];
  const tags = (id) => [
    ...(id === fm ? [t('tpk.tagDoc')] : []),
    ...(id === defaults.preview ? [t('tpk.tagDefPreview')] : []),
    ...(id === defaults.export ? [t('tpk.tagDefExport')] : []),
  ];
  let other = false;
  await openTemplatePicker({
    t, title: t(exp ? 'tpk.exportTitle' : 'tpk.previewTitle'),
    subtitle: state.filePath ? state.filePath.split(/[\\/]/).pop() : '',
    items: templates.map((x) => ({ ...x, tags: tags(x.id) })), selectedId: templateFor(mode), scopeLabel, thumb: printThumb, actions,
    hint: t(exp ? 'tpk.exportHint' : 'tpk.previewHint'),
    modes: { value: mode, list: [{ value: 'preview', label: t('tpk.modePreview') }, { value: 'export', label: t('tpk.modeExport') }],
             onChange: () => { other = true; } },
    detail: (it, box) => printDetail(it, box, fm, mode),
    onAction: async (value, it, h) => {
      chooseTemplate(mode, it.id);
      if (h.useForDoc?.checked) { const e = await setDocumentTemplate(it.id); if (e) return e; }
      if (h.makeDefault?.checked) await qp.setSettings({ [exp ? 'exportTemplate' : 'defaultTemplate']: it.id });
      if (value === 'export') exportPdf(false);
      return true;
    },
  });
  if (other) openPrintPicker(exp ? 'preview' : 'export');
}

function printDetail(it, box, fm, mode) {
  const frame = document.createElement('div');
  frame.className = 'tpk-preview';
  const iframe = document.createElement('iframe');
  iframe.title = t('menu.preview');
  iframe.src = 'preview-frame.html';
  frame.append(iframe);
  const head = document.createElement('div');
  head.innerHTML = '<h3></h3><p class="tpk-text"></p>';
  head.querySelector('h3').textContent = it.name;
  head.querySelector('p').textContent = it.description || it.id;
  box.append(frame, head);
  const onMsg = async (e) => {
    if (e.source !== iframe.contentWindow || e.data?.type !== 'frame-ready') return;
    window.removeEventListener('message', onMsg);
    try { iframe.contentWindow.postMessage(renderMessage(await getTemplate(it.id)).msg, '*'); } catch { /* not readable */ }
  };
  window.addEventListener('message', onMsg);
  const handle = {};
  if (!viewInfo && !state.readOnly && it.id !== fm) {
    const l = document.createElement('label');
    l.className = 'tpk-check';
    l.innerHTML = '<input type="checkbox"><span></span>';
    const inFm = /^template\s*:/m.test(splitFrontMatter(content()).yaml ?? '');
    handle.useForDoc = l.querySelector('input');
    l.querySelector('span').innerHTML = `${t('tpk.useForDoc')}<br><small></small>`;
    l.querySelector('small').textContent = `${t(project && state.filePath && !inFm ? 'tpk.useForDocProject' : 'tpk.useForDocFm')} · ${t('tpk.useForDocBoth')}`;
    box.append(l);
  } else if (it.id === fm) {
    box.insertAdjacentHTML('beforeend', `<p class="tpk-text"><small></small></p>`);
    box.lastElementChild.querySelector('small').textContent = templateSourceText();
  }
  if (defaults[mode] !== it.id) {
    const d = document.createElement('label');
    d.className = 'tpk-check';
    d.innerHTML = '<input type="checkbox"><span></span>';
    d.querySelector('span').innerHTML = `${t(mode === 'export' ? 'tpk.makeDefaultExport' : 'tpk.makeDefaultPreview')}<br><small></small>`;
    d.querySelector('small').textContent = t('tpk.makeDefaultHint');
    handle.makeDefault = d.querySelector('input');
    box.append(d);
  }
  // a template that is not in the project: whoever shares the project does not have it
  if (project && it.scope !== 'project') {
    const w = document.createElement('div');
    w.className = 'tpk-warn';
    w.innerHTML = '<span></span><button type="button"></button>';
    w.querySelector('span').textContent = t('tpk.notInProject', { scope: t(`tpl.shadowOf.${it.scope}`) });
    const b = w.querySelector('button');
    b.textContent = t('tpl.copyToProject');
    b.onclick = async () => {
      const r = await qp.copyTemplateToProject(it.id);
      w.querySelector('span').textContent = r?.error || t('tpk.copied');
      b.remove();
    };
    box.append(w);
  }
  return handle;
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
  const id = currentTemplateId();
  updateTemplateButton();
  let tpl;
  try { tpl = await getTemplate(id); } catch (e) { status(e.message, true); return; }
  const { doc, msg } = renderMessage(tpl, text);
  if (doc.result.error) status(t('st.yamlError', { msg: doc.result.error }), true);
  else if ($('#st-msg').classList.contains('error')) status('');
  renderOutline(doc.result.headings, doc.result.title);
  if (!frameReady) { pendingRender = msg; return; }
  $('#preview').contentWindow.postMessage(msg, '*');
}

function onFrameMessage(e) {
  if (e.source !== $('#preview').contentWindow) return;
  const msg = e.data || {};
  if (msg.type === 'frame-ready') {
    frameReady = true;
    sendZoom();
    if (pendingRender) { $('#preview').contentWindow.postMessage(pendingRender, '*'); pendingRender = null; }
  } else if (msg.type === 'zoom-step') {
    zoom(msg.dir, 'preview');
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
  const pv = $('#tpl-prev');
  if (pv) pv.hidden = mode === 'source';   // no preview to lay out
  settings.viewMode = mode;
  if (persist) qp.setSettings({ viewMode: mode });
  if (mode !== 'preview') requestAnimationFrame(() => view.requestMeasure());
  updateZoomStatus();
}

// ------------------------------------------------------------------ zoom
// ⌘+ / ⌘− act on the pane in use: in the editor the text size (settings.fontSize, also in
// Settings), in the preview its zoom (settings.previewZoom). Both are settings: every window follows.
const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const FONT_MIN = 9, FONT_MAX = 32, FONT_DEFAULT = 14;

function zoomPane() {
  if (settings.viewMode === 'source') return 'editor';
  if (settings.viewMode === 'preview') return 'preview';
  return activePane;
}

/** dir: 1 bigger, -1 smaller, 0 back to the default. */
function zoom(dir, pane = zoomPane()) {
  if (pane === 'preview') {
    const z = settings.previewZoom || 1;
    const next = dir === 0 ? 1 : dir > 0 ? (ZOOMS.find((x) => x > z + 0.001) ?? z) : ([...ZOOMS].reverse().find((x) => x < z - 0.001) ?? z);
    if (next !== z) qp.setSettings({ previewZoom: next });
  } else {
    const f = settings.fontSize || FONT_DEFAULT;
    const next = dir === 0 ? FONT_DEFAULT : Math.min(FONT_MAX, Math.max(FONT_MIN, f + dir));
    if (next !== f) qp.setSettings({ fontSize: next });
  }
}

function sendZoom() {
  if (frameReady) $('#preview').contentWindow.postMessage({ type: 'zoom', zoom: settings.previewZoom || 1 }, '*');
}

function updateZoomStatus() {
  const mac = document.body.classList.contains('mac');
  const hint = t('st.zoomHint', { keys: mac ? '⌘+ / ⌘−' : 'Ctrl++ / Ctrl+−' });
  const f = $('#st-font');
  const z = $('#st-zoom');
  if (!f || !z) return;
  f.textContent = t('st.font', { n: settings.fontSize || FONT_DEFAULT });
  z.textContent = t('st.zoom', { n: Math.round((settings.previewZoom || 1) * 100) });
  f.title = z.title = hint;
  f.hidden = settings.viewMode === 'preview';
  z.hidden = settings.viewMode === 'source';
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

// ------------------------------------------------------------------ a version shown read only
function setupViewBar() {
  $('#view-bar').hidden = false;
  $('#view-prev').title = t('view.prev');
  $('#view-next').title = t('view.next');
  $('#view-prev').setAttribute('aria-label', t('view.prev'));
  $('#view-next').setAttribute('aria-label', t('view.next'));
  $('#view-pick').setAttribute('aria-label', t('view.pick'));
  $('#view-compare').textContent = t('view.compare');
  $('#view-print').textContent = t('view.print');
  $('#view-current').textContent = t('view.openCurrent');
  const step = (d) => { const list = viewInfo.versions || []; const i = list.indexOf(viewInfo.version) + d; if (i >= 0 && i < list.length) stepTo(list[i]); };
  $('#view-prev').onclick = () => step(1);             // newest first: the previous version is further down
  $('#view-next').onclick = () => step(-1);
  $('#view-pick').onchange = (e) => stepTo(e.target.value);
  $('#view-compare').onclick = compareWithCurrent;
  $('#view-print').onclick = async () => { const r = await qp.viewPrint(); if (r?.error) status(r.error, true); else if (!r?.archived) exportPdf(true); };
  $('#view-restore').onclick = restoreShown;
  $('#view-current').onclick = () => qp.viewOpenCurrent();
  qp.onViewLoad((v) => {
    viewInfo = v;
    metaLayers = v.layers || [];
    state.title = v.title;
    onLoad({ filePath: null, content: v.content, keepView: false });
    state.readOnly = true;
    editor.setReadOnly(true);
    renderViewBar();
    if (v.compare) compareWithCurrent();
  });
  renderViewBar();
  if (viewInfo.compare) requestAnimationFrame(compareWithCurrent);
}

function renderViewBar() {
  const v = viewInfo;
  const isVersion = v.kind === 'version';
  const st = (k) => (k ? t(`ver.st.${k}`) : '');
  $('#view-head').textContent = isVersion
    ? [t('view.headVersion', { version: v.version }), st(v.status), v.date, v.approver].filter(Boolean).join(' · ')
    : [t('view.headWork', { date: v.date }), v.author].filter(Boolean).join(' · ');
  $('#view-sub').textContent = !isVersion ? t('view.workSub') : v.version === v.current ? t('view.isCurrent') : t('view.current', { version: v.current || '—' });
  $('#view-step').hidden = !isVersion || (v.versions || []).length < 2;
  const pick = $('#view-pick');
  pick.replaceChildren(...(v.versions || []).map((n) => Object.assign(document.createElement('option'), { value: n, textContent: n, selected: n === v.version })));
  const i = (v.versions || []).indexOf(v.version);
  $('#view-prev').disabled = i < 0 || i >= v.versions.length - 1;
  $('#view-next').disabled = i <= 0;
  $('#view-restore').hidden = !isVersion;
  $('#view-restore').textContent = t('view.restore', { version: v.version || '' });
  updateTitle();
}

async function stepTo(version) {
  const r = await qp.viewStep(version);
  if (r?.error) status(r.error, true);
}

async function compareWithCurrent() {
  const r = await qp.viewDiff();
  if (!r || r.error) { status(r?.error || '', true); return; }
  const dlg = $('#ver-history-dialog');
  $('#ver-history-list').innerHTML = '';
  $('#ver-history-nogit').hidden = true;
  dlg.querySelector('h2').textContent = t('view.compareTitle', { version: viewInfo.version || viewInfo.date });
  renderDiff({ box: $('#ver-diff'), title: $('#ver-diff-title'), body: $('#ver-diff-body'), t, old: r.old, cur: r.cur, version: viewInfo.version || viewInfo.date });
  if (!dlg.open) dlg.showModal();
}

async function restoreShown() {
  const v = viewInfo;
  const list = v.versions || [];
  const later = (v.list || list.map((n) => ({ version: n }))).slice(0, Math.max(0, list.indexOf(v.version)));
  await confirmRestore({ t, name: v.name, version: v.version, status: v.status, later, shared: !!v.shared, run: () => qp.viewRestore() });
}

// ------------------------------------------------------------------ commands
let headingCycle = 0;
async function command(cmd, arg) {
  if (state.readOnly && !['save', 'saveAs', 'exportPdf', 'pdfPreview', 'find', 'view', 'zoom', 'settings', 'reveal', 'template', 'choosePrintTemplate', 'newFromTemplate', 'saveAsTemplate'].includes(cmd)) return;
  if (viewInfo && ['save', 'saveAs', 'reveal'].includes(cmd)) return;     // a version is not saved from here
  switch (cmd) {
    case 'save': return save(false);
    case 'saveAs': return save(true);
    case 'exportPdf': return openPrintPicker('export');
    case 'choosePrintTemplate': return openPrintPicker('preview');
    case 'saveAsTemplate': return saveAsTemplate();
    case 'newFromTemplate': return openNewFromTemplate({ t, lang: document.documentElement.lang,
      api: { list: qp.docTemplates, context: qp.docTemplateContext, create: qp.createFromTemplate } });
    case 'pdfPreview': return exportPdf(true);
    case 'reveal': return qp.reveal();
    case 'settings': return openSettings();
    case 'view': return setViewMode(arg);
    case 'zoom': return zoom(arg);
    case 'template': return chooseTemplate('preview', arg);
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
    case 'frontMatter': return project && state.filePath ? openDocMeta() : openFrontMatter();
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

/**
 * Images pasted in the editor: a file of the disk is linked where it is (as when dropped); image
 * data (a screenshot) is saved in assets/ next to the document, which must have been saved once.
 */
async function onPasteImages(files, sel) {
  const links = [];
  for (const f of files) {
    const abs = qp.pathForFile(f);
    if (abs && /\.(png|jpe?g|gif|svg|webp)$/i.test(abs)) {
      const rel = (await qp.relativePath(abs)).replace(/ /g, '%20');
      links.push(`![${abs.split(/[\\/]/).pop().replace(/\.[^.]+$/, '')}](${rel})`);
      continue;
    }
    const r = await qp.savePastedImage(new Uint8Array(await f.arrayBuffer()), f.type);
    if (r?.error) { status(r.error, true); return; }
    if (r?.rel) links.push(`![](${r.rel.replace(/ /g, '%20')})`);
  }
  if (!links.length) return;
  view.dispatch({ changes: { from: sel.from, to: sel.to, insert: links.join('\n') }, selection: { anchor: sel.from + links.join('\n').length },
                  userEvent: 'input.paste', scrollIntoView: true });
  view.focus();
}

/** Save as Template…: a document template from this document (text, title, project metadata). */
async function saveAsTemplate() {
  if (viewInfo) return;
  const ctx = await qp.saveAsTemplateContext();
  if (!ctx) return;
  const resolved = resolveMeta(content(), metaLayers).meta;
  const stem = state.filePath ? state.filePath.split(/[\\/]/).pop().replace(/\.[^.]+$/, '') : '';
  const h1 = /^#[ \t]+(.+?)[ \t#]*$/m.exec(splitFrontMatter(content()).body)?.[1];
  const title = String(resolved.title || h1 || stem || '');
  let meta = {};
  if (ctx.inProject) {
    const mc = await qp.metaContext();
    const { doc, ...own } = mc?.own || {};
    meta = own;
  }
  const r = await openSaveAsTemplate({ t, lang: document.documentElement.lang, text: content(), title, meta, ctx, metaTitle: !!resolved.title,
    save: (data) => qp.saveAsTemplate(data) });
  if (r?.ok) status(t(r.moved ? 'sat.doneMoved' : 'sat.done'));
}

async function exportPdf(preview) {
  status(t('st.exporting'));
  // the PDF template of this window is the one used, even over `template:` in the metadata
  const r = await qp.exportPdf(content(), templateFor('export'), preview);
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
  if (prev.previewZoom !== s.previewZoom) sendZoom();
  if (prev.fontSize !== s.fontSize || prev.previewZoom !== s.previewZoom) updateZoomStatus();
  document.body.classList.toggle('show-outline', !!s.outline);
  $('#btn-outline')?.classList.toggle('active', !!s.outline);
  if (prev.autosave !== s.autosave || prev.autosaveDelay !== s.autosaveDelay) { scheduleAutosave(); updateAutosaveButton(); }
  if (prev.autosave !== s.autosave) status(s.autosave ? t('st.autosaveOn') : t('st.autosaveOff'));
  if (prev.language !== s.language) { qp.setState(isDirty(), content()); qp.reload(); return; }
  if (prev.defaultTemplate !== s.defaultTemplate || prev.exportTemplate !== s.exportTemplate) {
    defaults.preview = validTemplate(s.defaultTemplate);
    defaults.export = validTemplate(s.exportTemplate || s.defaultTemplate);
    updateTemplateButton(); schedulePreview(0);
  }
}

function openSettings() {
  openSettingsDialog({ t, settings, templates, setSettings: (patch) => qp.setSettings(patch) });
}

boot().catch((e) => { document.body.textContent = `Startup error: ${e.message}`; console.error(e); });
