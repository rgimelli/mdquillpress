// Template manager: list, duplicate, import, delete and edit templates (page, sections, structure,
// header/footer, variables, images, CSS, cover, revision history page).
import { makeT } from '../shared/i18n.js';
import { createMoreMenu } from './more-menu.js';
import { PAGE_SIZES, normalizeSections } from '../shared/template-model.js';
import { PLACEHOLDER_HELP } from '../shared/placeholders.js';
import { createDocEditor } from './templates-docs.js';
import { openLibraries } from './templates-libraries.js';

const $ = (s) => document.querySelector(s);
const api = window.qpTpl;
let t = (k) => k;
let list = [];
let settings = {};
let current = null;            // { id, builtIn, manifest, files, assets }
let project = null;            // {root, name} of the project whose templates are listed too, or null
let tab = 'print';             // 'print' or 'documents'
let docList = [];
let docSel = null;             // id of the document template shown
let docEditor = null;
let libs = [];                 // shared libraries: {id, name, url, writable, error, syncedAt}
const libOf = (tp) => (tp?.library ? libs.find((l) => l.id === tp.library) : null);
/** Whether the template can't be changed here: built in, or in a library the server does not let us write. */
const readOnly = (tp) => !!tp && (tp.builtIn || (tp.scope === 'library' && libOf(tp)?.writable === false));
let lastFocusedField = null;

const FONTS = [
  ['', 'Helvetica / Arial'], ['Inter, sans-serif', 'Inter'], ['"Source Serif 4", Georgia, serif', 'Source Serif 4'],
  ['Karla, sans-serif', 'Karla'], ['Rubik, sans-serif', 'Rubik'], ['Roboto, sans-serif', 'Roboto'], ['"JetBrains Mono", monospace', 'JetBrains Mono'],
  ['Georgia, serif', 'Georgia'], ['"Times New Roman", serif', 'Times New Roman'],
];

