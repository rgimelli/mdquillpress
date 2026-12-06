// The confirmation of a restore, shared by the window that shows a version and the project's
// page History and sharing. A restore deletes what came after the version (main/versions.js), so
// the dialog lists it and asks to type the version number.
import { nextMinor, nextMajor, statusKey } from '../shared/versions.js';

/**
 * @param {object} o
 * @param {Function} o.t              translations
 * @param {string} o.name             the document (code or file name)
 * @param {string} o.version          the version to restore
 * @param {string} o.status           its status key
 * @param {{version, status, date?, note?}[]} o.later  the versions after it, newest first
 * @param {boolean} [o.shared]        the project has a shared repository
 * @param {(…) => Promise<{error?}>} o.run   does the restore; an error stays in the dialog
 * @returns {Promise<object|null>} what run() returned, null when cancelled
 */
export function confirmRestore({ t, name, version, status, later, shared = false, run }) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const st = (s) => { const k = statusKey(String(s || '')); return k ? t(`ver.st.${k}`) : String(s || ''); };
  const dlg = el('dialog', 'rst-dialog');
  const form = el('form');
  form.method = 'dialog';
  form.append(el('h2', '', t('rst.title', { name, version })), el('p', 'rst-lead', t('rst.lead', { version })));

  const gone = el('div', 'rst-gone');
  gone.append(el('div', 'rst-gone-h', t('rst.gone')));
  for (const v of later) {
    const row = el('div', 'rst-row');
    row.append(el('span', 'rst-v', v.version), el('span', `rst-chip st-${statusKey(String(v.status || '')) || 'obsolete'}`, st(v.status)),
      el('span', 'rst-note', [v.note, v.date].filter(Boolean).join(' · ')));
    gone.append(row);
  }
  const unv = el('div', 'rst-row');
  unv.append(el('span', 'rst-v', '—'), el('span', 'rst-note', t('rst.unversioned')));
  gone.append(unv);
  form.append(gone);

  const after = el('div', 'rst-after');
  after.append(el('strong', '', t('rst.after')),
    el('span', '', t('rst.afterText', { version, status: st(status), minor: nextMinor(version), major: nextMajor(version) })));
  if (later.some((v) => statusKey(String(v.status || '')) === 'approved')) after.append(el('span', 'rst-sub', t('rst.approvedPdf')));
  if (shared) after.append(el('span', 'rst-sub', t('rst.shared')));
  form.append(after);

  const label = el('label', 'rst-type', t('rst.type', { version }));
  const input = el('input');
  input.spellcheck = false;
  input.autocomplete = 'off';
  label.append(input);
  const err = el('p', 'rst-error');
  const cancel = el('button', '', t('dlg.cancel'));
  cancel.value = 'cancel';
  cancel.type = 'button';
  const ok = el('button', 'danger', later.length ? t('rst.do', { list: later.map((v) => v.version).reverse().join(', '), version }) : t('rst.doOnly', { version }));
  ok.type = 'submit';
  ok.disabled = true;
  const actions = el('div', 'actions');
  actions.append(cancel, ok);
  form.append(label, err, actions);
  dlg.append(form);
  document.body.append(dlg);

  return new Promise((resolve) => {
    let result = null;
    input.addEventListener('input', () => { ok.disabled = input.value.trim() !== version; });
    cancel.addEventListener('click', () => dlg.close());
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (input.value.trim() !== version) return;
      ok.disabled = cancel.disabled = true;
      err.textContent = '';
      const r = await run();
      ok.disabled = cancel.disabled = false;
      if (r?.error) { err.textContent = r.error; return; }
      result = r;
      dlg.close();
    });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    dlg.showModal();
    input.focus();
  });
}
