// Template manager: list, duplicate, import, delete and edit templates (page, structure,
// header/footer, variables, images, CSS, cover).
import { makeT } from '../shared/i18n.js';
import { PAGE_SIZES } from '../shared/template-model.js';
import { PLACEHOLDER_HELP } from '../shared/placeholders.js';

const $ = (s) => document.querySelector(s);
const api = window.qpTpl;
let t = (k) => k;
let list = [];
let settings = {};
let current = null;            // { id, builtIn, manifest, files, assets }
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
  document.title = t('tpl.title');
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  $('#tm-new').onclick = async () => {
    let name = t('tpl.newName');
    for (let n = 2; list.some((x) => x.name === name); n++) name = `${t('tpl.newName')} ${n}`;
    select(await api.create(name));
  };
  $('#tm-import').onclick = async () => { const id = await api.importFolder(); if (id) select(id); };
  $('#tm-duplicate').onclick = async () => {
    const id = await api.duplicate(current.id, t('tpl.copyOf', { name: current.manifest.name }));
    select(id);
  };
  $('#tm-delete').onclick = async () => {
    const gone = current.id;
    if (await api.remove(gone)) select(list.find((x) => x.id !== gone)?.id);
  };
  $('#tm-reveal').onclick = () => api.reveal(current.id);
  $('#tm-save').onclick = save;
  $('#tm-try').onclick = async () => { if (!current.builtIn) await save(); api.tryIt(current.id); };
  $('#tm-default-preview').onclick = async () => { settings = await api.setDefault(current.id, 'preview'); renderHead(); };
  $('#tm-default-export').onclick = async () => { settings = await api.setDefault(current.id, 'export'); renderHead(); };
  api.onTemplates((l) => { list = l; renderList(); });
  api.onSelect((id) => select(id));
  document.addEventListener('focusin', (e) => {
    if (e.target.matches('input[type=text], textarea')) lastFocusedField = e.target;
  });
  renderList();
  const want = new URLSearchParams(location.search).get('select');
  select(list.some((x) => x.id === want) ? want : list[0]?.id);
}

function renderList() {
  const box = $('#tm-items');
  box.innerHTML = '';
  for (const tp of list) {
    const d = document.createElement('div');
    d.className = `tm-item${current?.id === tp.id ? ' selected' : ''}`;
    d.innerHTML = '<div class="n"></div><div class="d"></div>';
    d.querySelector('.n').textContent = tp.name;
    if (tp.builtIn) d.querySelector('.n').insertAdjacentHTML('beforeend', ` <span class="badge">${t('tpl.builtin')}</span>`);
    d.querySelector('.d').textContent = tp.description || tp.id;
    d.onclick = () => select(tp.id);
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
  $('#tm-readonly').style.display = current.builtIn ? '' : 'none';
  for (const b of ['#tm-delete', '#tm-save']) $(b).disabled = current.builtIn;
  for (const [kind, key] of [['preview', 'defaultTemplate'], ['export', 'exportTemplate']]) {
    const b = $(`#tm-default-${kind}`);
    const isDef = settings[key] === current.id;
    b.textContent = isDef ? `✓ ${t(`tpl.isDefault.${kind}`)}` : t(`tpl.setDefault.${kind}`);
    b.title = t(`tpl.defaultHint.${kind}`);
    b.disabled = isDef;
  }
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

function renderForm() {
  const form = $('#tm-form');
  form.innerHTML = '';
  const m = current.manifest;
  const ro = current.builtIn;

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

  const st = el('fieldset', {}, [el('legend', { text: t('tpl.structure') })]);
  st.append(row(t('tpl.cover'), check('cover.enabled')));
  st.append(row(t('tpl.titleBlock'), check('titleBlock')));
  st.append(row(t('tpl.toc'), el('div', { class: 'inline' }, [check('toc.enabled'),
    el('label', { text: t('tpl.tocDepth') }), select_('toc.depth', [[1, '1'], [2, '2'], [3, '3'], [4, '4']], Number),
    el('label', { text: t('tpl.tocTitle') }), text('toc.title', { placeholder: t('toc.default') })])));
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

  for (const f of form.querySelectorAll('input, select, textarea')) f.disabled = ro;
  for (const c of form.querySelectorAll('.chip')) c.disabled = ro;
}

async function save() {
  if (!current || current.builtIn) return;
  await api.save(current.id, current.manifest, current.files);
  $('#tm-save').textContent = `✓ ${t('tpl.saved')}`;
  setTimeout(() => { $('#tm-save').textContent = t('tpl.save'); }, 1500);
  renderHead();
}

boot().catch((e) => { document.body.textContent = `Startup error: ${e.message}`; });
