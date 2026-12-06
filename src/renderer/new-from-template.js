// "New from Template…": the template picker in creation mode, for document and project windows.
// The title and the file name are computed while typing (shared/doc-template.js), with the next
// code of the project; the main process creates the document and opens it.
import { openTemplatePicker } from './template-picker.js';
import { creationContext, composeNames } from '../shared/doc-template.js';
import { escapeHtml } from '../shared/placeholders.js';

/**
 * @param {{t: Function, lang: string, api: {list: () => Promise<object[]>, context: (folder) => Promise<object>,
 *   create: (id, values, folder) => Promise<{ok?: boolean, error?: string, key?: string}>}, folder?: string}} o
 */
export async function openNewFromTemplate({ t, lang, api, folder = '' }) {
  const [list, ctx] = await Promise.all([api.list(), api.context(folder)]);
  const blank = { id: '', scope: 'blank', name: t('dtp.blank'), description: t(ctx.inProject ? 'dtp.blankProjectDesc' : 'dtp.blankDesc'),
                  title: '{{input}}', fileName: '', fields: [], preview: '' };
  const items = [blank, ...list];
  const scopeLabel = (s) => (s === 'project' ? t('tpl.scope.project', { name: ctx.project }) : s === 'blank' ? '' : t(`tpl.scope.${s}`));
  const recent = ctx.recent.filter((id) => list.some((x) => x.id === id));
  const where = ctx.inProject ? `${ctx.project}${ctx.folder ? ` › ${ctx.folder.replace(/\//g, ' › ')}` : ''}` : '';
  return openTemplatePicker({
    t, title: t('dtp.title'), subtitle: where ? t('dtp.in', { where }) : '',
    items, recent, selectedId: recent[0] ?? '', scopeLabel, thumb: docThumb,
    actions: [{ value: 'create', label: t('dtp.create'), primary: true }],
    hint: t('dtp.hint'),
    detail: (it, box) => detail(it, box, { t, lang, ctx }),
    onAction: async (_v, it, h) => {
      const values = h.values();
      const r = await api.create(it.id, values, ctx.folder);
      if (r?.ok) return true;
      if (r?.key) h.mark(r.key);
      return r?.error || t('dtp.failed');
    },
  });
}

function detail(it, box, { t, lang, ctx }) {
  box.insertAdjacentHTML('beforeend', `<div><h3>${escapeHtml(it.name)}</h3><p class="tpk-text">${escapeHtml(it.description || '')}</p></div>`);
  const inputs = {};
  const field = (key, label, value = '') => {
    const l = document.createElement('label');
    l.className = 'tpk-field';
    l.innerHTML = '<span></span><input spellcheck="false">';
    l.querySelector('span').textContent = label;
    const i = l.querySelector('input');
    i.value = value;
    i.oninput = update;
    box.append(l);
    inputs[key] = i;
    return i;
  };
  if (it.id === '' && ctx.inProject) field('code', t('mf.l.doc.code'), ctx.code);
  field('input', it.inputLabel || t('mf.l.title'));
  for (const f of it.fields || []) field(`input.${f.key}`, f.required ? `${f.label} *` : f.label, f.default || '');

  const out = document.createElement('div');
  out.className = 'tpk-box';
  out.innerHTML = `<span class="k"></span><div><small></small><div class="r-title" style="font-weight:600"></div></div>
    <div><small></small><div class="r-file tpk-mono"></div></div><small class="r-note"></small>`;
  const smalls = out.querySelectorAll('div > small');
  out.querySelector('.k').textContent = t('dtp.willCreate');
  smalls[0].textContent = t('mf.l.title');
  smalls[1].textContent = t('dtp.file');
  box.append(out);
  if (it.id) {
    const pat = document.createElement('small');
    pat.className = 'tpk-text';
    pat.innerHTML = `${escapeHtml(t('dtp.pattern'))} <code class="tpk-mono"></code>`;
    pat.querySelector('code').textContent = it.title;
    box.append(pat);
  }

  const values = () => {
    const fields = {};
    for (const f of it.fields || []) fields[f.key] = inputs[`input.${f.key}`].value;
    return { input: inputs.input.value, fields, ...(inputs.code ? { code: inputs.code.value } : {}) };
  };
  function update() {
    for (const i of Object.values(inputs)) i.classList.remove('bad');
    const v = values();
    const code = inputs.code ? inputs.code.value.trim() : ctx.code;
    const c = creationContext({ input: v.input, fields: v.fields, lang, code, author: ctx.author, project: ctx.project,
                                folder: ctx.folder.split('/').pop() });
    const manifest = it.id ? it : { title: '{{input}}', fileName: '' };
    const { title, fileName } = composeNames(manifest, c, { inProject: ctx.inProject });
    out.querySelector('.r-title').textContent = title || '—';
    out.querySelector('.r-file').textContent = fileName ? `${fileName}.md` : '—';
    const notes = [];
    if (ctx.inProject && code) notes.push(t('dtp.codeNote', { code }));
    if (!ctx.inProject) notes.push(t('dtp.unsavedNote'));
    out.querySelector('.r-note').textContent = notes.join(' · ');
  }
  update();
  return {
    values,
    mark: (key) => { const i = inputs[key === 'input' ? 'input' : `input.${key}`] || inputs[key]; if (i) { i.classList.add('bad'); i.focus(); } },
  };
}

/** A small page with the shape of the template's text: headings, lines, tables. */
export function docThumb(it) {
  const page = document.createElement('div');
  page.className = 'tpk-page';
  if (it.id === '') { page.classList.add('blank'); page.textContent = '+'; return page; }
  let html = '<div class="tpk-ttl"></div>';
  let n = 0;
  for (const line of String(it.preview || '').split('\n')) {
    if (!line.trim() || n >= 9) continue;
    n++;
    if (/^#{1,6}\s/.test(line)) html += '<div class="tpk-ln s h"></div>';
    else if (/^\|/.test(line)) { if (!/^\|[-| :]+\|?$/.test(line)) html += '<div class="tpk-ln tb"></div>'; }
    else html += `<div class="tpk-ln${line.length < 30 ? ' m' : ''}"></div>`;
  }
  if (n < 3) html += '<div class="tpk-ln"></div><div class="tpk-ln m"></div>';
  page.innerHTML = html;
  return page;
}
