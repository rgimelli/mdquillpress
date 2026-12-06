// Template picker: the dialog that chooses a template, for print (preview and PDF) and for new
// documents. Left: all, recent and the origins (project, library, global, built-in); centre:
// cards; right: what the caller shows for the selected template (preview, fields).
//
//   openTemplatePicker({ t, title, subtitle, items, selectedId, recent, scopeLabel, thumb, detail,
//                        actions, hint, onAction, id })
//   items:    [{id, scope, name, description}]   (already in the order to show)
//   thumb:    (item) => Node                      small picture of the card
//   detail:   (item, box) => handle               fills the right panel; handle is passed to onAction
//   actions:  [{value, label, primary?}]          footer buttons; Escape and Cancel close with null
//   onAction: async (value, item, handle) => true to close (an error string keeps it open, shown)
//   modes:    {value, list: [{value, label}], onChange(value)}   optional switch in the header: a
//             click closes the picker (null) and calls onChange, which reopens it the other way
//   items[].tags: [string]                        extra badges on the card (default, from the document)
// Resolves with {value, item} or null.
import { escapeHtml } from '../shared/placeholders.js';

const SCOPE_ORDER = ['project', 'library', 'user', 'builtin'];

export function openTemplatePicker(opts) {
  const { t, title, subtitle = '', items, recent = [], scopeLabel, thumb, detail, actions, hint = '', onAction, modes = null } = opts;
  let selected = items.find((x) => x.id === opts.selectedId) || items[0] || null;
  let filter = 'all';
  let query = '';
  let handle = null;

  const dlg = document.createElement('dialog');
  dlg.className = 'tpk';
  dlg.innerHTML = `
    <div class="tpk-head"><h2></h2><span class="tpk-sub"></span><span class="tpk-grow"></span>
      <label class="tpk-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input type="search" spellcheck="false" autocomplete="off"></label></div>
    <div class="tpk-body"><nav class="tpk-nav"></nav><div class="tpk-grid" role="listbox"></div><aside class="tpk-detail"></aside></div>
    <p class="tpk-error" hidden></p>
    <div class="tpk-foot"><span class="tpk-hint"></span><span class="tpk-grow"></span></div>`;
  dlg.querySelector('h2').textContent = title;
  dlg.querySelector('.tpk-sub').textContent = subtitle;
  dlg.querySelector('.tpk-hint').textContent = hint;
  const search = dlg.querySelector('input[type=search]');
  search.placeholder = t('tpk.search');
  search.setAttribute('aria-label', t('tpk.search'));
  const nav = dlg.querySelector('.tpk-nav');
  const grid = dlg.querySelector('.tpk-grid');
  const box = dlg.querySelector('.tpk-detail');
  const err = dlg.querySelector('.tpk-error');
  const foot = dlg.querySelector('.tpk-foot');
  if (modes) {
    const sw = document.createElement('div');
    sw.className = 'tpk-modes';
    sw.setAttribute('role', 'group');
    for (const m of modes.list) {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: m.label, className: m.value === modes.value ? 'on' : '' });
      b.setAttribute('aria-pressed', String(m.value === modes.value));
      if (m.value !== modes.value) b.onclick = () => { close(null); modes.onChange(m.value); };
      sw.append(b);
    }
    dlg.querySelector('.tpk-search').before(sw);
  }

  let done;
  const result = new Promise((r) => { done = r; });
  const close = (value) => { dlg.close(); dlg.remove(); done(value); };

  const cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: t('dlg.cancel') });
  cancel.onclick = () => close(null);
  foot.append(cancel);
  const buttons = actions.map((a) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: a.label, className: a.primary ? 'primary' : '' });
    b.onclick = () => run(a.value);
    foot.append(b);
    return [a, b];
  });
  const primary = actions.find((a) => a.primary)?.value ?? actions[0]?.value;

  async function run(value) {
    if (!selected) return;
    err.hidden = true;
    for (const [, b] of buttons) b.disabled = true;
    let r;
    try { r = await onAction(value, selected, handle); } catch (e) { r = e.message; }
    for (const [, b] of buttons) b.disabled = false;
    if (r === true) close({ value, item: selected });
    else if (typeof r === 'string' && r) { err.textContent = r; err.hidden = false; }
  }

  const visible = () => items.filter((x) => (filter === 'all' || (filter === 'recent' ? recent.includes(x.id) : x.scope === filter))
    && (!query || `${x.name} ${x.description || ''} ${x.id}`.toLowerCase().includes(query)));

  function renderNav() {
    nav.replaceChildren();
    const entry = (key, label, n) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: `tpk-src${filter === key ? ' on' : ''}` });
      b.innerHTML = `<span>${escapeHtml(label)}</span><small>${n}</small>`;
      b.onclick = () => { filter = key; renderNav(); renderGrid(); };
      nav.append(b);
    };
    entry('all', t('tpk.all'), items.length);
    const rec = items.filter((x) => recent.includes(x.id)).length;
    if (rec) entry('recent', t('tpk.recent'), rec);
    const h = document.createElement('div');
    h.className = 'tpk-cap';
    h.textContent = t('tpk.origin');
    nav.append(h);
    for (const s of SCOPE_ORDER) {
      const n = items.filter((x) => x.scope === s).length;
      if (n) entry(s, scopeLabel(s), n);
    }
  }

  function renderGrid() {
    grid.replaceChildren();
    const list = visible();
    if (selected && !list.includes(selected)) select(list[0] || null);
    for (const it of list) {
      const c = document.createElement('div');
      c.className = `tpk-card${it === selected ? ' on' : ''}`;
      c.dataset.id = it.id;
      c.setAttribute('role', 'option');
      c.tabIndex = 0;
      c.setAttribute('aria-selected', String(it === selected));
      const th = document.createElement('div');
      th.className = 'tpk-thumb';
      const pic = thumb(it);
      if (pic) th.append(pic);
      c.append(th);
      c.insertAdjacentHTML('beforeend', `<b>${escapeHtml(it.name)}</b><span class="tpk-desc">${escapeHtml(it.description || '')}</span>
        <span class="tpk-badges"><span class="tpk-badge s-${it.scope}">${escapeHtml(it.libraryName ? `${scopeLabel(it.scope)} · ${it.libraryName}` : scopeLabel(it.scope))}</span>${
          (it.tags || []).map((x) => `<span class="tpk-badge tag">${escapeHtml(x)}</span>`).join('')}</span>`);
      c.onclick = () => select(it);
      c.ondblclick = () => { select(it); run(primary); };
      c.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); select(it); run(primary); } };
      grid.append(c);
    }
    if (!list.length) grid.insertAdjacentHTML('beforeend', `<p class="tpk-empty">${escapeHtml(t('tpk.none'))}</p>`);
  }

  function select(it) {
    if (it === selected && handle) return;
    selected = it;
    for (const c of grid.querySelectorAll('.tpk-card')) {
      const on = !!it && c.dataset.id === it.id;
      c.classList.toggle('on', on);
      c.setAttribute('aria-selected', String(on));
    }
    box.replaceChildren();
    err.hidden = true;
    handle = it ? detail(it, box) : null;
    for (const [, b] of buttons) b.disabled = !it;
  }

  search.oninput = () => { query = search.value.trim().toLowerCase(); renderGrid(); };
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });
  dlg.addEventListener('keydown', (e) => {
    // Enter in a field of the detail panel runs the main action (a textarea keeps its newlines)
    if (e.key === 'Enter' && !e.isComposing && e.target.closest('.tpk-detail') && e.target.tagName === 'INPUT') { e.preventDefault(); run(primary); }
  });

  document.body.append(dlg);
  renderNav();
  renderGrid();
  const sel = selected;
  selected = null;
  select(sel);
  dlg.showModal();
  (box.querySelector('input:not([type=checkbox]), select') || grid.querySelector('.tpk-card.on') || search).focus();
  return result;
}

/** A small schematic page for a print template: orientation, cover band, header line, contents. */
export function printThumb(it) {
  const page = document.createElement('div');
  page.className = `tpk-page${it.landscape ? ' land' : ''}`;
  let html = '';
  if (it.cover) html += '<div class="tpk-band"></div>';
  if (it.header) html += '<div class="tpk-hdr"></div>';
  html += '<div class="tpk-ttl"></div>';
  if (it.toc) html += '<div class="tpk-ln s"></div><div class="tpk-ln s"></div>';
  html += '<div class="tpk-ln"></div><div class="tpk-ln"></div><div class="tpk-ln m"></div>';
  page.innerHTML = html;
  return page;
}