async function boot() {
  const init = await api.init();
  t = makeT(init.lang);
  settings = init.settings;
  list = init.templates;
  project = init.project;
  document.title = t('tpl.title');
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  const create = async (scope) => {
    const shown = tab === 'documents' ? docList : list;
    let name = t('tpl.newName');
    for (let n = 2; shown.some((x) => x.name === name); n++) name = `${t('tpl.newName')} ${n}`;
    if (tab === 'documents') { await reloadDocs(); selectDoc(await api.docCreate(name, scope)); return; }
    select(await api.create(name, scope));
  };
  const reloadLibs = async () => { libs = (await api.libraries()).libraries; };
  await reloadLibs();
  api.onLibraries(async () => { await reloadLibs(); await reloadDocs(); renderList(); if (tab === 'documents') docEditor.show(docSel); else if (current) renderHead(); });
  $('#tm-libraries').onclick = () => openLibraries({ t, api, onChanged: async (info) => { libs = info.libraries; await reloadDocs(); renderList(); } });
  docEditor = createDocEditor({ t, lang: init.lang, box: $('#td-detail'), api, getProject: () => project, getList: () => docList,
    readOnly, libraries: () => libs, scopeLabel, onChanged: async (id) => { await reloadDocs(); selectDoc(id === null ? docList[0]?.id : id); } });
  for (const b of document.querySelectorAll('.tm-tabs button')) b.onclick = () => setTab(b.dataset.tab);
  $('#tm-new').onclick = () => create('user');
  $('#tm-new-project').onclick = () => create('project');
  $('#tm-import').onclick = async () => {
    const r = await api.importFile('user');
    if (!r) return;
    if (r.kind === 'documents') { await reloadDocs(); setTab('documents', r.id); } else { setTab('print'); select(r.id); }
  };
  // a copy stays where the original is: in the project for a project template, else global
  $('#tm-duplicate').onclick = async () => {
    const e = list.find((x) => x.id === current.id);
    const scope = e?.scope === 'project' ? 'project' : e?.library && !readOnly(e) ? `library:${e.library}` : 'user';
    const id = await api.duplicate(current.id, t('tpl.copyOf', { name: current.manifest.name }), scope);
    select(id);
  };
  $('#tm-copy-project').onclick = async () => { const id = await api.copyToProject(current.id); if (id) select(id); };
  $('#tm-delete').onclick = async () => {
    const gone = current.id;
    if (await api.remove(gone)) select(list.find((x) => x.id !== gone)?.id);
  };
  $('#tm-reveal').onclick = () => api.reveal(current.id);
  // show in folder and delete are seldom used: in the ⋮ menu, with language and theme (duplicate
  // stays in view: it is how a built-in template is changed)
  for (const b of ['#tm-reveal', '#tm-delete']) $(b).hidden = true;
  createMoreMenu({
    t, host: $('.tm-head'), getSettings: () => api.getSettings(), setSettings: (patch) => api.setSettings(patch),
    items: () => [
      // copy into a shared library, for the template of the tab shown
      ...libs.filter((l) => l.writable !== false).map((l) => {
        const kind = tab === 'documents' ? 'documents' : 'print';
        const cur = kind === 'documents' ? docList.find((x) => x.id === docSel) : list.find((x) => x.id === current?.id);
        return { label: t('lib.copyTo', { name: l.name }), disabled: !cur || cur.library === l.id,
                 onClick: async () => { const id = await api.copyTo(kind, cur.id, `library:${l.id}`); if (kind === 'documents') { await reloadDocs(); selectDoc(id); } } };
      }),
      { label: t('tpl.export'), onClick: () => api.exportKind('print', current.id), disabled: !current },
      { label: t('tpl.import'), onClick: async () => { const id = await api.importFolder('user'); if (id) select(id); } },
      { label: t('tpl.reveal'), onClick: () => $('#tm-reveal').onclick(), disabled: !current },
      { label: t('tpl.delete'), onClick: () => $('#tm-delete').onclick(), disabled: !current || readOnly(list.find((x) => x.id === current.id) || current) },
    ],
  });
  $('#tm-save').onclick = save;
  $('#tm-try').onclick = async () => { if (!readOnly(list.find((x) => x.id === current.id) || current)) await save(); api.tryIt(current.id); };
  // a small menu: default of the preview, of the PDF, or both
  $('#tm-default').onclick = (e) => {
    e.stopPropagation();
    document.querySelector('.tm-defmenu')?.remove();
    const b = $('#tm-default');
    const m = document.createElement('div');
    m.className = 'tm-defmenu';
    m.setAttribute('role', 'menu');
    const isP = settings.defaultTemplate === current.id;
    const isX = (settings.exportTemplate || settings.defaultTemplate) === current.id;
    for (const [kind, key, on] of [['preview', 'tpl.defPreview', isP], ['export', 'tpl.defExport', isX], ['both', 'tpl.defBoth', isP && isX]]) {
      const it = Object.assign(document.createElement('button'), { type: 'button', textContent: `${on ? '✓ ' : ''}${t(key)}` });
      it.setAttribute('role', 'menuitem');
      it.onclick = async () => { m.remove(); settings = await api.setDefault(current.id, kind); renderHead(); };
      m.append(it);
    }
    const r = b.getBoundingClientRect();
    Object.assign(m.style, { top: `${r.bottom + 4}px`, left: `${Math.max(8, r.right - 280)}px` });
    document.body.append(m);
    m.querySelector('button').focus();
    const off = (ev) => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('mousedown', off, true); } };
    document.addEventListener('mousedown', off, true);
    m.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { m.remove(); b.focus(); } });
  };
  api.onTemplates((l) => {
    list = l;
    // the id now names another folder (other project, copy to project, a scope's copy deleted): reload it
    const now = current && list.find((x) => x.id === current.id);
    if (current && (!now || now.dir !== current.dir)) select(now ? current.id : list[0]?.id);
    else { renderList(); if (current) renderHead(); }
  });
  api.onSelect((id) => select(id));
  api.onProject((p) => { project = p; showProject(); });
  showProject();
  document.addEventListener('focusin', (e) => {
    if (e.target.matches('input[type=text], textarea')) lastFocusedField = e.target;
  });
  renderList();
  const params = new URLSearchParams(location.search);
  const want = params.get('select');
  select(list.some((x) => x.id === want) ? want : list[0]?.id);
  await reloadDocs();
  setTab(params.get('tab') === 'documents' ? 'documents' : 'print');
}

