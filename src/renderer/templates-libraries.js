// Template manager: the shared libraries dialog. A library is a git repository of templates
// (print/<id>, documents/<id>) that a team shares; the server wins on every sync.
const h = (tag, attrs = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e[k] = v;
    else if (v !== false && v !== undefined && v !== null) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.filter(Boolean));
  return e;
};

/** @param {{t, api, onChanged: (info) => void}} o */
export async function openLibraries({ t, api, onChanged }) {
  let info = await api.libraries();
  const dlg = h('dialog', { class: 'lib-dlg' });
  document.body.append(dlg);
  const list = h('div', { class: 'lib-list' });
  const err = h('p', { class: 'fm-error' });
  const url = h('input', { type: 'text', placeholder: 'https://git.example.com/team/templates.git', spellcheck: 'false', class: 'mono' });
  const name = h('input', { type: 'text', placeholder: t('lib.namePh') });
  const who = h('select');
  const addBtn = h('button', { class: 'primary', type: 'button', text: t('lib.add') });
  const syncBtn = h('button', { type: 'button', text: t('lib.syncNow') });
  const since = (iso) => (iso ? new Date(iso).toLocaleString() : '—');
  const errText = (code) => { const k = `lib.err.${code}`; const v = t(k); return v === k ? t('lib.err.FAILED') : v; };

  function render() {
    list.replaceChildren();
    if (!info.libraries.length) list.append(h('p', { class: 'hint', text: t('lib.none') }));
    for (const l of info.libraries) {
      const title = h('input', { type: 'text', value: l.name, class: 'lib-name' });
      title.onchange = async () => { info = await api.renameLibrary(l.id, title.value); onChanged(info); };
      const status = l.error ? h('span', { class: 'lib-bad', text: `⚠ ${errText(l.error)}` })
        : h('span', { class: 'hint', text: `${t('lib.synced', { when: since(l.syncedAt) })}${l.writable === false ? ` · ${t('lib.ro')}` : ''}` });
      list.append(h('div', { class: 'lib-row' }, [
        h('div', { class: 'lib-main' }, [title, h('span', { class: 'mono hint', text: l.url }), status]),
        h('button', { type: 'button', text: t('lib.remove'), onclick: async () => { info = await api.removeLibrary(l.id); onChanged(info); render(); } }),
      ]));
    }
    who.replaceChildren(h('option', { value: '', text: t('lib.noIdentity') }),
      ...info.identities.map((x) => h('option', { value: x.id, text: x.email ? `${x.name} <${x.email}>` : x.name, ...(x.id === info.defaultIdentity ? { selected: true } : {}) })));
    syncBtn.disabled = !info.libraries.length;
  }

  addBtn.onclick = async () => {
    err.textContent = '';
    addBtn.disabled = true;
    addBtn.textContent = t('lib.adding');
    const r = await api.addLibrary({ url: url.value, name: name.value, identity: who.value });
    addBtn.disabled = false;
    addBtn.textContent = t('lib.add');
    if (r?.error) { err.textContent = r.error; return; }
    info = r;
    url.value = name.value = '';
    onChanged(info);
    render();
  };
  syncBtn.onclick = async () => {
    syncBtn.disabled = true;
    syncBtn.classList.add('busy');
    const spin = document.createElement('span');
    spin.className = 'spinner';
    spin.setAttribute('aria-hidden', 'true');
    syncBtn.replaceChildren(spin, t('lib.syncing'));
    try { info = await api.syncLibraries(); } finally {
      syncBtn.classList.remove('busy');
      syncBtn.textContent = t('lib.syncNow');
    }
    onChanged(info);
    render();
  };

  dlg.append(
    h('div', { class: 'tpk-head' }, [h('h2', { text: t('lib.dlgTitle') })]),
    h('div', { class: 'lib-body' }, [
      h('p', { class: 'hint', text: t('lib.intro') }),
      list,
      h('fieldset', {}, [h('legend', { text: t('lib.addTitle') }),
        h('label', { class: 'tpk-field' }, [h('span', { text: t('lib.url') }), url]),
        h('div', { class: 'lib-two' }, [
          h('label', { class: 'tpk-field' }, [h('span', { text: t('lib.name') }), name]),
          h('label', { class: 'tpk-field' }, [h('span', { text: t('lib.identity') }), who]),
        ]),
        h('p', { class: 'hint', text: t('lib.addHint') }), err, addBtn]),
    ]),
    h('div', { class: 'tpk-foot' }, [syncBtn, h('span', { class: 'tpk-grow' }), h('button', { type: 'button', text: t('lib.close'), onclick: () => dlg.close() })]),
  );
  dlg.addEventListener('close', () => dlg.remove());
  render();
  dlg.showModal();
  url.focus();
  return dlg;
}
