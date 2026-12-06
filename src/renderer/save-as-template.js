// "Save as Template…": makes a document template from the open document. Name, place (project or
// global), copy or move, title and file name patterns with a live example, the metadata to carry,
// and the text, where the document's own title and dates can become placeholders.
import { creationContext, composeNames } from '../shared/doc-template.js';
import { escapeHtml } from '../shared/placeholders.js';

const ISO = /\b\d{4}-\d{2}-\d{2}\b/g;
const PH = ['{{input}}', '{{isodate}}', '{{today}}', '{{year}}', '{{author}}', '{{code}}', '{{folder}}', '{{title}}'];
// metadata that belongs to one document, not to the ones a template makes
const NOT_CARRIED = new Set(['title', 'date', 'version', 'status', 'doc', 'approved', 'approver']);

/**
 * @param {{t, lang, text: string, title: string, meta: object, metaTitle?: boolean (the document has `title:`), ctx: {inProject, project, fileName, canMove, moveBlock},
 *   save: (data) => Promise<{ok?, error?, key?}>}} o
 */
export function openSaveAsTemplate({ t, lang, text, title, meta, ctx, save, metaTitle = true }) {
  const dated = /^(\d{4}-\d{2}-\d{2})\s+(.+)$/.exec(title || '');
  const original = String(text).replace(/\{\{/g, '\\{{');   // braces of the document stay as they are
  const suggestions = [];
  if (title && title.length >= 3 && original.includes(title)) {
    suggestions.push({ from: title, to: '{{title}}', n: original.split(title).length - 1, label: t('sat.sTitle') });
  }
  const dates = new Map();
  for (const d of original.match(ISO) || []) if (!title?.includes(d) || !suggestions.length) dates.set(d, (dates.get(d) || 0) + 1);
  for (const [d, n] of dates) suggestions.push({ from: d, to: '{{isodate}}', n, label: t('sat.sDate') });

  const dlg = document.createElement('dialog');
  dlg.className = 'sat';
  dlg.innerHTML = `
    <form method="dialog">
      <div class="sat-head"><h2></h2><span class="sat-sub"></span></div>
      <div class="sat-body">
        <div class="sat-form">
          <div class="sat-row2">
            <label class="tpk-field"><span data-k="sat.name"></span><input name="name" spellcheck="false"></label>
            <label class="tpk-field"><span data-k="sat.where"></span><select name="scope"></select></label>
          </div>
          <label class="tpk-field"><span data-k="sat.description"></span><input name="description"></label>
          <div class="tpk-field"><span data-k="sat.document"></span>
            <div class="sat-modes">
              <label class="sat-mode"><input type="radio" name="mode" value="copy" checked><span><b data-k="sat.copy"></b><small data-k="sat.copyHint"></small></span></label>
              <label class="sat-mode"><input type="radio" name="mode" value="move"><span><b data-k="sat.move"></b><small class="sat-move-hint"></small></span></label>
            </div></div>
          <label class="tpk-field"><span data-k="sat.titlePattern"></span><input name="title" class="tpk-mono" spellcheck="false"></label>
          <div class="sat-chips"><small data-k="sat.insert"></small></div>
          <label class="tpk-field"><span data-k="sat.filePattern"></span><input name="fileName" class="tpk-mono" spellcheck="false"></label>
          <div class="tpk-box sat-example"></div>
          <div class="tpk-field sat-meta-box"><span data-k="sat.meta"></span><div class="sat-meta"></div></div>
        </div>
        <div class="sat-text">
          <span class="sat-label" data-k="sat.content"></span>
          <div class="tpk-warn sat-sugg" hidden><b data-k="sat.found"></b></div>
          <textarea name="text" spellcheck="false"></textarea>
          <small data-k="sat.images"></small>
        </div>
      </div>
      <p class="tpk-error" hidden></p>
      <div class="tpk-foot"><small class="sat-where"></small><span class="tpk-grow"></span>
        <button value="cancel" formnovalidate></button><button value="save" class="primary"></button></div>
    </form>`;
  const $ = (s) => dlg.querySelector(s);
  const f = $('form');
  for (const el of dlg.querySelectorAll('[data-k]')) el.textContent = t(el.dataset.k);
  $('h2').textContent = t('sat.title');
  $('.sat-sub').textContent = ctx.fileName ? t('sat.from', { name: ctx.fileName }) : '';
  $('button[value=cancel]').textContent = t('dlg.cancel');
  $('button[value=save]').textContent = t('sat.save');

  f.name.value = dated ? dated[2] : (title || '');
  if (ctx.inProject) f.scope.add(new Option(t('tpl.scope.project', { name: ctx.project }), 'project'));
  f.scope.add(new Option(t('tpl.scope.user'), 'user'));
  for (const l of ctx.libraries || []) f.scope.add(new Option(`${t('tpl.scope.library')} · ${l.name}`, `library:${l.id}`));
  f.title.value = dated ? '{{isodate}} {{input}}' : '{{input}}';
  f.fileName.placeholder = ctx.inProject ? '{{code}} {{title}}' : '{{title}}';

  const move = f.querySelector('input[value=move]');
  move.disabled = !ctx.canMove;
  $('.sat-move-hint').textContent = ctx.canMove ? t(ctx.inProject ? 'sat.moveHintProject' : 'sat.moveHint') : t(`sat.noMove.${ctx.moveBlock}`);
  move.closest('label').classList.toggle('off', !ctx.canMove);

  // placeholders go where the cursor was, in the title or the file name pattern
  let target = f.title;
  for (const inp of [f.title, f.fileName]) inp.addEventListener('focus', () => { target = inp; });
  for (const p of PH) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'chip', textContent: p });
    b.onclick = () => {
      const a = target.selectionStart ?? target.value.length;
      const z = target.selectionEnd ?? a;
      target.setRangeText(p, a, z, 'end');
      target.focus();
      example();
    };
    $('.sat-chips').append(b);
  }

  const metaBox = $('.sat-meta');
  const metaKeys = Object.keys(meta || {}).filter((k) => k !== 'title' && meta[k] !== undefined && meta[k] !== null && meta[k] !== '');
  for (const k of metaKeys) {
    const l = document.createElement('label');
    l.className = 'tpk-check';
    l.innerHTML = '<input type="checkbox"><span></span>';
    const v = meta[k];
    l.querySelector('span').textContent = `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`;
    l.querySelector('input').checked = !NOT_CARRIED.has(k);
    l.querySelector('input').dataset.key = k;
    metaBox.append(l);
  }
  for (const k of ['sat.never']) metaBox.insertAdjacentHTML('beforeend', `<small class="sat-never">${escapeHtml(t(k))}</small>`);
  $('.sat-meta-box').hidden = !ctx.inProject;

  let current = original;
  for (const s of suggestions) current = current.split(s.from).join(s.to);
  f.text.value = current;
  if (suggestions.length) {
    $('.sat-sugg').hidden = false;
    for (const s of suggestions) {
      const l = document.createElement('label');
      l.className = 'tpk-check';
      l.innerHTML = '<input type="checkbox" checked><span></span>';
      l.querySelector('span').textContent = t('sat.replace', { value: s.from, what: s.label, n: s.n, ph: s.to });
      l.querySelector('input').onchange = (e) => {
        const [a, b] = e.target.checked ? [s.from, s.to] : [s.to, s.from];
        f.text.value = f.text.value.split(a).join(b);
      };
      $('.sat-sugg').append(l);
    }
  }

  function example() {
    const sample = t('sat.sample');
    const c = creationContext({ input: sample, lang, code: ctx.inProject ? 'XX-001' : '', project: ctx.project });
    const { title: tt, fileName } = composeNames({ title: f.title.value || '{{input}}', fileName: f.fileName.value }, c, { inProject: ctx.inProject });
    $('.sat-example').innerHTML = `<span>${escapeHtml(t('sat.example', { sample }))} <b></b></span><span class="tpk-mono"></span>`;
    $('.sat-example b').textContent = tt || '—';
    $('.sat-example .tpk-mono').textContent = `${fileName || '—'}.md`;
  }
  const whereNote = () => {
    const v = f.scope.value;
    $('.sat-where').textContent = t(v === 'project' ? 'sat.whereProject' : v.startsWith('library:') ? 'sat.whereLibrary' : 'sat.whereUser');
  };
  f.title.oninput = f.fileName.oninput = example;
  f.scope.onchange = whereNote;
  example();
  whereNote();

  let done;
  const result = new Promise((r) => { done = r; });
  const close = (v) => { dlg.close(); dlg.remove(); done(v); };
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.submitter?.value !== 'save') { close(null); return; }
    const err = $('.tpk-error');
    err.hidden = true;
    const keep = {};
    for (const c of metaBox.querySelectorAll('input[type=checkbox]')) if (c.checked) keep[c.dataset.key] = meta[c.dataset.key];
    const data = {
      name: f.name.value.trim(), description: f.description.value.trim(), scope: f.scope.value, move: f.mode.value === 'move',
      title: f.title.value.trim() || '{{input}}', fileName: f.fileName.value.trim(), meta: ctx.inProject ? keep : {},
      metaTitle, text: f.text.value,
    };
    if (!data.name) { f.name.focus(); f.name.classList.add('bad'); return; }
    const r = await save(data);
    if (r?.ok) { close(r); return; }
    err.textContent = r?.error || t('dtp.failed');
    err.hidden = false;
  });
  document.body.append(dlg);
  dlg.showModal();
  f.name.select();
  return result;
}