async function reloadDocs() { docList = await api.docList(); }

/** Shows the print or the documents tab; `id` selects a document template. */
function setTab(name, id) {
  tab = name;
  for (const b of document.querySelectorAll('.tm-tabs button')) {
    b.classList.toggle('on', b.dataset.tab === tab);
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  }
  $('#tm-detail').hidden = tab !== 'print';
  $('#td-detail').hidden = tab !== 'documents';
  if (tab === 'documents') selectDoc(id ?? (docList.some((x) => x.id === docSel) ? docSel : docList[0]?.id));
  else renderList();
}

function selectDoc(id) {
  docSel = id || null;
  renderList();
  docEditor.show(docSel);
}

const scopeOf = (id) => list.find((x) => x.id === id)?.scope;
const scopeLabel = (scope) => (scope === 'project' ? t('tpl.scope.project', { name: project?.name || '' }) : t(`tpl.scope.${scope}`));

function showProject() {
  $('#tm-new-project').hidden = !project;
  if (docEditor) reloadDocs().then(() => { if (tab === 'documents') selectDoc(docList.some((x) => x.id === docSel) ? docSel : docList[0]?.id); });
  document.title = project ? `${t('tpl.title')} — ${project.name}` : t('tpl.title');
  if (current) renderHead();
}

function renderList() {
  const box = $('#tm-items');
  box.innerHTML = '';
  let group = null;
  const docs = tab === 'documents';
  for (const tp of docs ? docList : list) {
    const key = tp.library ? `library:${tp.library}` : tp.scope;
    if (key !== group) {
      group = key;
      const h = document.createElement('div');
      h.className = 'tm-group';
      const lib = libOf(tp);
      h.textContent = tp.library ? `${scopeLabel('library')} · ${tp.libraryName}` : scopeLabel(tp.scope);
      if (lib?.error) { h.append(Object.assign(document.createElement('span'), { className: 'tm-lib-err', textContent: ' ⚠', title: t(`lib.err.${lib.error}`) === `lib.err.${lib.error}` ? t('lib.err.FAILED') : t(`lib.err.${lib.error}`) })); }
      else if (lib?.writable === false) h.append(Object.assign(document.createElement('span'), { className: 'tm-lib-ro', textContent: ` · ${t('lib.ro')}` }));
      box.append(h);
    }
    const d = document.createElement('div');
    d.className = `tm-item${(docs ? docSel : current?.id) === tp.id ? ' selected' : ''}`;
    d.innerHTML = '<div class="n"></div><div class="d"></div>';
    d.querySelector('.n').textContent = tp.name;
    d.querySelector('.d').textContent = tp.description || tp.id;
    d.onclick = () => (docs ? selectDoc(tp.id) : select(tp.id));
    box.append(d);
  }
}

async function select(id) {
  const detail = !!id;
  for (const s of ['.tm-head', '#tm-form']) $(s).style.display = detail ? '' : 'none';
  $('#tm-readonly').style.display = 'none';
  $('#tm-empty').style.display = detail ? 'none' : '';
  $('#tm-empty').textContent = t('tpl.empty');
  if (!id) { current = null; renderList(); return; }
  current = await api.read(id);
  if (!current) return;
  renderList();
  renderHead();
  renderForm();
}

function renderHead() {
  $('#tm-name').textContent = list.find((x) => x.id === current.id)?.name || current.manifest.name;
  const ro = readOnly(list.find((x) => x.id === current.id) || current);
  $('#tm-readonly').style.display = ro ? '' : 'none';
  for (const b of ['#tm-delete', '#tm-save']) $(b).disabled = ro;
  const entry = list.find((x) => x.id === current.id);
  $('#tm-copy-project').hidden = !project || !entry || entry.scope === 'project';
  $('#tm-copy-project').title = t('tpl.copyToProjectHint');
  const note = $('#tm-scope-note');
  note.hidden = !entry || entry.scope !== 'project';
  if (!note.hidden) {
    note.textContent = entry.shadows.length ? t('tpl.projectShadows', { scope: t(`tpl.shadowOf.${entry.shadows[0]}`) }) : t('tpl.projectNote');
  }
  const b = $('#tm-default');
  const isP = settings.defaultTemplate === current.id;
  const isX = (settings.exportTemplate || settings.defaultTemplate) === current.id;
  b.textContent = `${isP || isX ? `✓ ${t('tpl.isDefault')}: ${isP && isX ? t('tpl.defWhichBoth') : isP ? t('tpl.defWhichPreview') : 'PDF'}` : t('tpl.setDefault')} ▾`;
  b.title = t('tpl.defaultHint');
  b.setAttribute('aria-haspopup', 'menu');
}

