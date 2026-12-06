// Version and Status groups of a document window's toolbar, with their dialogs (save a version,
// approve, history and compare). The model lives in the main process: this module only shows
// what qp.verState() returns and asks for the changes (qp.verSave, qp.verTransition, ...).

import { STATUSES, TRANSITIONS } from '../shared/versions.js';

/** Line diff (longest common subsequence): [{op: ' '|'+'|'-', text}]. */
export function lineDiff(a, b) {
  const x = a.split('\n');
  const y = b.split('\n');
  let pre = 0;
  while (pre < x.length && pre < y.length && x[pre] === y[pre]) pre++;
  let suf = 0;
  while (suf < x.length - pre && suf < y.length - pre && x[x.length - 1 - suf] === y[y.length - 1 - suf]) suf++;
  const xs = x.slice(pre, x.length - suf);
  const ys = y.slice(pre, y.length - suf);
  const out = x.slice(0, pre).map((text) => ({ op: ' ', text }));
  const n = xs.length;
  const m = ys.length;
  if (n * m > 4e6) {                         // too big to align: old block, then new block
    for (const text of xs) out.push({ op: '-', text });
    for (const text of ys) out.push({ op: '+', text });
  } else {
    const L = new Uint32Array((n + 1) * (m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        L[i * (m + 1) + j] = xs[i] === ys[j] ? L[(i + 1) * (m + 1) + j + 1] + 1
          : Math.max(L[(i + 1) * (m + 1) + j], L[i * (m + 1) + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (xs[i] === ys[j]) { out.push({ op: ' ', text: xs[i] }); i++; j++; }
      else if (L[(i + 1) * (m + 1) + j] >= L[i * (m + 1) + j + 1]) out.push({ op: '-', text: xs[i++] });
      else out.push({ op: '+', text: ys[j++] });
    }
    while (i < n) out.push({ op: '-', text: xs[i++] });
    while (j < m) out.push({ op: '+', text: ys[j++] });
  }
  for (const text of x.slice(x.length - suf)) out.push({ op: ' ', text });
  return out;
}

/**
 * @param {object} o
 * @param {object} o.qp           the preload bridge
 * @param {Function} o.t          translations
 * @param {Function} o.icon       icon(name) → svg markup
 * @param {Function} o.button     button(parent, opts) of the toolbar
 * @param {Function} o.isDirty    unsaved edits in the editor
 * @param {Function} o.hasFile    the document has a file (versions need one)
 * @param {Function} o.saveDoc    saves the document; resolves true when saved
 * @param {Function} o.status     status(msg, error) in the status bar
 * @param {Function} [o.onWorking] isWorking() changed (the preview prints it in the cartiglio)
 * @param {Function} [o.extract]   moves the front matter into the project's metadata (editor edit); resolves true when done
 */
export function createVersionsUi(o) {
  const { qp, t, icon, button } = o;
  const $ = (s) => document.querySelector(s);
  const api = qp;
  let vs = null;                 // last qp.verState() answer
  let warned = false;            // the "back to draft" notice was shown for this approval
  const gitOn = () => !!(vs?.git?.repo && vs.git.trusted);       // commits, compare and restore work
  const gitAsk = () => !!(vs?.git?.repo && !vs.git.trusted);     // a repository the user has not trusted yet
  const statusName = (key) => (key === vs?.status && vs?.custom && vs.statusText ? vs.statusText : t(`ver.st.${key}`));

  // ---------------------------------------------------------------- toolbar groups
  const vg = $('#tb-version');
  const verBtn = document.createElement('button');
  verBtn.className = 'tb-btn ver-label';
  verBtn.id = 'ver-label';
  verBtn.addEventListener('click', () => openHistory());
  vg.append(verBtn);
  const saveBtn = button(vg, { id: 'ver-save', icon: 'commit', label: t('ver.save'), title: t('ver.saveHint'), cls: 'ver-save', onClick: () => openSave() });
  const cmpBtn = button(vg, { id: 'ver-compare', icon: 'diff', title: t('ver.compare'), onClick: () => compareLatest() });

  const sg = $('#tb-status');
  const pill = document.createElement('button');
  pill.className = 'tb-btn ver-pill';
  pill.id = 'ver-pill';
  pill.setAttribute('aria-haspopup', 'menu');
  pill.addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(); });
  sg.append(pill);
  const nextBtn = button(sg, { id: 'ver-next', icon: 'send', label: t('ver.do.review'), cls: 'ver-next', onClick: () => nextBtn.dataset.to && transition(nextBtn.dataset.to) });

  const menu = document.createElement('div');
  menu.className = 'ver-menu';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  document.body.append(menu);
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });

  // ---------------------------------------------------------------- state
  async function refresh() {
    if (!o.hasFile()) { vs = null; render(); return; }
    try { vs = await api.verState(); } catch { vs = null; }
    if (vs && (vs.error || vs.saved === false)) vs = null;
    if (!vs?.revertsOnEdit) warned = false;
    render();
    notifyWorking();
  }

  /** Changed since the last version (unsaved edits count); a document without a file is a working copy. */
  const isWorking = () => !vs || !!vs.working || o.isDirty();
  let lastWorking = null;
  function notifyWorking() {
    const w = isWorking();
    if (lastWorking !== null && w !== lastWorking) o.onWorking?.();
    lastWorking = w;
  }

  /** The editor changed: an approved or reviewed document will go back to draft when saved. */
  function onEdit() {
    if (vs?.revertsOnEdit && o.isDirty() && !warned) {
      warned = true;
      o.status(t('ver.revertNotice'));
    }
    render();
    lastWorking = isWorking();     // the edit renders the preview anyway
  }

  function versionText() {
    if (!vs) return '';
    if (vs.working) return vs.version ? t('ver.working', { version: vs.version }) : t('ver.workingNone');
    return `v${vs.version}`;
  }

  function render() {
    const on = !!vs;
    $('#tb-version').hidden = !on;
    $('#tb-status').hidden = !on;
    if (!on) return;
    const dirty = o.isDirty();
    const pending = vs.revertsOnEdit && dirty;          // goes back to draft when saved
    const st = pending ? 'draft' : vs.status;

    verBtn.innerHTML = `${icon('history')}<span class="lbl">${esc(versionText())}</span>`;
    const changed = vs.changed || dirty;
    if (changed) {
      const n = gitOn() && Number.isFinite(vs.changes) && vs.changes > 0 && !dirty ? `+${vs.changes}` : '';
      verBtn.insertAdjacentHTML('beforeend', n ? `<span class="ver-badge">${n}</span>` : '<span class="ver-dot" aria-hidden="true"></span>');
    }
    verBtn.title = changed ? t('ver.changedHint') : t('ver.historyHint');
    verBtn.setAttribute('aria-label', `${versionText()}${changed ? ` — ${t('ver.changed')}` : ''}`);

    saveBtn.disabled = !(changed || !vs.version);
    cmpBtn.disabled = !(vs.version && (vs.canCompare || gitAsk()));
    cmpBtn.title = vs.canCompare ? t('ver.compare') : gitAsk() ? t('ver.useGitHint') : t('ver.needGit');

    pill.className = `tb-btn ver-pill st-${st}`;
    pill.innerHTML = `<span class="ver-pill-dot" aria-hidden="true"></span><span class="lbl">${esc(statusName(st))}${pending ? ` <small>${esc(t('ver.onSave'))}</small>` : ''}</span>${icon('chev')}`;
    pill.title = pending ? t('ver.revertHint') : t('ver.statusHint');

    const to = pending ? null : (vs.next?.to || null);
    nextBtn.hidden = !to;
    if (to) {
      nextBtn.dataset.to = to;
      nextBtn.querySelector('.lbl').textContent = t(`ver.do.${to}`);
      nextBtn.title = nextBtn.querySelector('.lbl').textContent;
    }
  }

  function toggleMenu() {
    if (!menu.hidden) { menu.hidden = true; return; }
    const pending = vs.revertsOnEdit && o.isDirty();
    const cur = pending ? 'draft' : vs.status;   // edited: saving brings it back to draft
    const allowedTo = pending ? TRANSITIONS.draft : (vs.actions || []).map((a) => a.to);
    const r = pill.getBoundingClientRect();
    menu.innerHTML = `<div class="ver-menu-head">${esc(t('ver.path'))}</div>`;
    for (const s of STATUSES) {
      const allowed = allowedTo.includes(s);
      const it = document.createElement('button');
      it.className = `ver-menu-item st-${s}${s === cur ? ' current' : ''}`;
      it.setAttribute('role', 'menuitem');
      it.disabled = !allowed;
      it.innerHTML = `<span class="ver-pill-dot" aria-hidden="true"></span><span class="name">${esc(statusName(s))}</span>`
        + `<span class="hint">${esc(s === cur ? t('ver.current') : allowed ? t(`ver.do.${s}`) : '')}</span>`;
      if (allowed) it.addEventListener('click', () => { menu.hidden = true; transition(s); });
      menu.append(it);
    }
    menu.style.left = `${Math.round(r.left)}px`;
    menu.style.top = `${Math.round(r.bottom + 4)}px`;
    menu.hidden = false;
    menu.querySelector('button:not(:disabled)')?.focus();
  }

  // ---------------------------------------------------------------- actions
  /**
   * Status or version written in the front matter of a project document would hide what the
   * workflow writes: asks to move the front matter into the project (the PDF does not change).
   */
  async function resolveShadowed() {
    if (!vs?.shadowed?.length) return true;
    if (!o.extract) { o.status(t('ver.shadowed'), true); return false; }
    const dlg = $('#ver-shadow-dialog');
    $('#ver-shadow-lead').textContent = t('ver.shadowLead', { keys: vs.shadowed.join(', ') });
    const ok = await new Promise((res) => { dlg.onclose = () => res(dlg.returnValue === 'apply'); dlg.returnValue = ''; dlg.showModal(); });
    if (!ok) return false;
    if (!(await o.extract())) return false;
    vs = { ...vs, shadowed: [] };
    return true;
  }

  async function ensureSaved() {
    if (!(await resolveShadowed())) return false;
    if (!o.isDirty()) return true;
    if (!(await o.saveDoc())) return false;   // saveDoc refreshes this module too
    return true;
  }

  async function transition(to) {
    if (!(await ensureSaved())) return;
    if (to === 'approved') return openApprove();
    const before = vs?.version || null;
    const r = await api.verTransition({ to });
    if (r?.error) { fail(r); return; }
    // a working copy sent to review was saved as a new version
    o.status(r.state?.version && r.state.version !== before
      ? t('ver.movedAs', { status: t(`ver.st.${to}`), version: r.state.version })
      : t('ver.moved', { status: t(`ver.st.${to}`) }));
    await refresh();
  }

  /** Where an owner or approver comes from, in words. */
  function fromText(from) {
    if (!from) return '';
    if (from.kind === 'project') return t('mf.fromProject');
    if (from.kind === 'folder') return t('mf.fromFolder', { name: from.label });
    if (from.kind === 'frontmatter') return t('mf.inFrontMatter');
    return t('ver.forThisDoc');
  }

  /**
   * Fills an owner or approver field of a version dialog with the value of the chain project,
   * folder, document, and keeps the line below it saying where the value comes from as it is typed.
   * Returns what to send: the value, or undefined when the document does not say (no state).
   */
  function personField(input, hint, p, fallback = '') {
    input.value = p ? p.value : fallback;
    input.readOnly = !!p && !p.editable;
    const update = () => {
      if (!p) { hint.textContent = ''; return; }
      const v = input.value.trim();
      if (!p.editable || v === p.value) {
        hint.textContent = [fromText(p.from), p.from?.kind === 'document' && p.inherited && p.inherited !== v ? t('ver.inherits', { value: p.inherited }) : '']
          .filter(Boolean).join(' · ') || (vs?.project && !v ? t('ver.noInherited') : '');
      } else if (v === p.inherited && v) hint.textContent = fromText(p.inheritedFrom);
      else hint.textContent = [t('ver.forThisDoc'), p.inherited && v ? t('ver.inherits', { value: p.inherited }) : ''].filter(Boolean).join(' · ');
    };
    input.oninput = update;
    update();
    return () => (p && p.editable ? input.value.trim() : undefined);
  }

  async function openSave() {
    if (!(await ensureSaved())) return;
    const dlg = $('#ver-save-dialog');
    $('#ver-save-version').textContent = vs?.proposed?.minor || '0.1';
    $('#ver-save-note').value = '';
    $('#ver-save-error').textContent = '';
    $('#ver-save-git').hidden = !gitOn();
    const owner = personField($('#ver-save-owner'), $('#ver-save-owner-from'), vs?.people?.owner);
    const approver = personField($('#ver-save-approver'), $('#ver-save-approver-from'), vs?.people?.approver);
    dlg.onclose = async () => {
      if (dlg.returnValue !== 'apply') return;
      if (!(await ensureSaved())) return;
      const r = await api.verSave({ note: $('#ver-save-note').value.trim(), owner: owner(), approver: approver() });
      if (r?.error) { fail(r); return; }
      o.status(r.warning || t('ver.saved', { version: r.version }), !!r.warning);
      await refresh();
    };
    dlg.showModal();
    $('#ver-save-note').focus();
  }

  function openApprove() {
    const dlg = $('#ver-approve-dialog');
    const form = $('#ver-approve-form');
    const owner = personField($('#ver-approve-owner'), $('#ver-approve-owner-from'), vs?.people?.owner);
    personField($('#ver-approver'), $('#ver-approver-from'), vs?.people?.approver, vs?.proposed?.approver || '');
    $('#ver-approve-version').value = vs?.proposed?.version || '1.0';
    $('#ver-approve-note').value = '';
    $('#ver-approve-error').textContent = '';
    $('#ver-approve-git').hidden = !gitOn();
    form.onsubmit = async (e) => {
      if (e.submitter?.value !== 'apply') return;
      e.preventDefault();
      const r = await api.verTransition({
        to: 'approved', approver: $('#ver-approver').value.trim(), owner: owner(),
        version: $('#ver-approve-version').value.trim(), note: $('#ver-approve-note').value.trim(),
      });
      if (r?.error) {
        if (r.code === 'SHADOWED') { dlg.close('done'); fail(r); return; }
        $('#ver-approve-error').textContent = r.error;
        (r.field === 'approver' ? $('#ver-approver') : $('#ver-approve-version')).focus();
        return;
      }
      dlg.close('done');
      o.status(r.warning || t('ver.approved', { version: r.version }), !!r.warning);
      await refresh();
    };
    dlg.showModal();
    ($('#ver-approver').value ? $('#ver-approve-version') : $('#ver-approver')).focus();
  }

  /** Asks the user to trust the project's git repository; true when trusted. */
  async function trust() {
    const r = await api.verTrust();
    if (!r?.trusted) return false;
    if (r.state) { vs = r.state; render(); } else await refresh();
    return true;
  }

  function fail(r) {
    if (r.code === 'SHADOWED') { refresh(); o.status(t('ver.shadowed'), true); return; }
    o.status(r.error, true);
  }

  async function compareLatest() {
    if (!vs?.version) return;
    if (!vs.canCompare && !(gitAsk() && (await trust()))) return;
    await openHistory();
    showDiff(vs.version);
  }

  async function openHistory() {
    if (!vs) return;
    const dlg = $('#ver-history-dialog');
    const list = $('#ver-history-list');
    const nog = $('#ver-history-nogit');
    nog.hidden = gitOn();
    nog.textContent = gitAsk() ? t('ver.untrustedNotice') : t('ver.noGitNotice');
    if (gitAsk()) {
      const b = smallBtn(t('ver.useGit'), false, async () => { if (await trust()) openHistory(); });
      nog.append(' ', b);
    }
    $('#ver-diff').hidden = true;
    list.innerHTML = '';
    const rows = vs.history || [];                      // newest first
    const canCmp = new Map((vs.versions || []).map((v) => [v.version, !!v.canCompare]));
    if (!rows.length) list.innerHTML = `<p class="ver-empty">${esc(t('ver.noHistory'))}</p>`;
    else {
      const tbl = document.createElement('table');
      tbl.className = 'ver-table';
      tbl.innerHTML = `<thead><tr><th>${esc(t('rev.version'))}</th><th>${esc(t('ver.date'))}</th><th>${esc(t('rev.status'))}</th>`
        + `<th>${esc(t('ver.who'))}</th><th>${esc(t('ver.note'))}</th><th></th></tr></thead>`;
      const body = document.createElement('tbody');
      for (const h of rows) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td class="v">${esc(h.version || '')}</td><td>${esc(h.date || '')}</td>`
          + `<td><span class="ver-chip st-${esc(chipKey(h.status))}">${esc(STATUSES.includes(h.status) ? t(`ver.st.${h.status}`) : (h.status || ''))}</span></td>`
          + `<td>${esc(h.approver || h.owner || '')}</td><td class="note">${esc(h.note || '')}</td><td class="acts"></td>`;
        const acts = tr.querySelector('.acts');
        const canGit = !!(h.version && canCmp.get(h.version));
        // a version opens read only in its own window; restoring is done from there (or from the project's history page)
        const r = smallBtn(t('ver.view'), !canGit, async () => {
          const res = await api.verView(h.version);
          if (res?.error) { fail(res); return; }
          dlg.close();
        });
        const c = smallBtn(t('ver.compareShort'), !canGit, () => showDiff(h.version));
        if (!canGit) { c.title = t('ver.needGit'); r.title = t('ver.needGit'); }
        acts.append(r, c);
        body.append(tr);
      }
      tbl.append(body);
      list.append(tbl);
    }
    if (!dlg.open) dlg.showModal();
  }

  async function showDiff(version) {
    const r = await api.verDiff(version);
    if (!r || r.error) { o.status(r?.error || t('ver.needGit'), true); return; }
    const cur = o.isDirty() && o.content ? o.content() : r.cur;
    renderDiff({ box: $('#ver-diff'), title: $('#ver-diff-title'), body: $('#ver-diff-body'), t, old: r.old, cur, version });
  }

  return { refresh, onEdit, render, isWorking };
}

/** Shows the changes from `old` to `cur` in the diff box: changed lines, three lines of context around them. */
export function renderDiff({ box, title, body, t, old, cur, version }) {
  const rows = lineDiff(old, cur);
  const changed = rows.filter((x) => x.op !== ' ').length;
  title.textContent = changed ? t('ver.diffTitle', { version }) : t('ver.diffNone', { version });
  body.innerHTML = '';
  const keep = new Array(rows.length).fill(false);
  rows.forEach((x, i) => { if (x.op !== ' ') for (let k = Math.max(0, i - 3); k <= Math.min(rows.length - 1, i + 3); k++) keep[k] = true; });
  let gap = false;
  rows.forEach((x, i) => {
    if (!keep[i]) { if (!gap) { body.append(line('…', 'gap')); gap = true; } return; }
    gap = false;
    body.append(line(`${x.op} ${x.text}`, x.op === '+' ? 'add' : x.op === '-' ? 'del' : ''));
  });
  box.hidden = false;
  box.scrollIntoView({ block: 'nearest' });
}

function line(text, cls) {
  const d = document.createElement('div');
  d.className = `dl ${cls}`;
  d.textContent = text;
  return d;
}

function smallBtn(label, disabled, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ver-small';
  b.textContent = label;
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

const chipKey = (st) => (STATUSES.includes(st) ? st : 'obsolete');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