// ------------------------------------------------------------------ form helpers
const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), current.manifest);
function set(path, v) {
  const keys = path.split('.');
  let o = current.manifest;
  for (const k of keys.slice(0, -1)) { o[k] ??= {}; o = o[k]; }
  o[keys.at(-1)] = v;
}

function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e[k] = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) if (c) e.append(c);
  return e;
}

function row(label, control) {
  return el('div', { class: 'row' }, [el('label', { text: label }), control]);
}

function text(path, attrs = {}) {
  return el('input', { type: 'text', value: get(path) ?? '', oninput: (e) => set(path, e.target.value), ...attrs });
}
function check(path) {
  return el('input', { type: 'checkbox', checked: !!get(path), onchange: (e) => set(path, e.target.checked) });
}
function select_(path, options, conv = (v) => v) {
  const s = el('select', { onchange: (e) => set(path, conv(e.target.value)) });
  for (const [v, l] of options) s.add(new Option(l, v));
  s.value = String(get(path) ?? '');
  return s;
}
function area(path, cls) {
  return el('textarea', { class: cls, spellcheck: 'false', oninput: (e) => set(path, e.target.value), text: get(path) ?? '' });
}

function placeholderChips() {
  const box = el('div', { class: 'chips' });
  for (const [code, key] of PLACEHOLDER_HELP) {
    box.append(el('button', { type: 'button', class: 'chip', title: t(`ph.${key}`), text: code,
      onclick: () => {
        const f = lastFocusedField;
        if (!f || f.disabled) return;
        const s = f.selectionStart ?? f.value.length;
        f.value = f.value.slice(0, s) + code + f.value.slice(f.selectionEnd ?? s);
        f.dispatchEvent(new Event('input'));
        f.focus();
        f.selectionStart = f.selectionEnd = s + code.length;
      } }));
  }
  return box;
}

function slotSection(kind) {
  const p = kind;
  const fs = el('fieldset', {}, [el('legend', { text: t(`tpl.${kind}`) })]);
  fs.append(row(t('tpl.enabled'), check(`${p}.enabled`)));
  const slots = el('div', { class: 'slots' });
  for (const s of ['left', 'center', 'right']) {
    slots.append(el('div', {}, [el('label', { text: t(`tpl.${s}`) }), text(`${p}.${s}`)]));
  }
  fs.append(slots);
  fs.append(row(t('tpl.font'), select_(`${p}.fontFamily`, FONTS)));
  fs.append(row(t('tpl.fontSize'), el('div', { class: 'inline' }, [text(`${p}.fontSize`, { placeholder: '8pt' }),
    el('label', { text: t('tpl.color') }),
    el('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(get(`${p}.color`)) ? get(`${p}.color`) : '#555555',
                  oninput: (e) => set(`${p}.color`, e.target.value) }),
    el('label', { text: t('tpl.line') }), check(`${p}.line`)])));
  fs.append(row(t('tpl.customHtml'), area(`${p}.html`, 'html')));
  fs.append(row(t('tpl.extraCss'), text(`${p}.style`, { placeholder: 'e.g. padding-bottom: 4mm;' })));
  return fs;
}

// ------------------------------------------------------------------ sections
const SECTION_LABELS = { cover: 'tpl.cover', revisions: 'tpl.revisions', toc: 'tpl.toc', document: 'tpl.document' };

/** Options shown on a section's row. */
function sectionOptions(type) {
  if (type === 'toc') {
    return [el('label', { text: t('tpl.tocDepth') }), select_('toc.depth', [[1, '1'], [2, '2'], [3, '3'], [4, '4']], Number),
      el('label', { text: t('tpl.tocTitle') }), text('toc.title', { placeholder: t('toc.default') }),
      el('label', { text: t('tpl.newPage') }), check('toc.newPage')];
  }
  if (type === 'revisions') {
    return [el('label', { text: t('tpl.tocTitle') }), text('revisions.title', { placeholder: t('rev.heading') }),
      el('label', { text: t('tpl.newPage') }), check('revisions.newPage')];
  }
  return [];
}

/** Ordered list of the PDF sections: switch on/off, drag or move up/down (the cover stays first). */
function sectionsFieldset(ro) {
  const fs = el('fieldset', {}, [el('legend', { text: t('tpl.sections') }), el('p', { class: 'hint', text: t('tpl.sectionsHint') })]);
  const box = el('ol', { class: 'sections' });
  fs.append(box);
  let dragged = null;

  const move = (type, to) => {
    const order = normalizeSections(get('sections')).filter((s) => s !== type);
    order.splice(Math.max(1, Math.min(to, order.length)), 0, type);
    set('sections', normalizeSections(order));
    draw();
  };

  function draw() {
    const order = normalizeSections(get('sections'));
    set('sections', order);
    box.innerHTML = '';
    order.forEach((type, i) => {
      const movable = type !== 'cover' && !ro;
      const enable = type === 'document'
        ? el('input', { type: 'checkbox', checked: true, disabled: true, title: t('tpl.documentAlways') })
        : check(`${type}.enabled`);
      const li = el('li', { class: `section${movable ? ' movable' : ''}`, draggable: movable ? 'true' : false }, [
        el('span', { class: 'handle', text: movable ? '⠿' : '', 'aria-hidden': 'true' }),
        enable,
        el('span', { class: 'name', text: t(SECTION_LABELS[type]) }),
        el('span', { class: 'inline options' }, sectionOptions(type)),
        el('span', { class: 'moves' }, [
          el('button', { type: 'button', text: '↑', title: t('tpl.moveUp'), disabled: !movable || i <= 1, onclick: () => move(type, i - 1) }),
          el('button', { type: 'button', text: '↓', title: t('tpl.moveDown'), disabled: !movable || i >= order.length - 1, onclick: () => move(type, i + 1) }),
        ]),
      ]);
      if (movable) {
        li.ondragstart = (e) => { dragged = type; e.dataTransfer.effectAllowed = 'move'; li.classList.add('dragging'); };
        li.ondragend = () => { dragged = null; li.classList.remove('dragging'); };
      }
      li.ondragover = (e) => { if (dragged && dragged !== type) { e.preventDefault(); li.classList.add('drop'); } };
      li.ondragleave = () => li.classList.remove('drop');
      li.ondrop = (e) => { e.preventDefault(); li.classList.remove('drop'); if (dragged) move(dragged, i); };
      box.append(li);
    });
    if (ro) for (const f of box.querySelectorAll('input, select, button')) f.disabled = true;
  }
  draw();
  return fs;
}

function renderForm() {
  const form = $('#tm-form');
  form.innerHTML = '';
  const m = current.manifest;
  const ro = readOnly(list.find((x) => x.id === current.id) || current);

  const general = el('fieldset', {}, [el('legend', { text: t('tpl.general') })]);
  general.append(row(t('tpl.name'), text('name')));
  general.append(row(t('tpl.description'), text('description')));
  general.append(row(t('tpl.fileName'), el('div', {}, [text('fileName', { placeholder: '{{filestem}}' }),
    el('p', { class: 'hint', text: t('tpl.fileNameHint') })])));
  form.append(general);

  const page = el('fieldset', {}, [el('legend', { text: t('tpl.page') })]);
  page.append(row(t('tpl.size'), select_('page.size', Object.keys(PAGE_SIZES).map((k) => [k, k]))));
  page.append(row(t('tpl.orientation'), select_('page.orientation', [['portrait', t('tpl.portrait')], ['landscape', t('tpl.landscape')]])));
  page.append(row(t('tpl.margins'), el('div', { class: 'inline' },
    ['top', 'right', 'bottom', 'left'].map((s) => text(`page.margin.${s}`, { title: s })))));
  form.append(page);

  form.append(sectionsFieldset(ro));

  const st = el('fieldset', {}, [el('legend', { text: t('tpl.structure') })]);
  st.append(row(t('tpl.titleBlock'), check('titleBlock')));
  st.append(row(t('tpl.numbering'), select_('numberSections',
    [['auto', t('tpl.auto')], ['true', t('tpl.on')], ['false', t('tpl.off')]],
    (v) => (v === 'auto' ? 'auto' : v === 'true'))));
  st.append(row(t('tpl.numberFormat'), el('div', { class: 'inline' }, [
    el('label', { text: t('tpl.numberDepth') }), select_('numberDepth', [1, 2, 3, 4, 5, 6].map((n) => [n, String(n)]), Number),
    el('label', { text: t('tpl.numberSeparator') }), text('numberSeparator', { placeholder: '.', style: 'width:4em' }),
    el('label', { text: t('tpl.numberSuffix') }), text('numberSuffix', { placeholder: '', style: 'width:4em' })])));
  st.append(row(t('tpl.headings'), el('input', { type: 'checkbox', checked: m.headings !== 'keep',
    onchange: (e) => set('headings', e.target.checked ? 'auto' : 'keep') })));
  st.append(row(t('tpl.watermark'), text('watermark', { placeholder: '{{watermark}}' })));
  form.append(st);

  const ph = el('fieldset', {}, [el('legend', { text: t('tpl.placeholders') }), placeholderChips()]);
  form.append(ph);
  form.append(slotSection('header'));
  form.append(slotSection('footer'));

  const vars = el('fieldset', {}, [el('legend', { text: t('tpl.variables') })]);
  const varText = Object.entries(m.variables || {}).map(([k, v]) => `${k}: ${String(v).replace(/\n/g, '\\n')}`).join('\n');
  vars.append(el('p', { class: 'hint', text: t('tpl.variablesHint') }));
  vars.append(el('textarea', { class: 'html', spellcheck: 'false', text: varText, oninput: (e) => {
    const out = {};
    for (const line of e.target.value.split('\n')) {
      const i = line.indexOf(':');
      if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/\\n/g, '\n');
    }
    set('variables', out);
  } }));
  form.append(vars);

  const assets = el('fieldset', {}, [el('legend', { text: t('tpl.assets') })]);
  const logo = current.assets?.logo;
  assets.append(row(t('tpl.logo'), el('div', { class: 'inline' }, [
    logo ? el('img', { class: 'asset-preview', src: logo }) : null,
    el('button', { type: 'button', text: t('tpl.choose'), disabled: ro, onclick: async () => { if (await api.setAsset(current.id, 'logo')) select(current.id); } }),
    logo ? el('button', { type: 'button', text: t('tpl.remove'), disabled: ro, onclick: async () => { if (await api.setAsset(current.id, 'logo', true)) select(current.id); } }) : null,
  ])));
  form.append(assets);

  const css = el('fieldset', {}, [el('legend', { text: t('tpl.css') })]);
  css.append(el('textarea', { class: 'css', spellcheck: 'false', text: current.files.css, oninput: (e) => { current.files.css = e.target.value; } }));
  form.append(css);
  const cover = el('fieldset', {}, [el('legend', { text: t('tpl.coverHtml') })]);
  cover.append(el('textarea', { class: 'css', spellcheck: 'false', text: current.files.cover, oninput: (e) => { current.files.cover = e.target.value; } }));
  form.append(cover);
  const revisions = el('fieldset', {}, [el('legend', { text: t('tpl.revisionsHtml') }), el('p', { class: 'hint', text: t('tpl.revisionsHtmlHint') })]);
  revisions.append(el('textarea', { class: 'css', spellcheck: 'false', text: current.files.revisions ?? '',
    oninput: (e) => { current.files.revisions = e.target.value; } }));
  form.append(revisions);

  for (const f of form.querySelectorAll('input, select, textarea')) f.disabled = ro;
  for (const c of form.querySelectorAll('.chip')) c.disabled = ro;
}

async function save() {
  if (!current || readOnly(list.find((x) => x.id === current.id) || current)) return;
  await api.save(current.id, current.manifest, current.files);
  $('#tm-save').textContent = `✓ ${t('tpl.saved')}`;
  setTimeout(() => { $('#tm-save').textContent = t('tpl.save'); }, 1500);
  renderHead();
}

boot().catch((e) => { document.body.textContent = `Startup error: ${e.message}`; });
