// Template manager, Documents tab: the editor of one document template (template.yml + template.md).
import { load, dump, FAILSAFE_SCHEMA } from 'js-yaml';
import { creationContext, composeNames } from '../shared/doc-template.js';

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

/**
 * @param {{t, lang, box: HTMLElement, api, getProject: () => ({name}|null), getList: () => object[],
 *   onChanged: (selectId?) => void, scopeLabel: (s) => string}} o
 */
export function createDocEditor({ t, lang, box, api, getProject, getList, onChanged, scopeLabel, readOnly = (e) => e?.builtIn }) {
  let cur = null;   // {id, scope, builtIn, manifest, text, variants}

  async function show(id) {
    box.replaceChildren();
    if (!id) { box.append(h('p', { class: 'notice', text: t('dtm.empty') })); cur = null; return; }
    cur = await api.docRead(id);
    if (!cur) return;
    render();
  }

  function render() {
    const m = cur.manifest;
    const entry = getList().find((x) => x.id === cur.id);
    const ro = readOnly(entry || cur);
    const project = getProject();
    box.replaceChildren();

    const saveBtn = h('button', { class: 'primary', text: t('tpl.save'), disabled: ro, onclick: save });
    const head = h('div', { class: 'tm-head' }, [
      h('h2', { text: m.name }),
      entry ? h('span', { class: `tpk-badge s-${entry.scope}`, text: entry.libraryName ? `${scopeLabel(entry.scope)} · ${entry.libraryName}` : scopeLabel(entry.scope) }) : null,
      h('span', { class: 'spacer' }),
      h('button', { text: t('tpl.duplicate'), onclick: duplicate }),
      project && entry?.scope !== 'project' ? h('button', { text: t('tpl.copyToProject'), title: t('dtm.copyHint'), onclick: copyToProject }) : null,
      h('button', { text: t('tpl.export'), onclick: () => api.exportKind('documents', cur.id) }),
      h('button', { text: t('tpl.reveal'), onclick: () => api.revealKind('documents', cur.id) }),
      h('button', { text: t('tpl.delete'), disabled: ro, onclick: remove }),
      saveBtn,
    ]);
    box.append(head);
    if (ro) box.append(h('p', { class: 'notice', text: t(cur.builtIn ? 'dtm.readonly' : 'lib.roNote') }));
    else if (entry?.scope === 'library') box.append(h('p', { class: 'notice', text: t('lib.note', { name: entry.libraryName }) }));
    else if (entry?.scope === 'project') box.append(h('p', { class: 'notice', text: t('dtm.projectNote') }));

    const input = (key, value, attrs = {}) => h('input', { type: 'text', value: value ?? '', disabled: ro, 'data-k': key, spellcheck: 'false', ...attrs });
    const row = (label, ctrl, hint) => h('div', { class: 'row' }, [h('label', { text: label }), hint ? h('div', {}, [ctrl, h('p', { class: 'hint', text: hint })]) : ctrl]);

    const general = h('fieldset', {}, [h('legend', { text: t('tpl.general') })]);
    general.append(row(t('tpl.name'), input('name', m.name)));
    general.append(row(t('tpl.description'), input('description', m.description)));
    box.append(general);

    const names = h('fieldset', {}, [h('legend', { text: t('dtm.names') })]);
    names.append(row(t('sat.titlePattern'), input('title', m.title, { class: 'mono' }), t('dtm.titleHint')));
    names.append(row(t('sat.filePattern'), input('fileName', m.fileName, { class: 'mono', placeholder: '{{code}} {{title}} / {{title}}' }), t('dtm.fileHint')));
    names.append(row(t('dtm.inputLabel'), input('inputLabel', m.inputLabel, { placeholder: t('mf.l.title') })));
    const example = h('p', { class: 'hint dtm-example' });
    names.append(row('', example));
    box.append(names);

    const fieldsSet = h('fieldset', {}, [h('legend', { text: t('dtm.fields') }), h('p', { class: 'hint', text: t('dtm.fieldsHint') })]);
    const table = h('div', { class: 'dtm-fields' });
    const addField = (f = { key: '', label: '', required: false }) => {
      const r = h('div', { class: 'dtm-field' }, [
        h('input', { type: 'text', value: f.key, placeholder: t('dtm.key'), disabled: ro, class: 'mono', 'data-f': 'key' }),
        h('input', { type: 'text', value: f.label, placeholder: t('dtm.label'), disabled: ro, 'data-f': 'label' }),
        h('label', { class: 'dtm-req' }, [h('input', { type: 'checkbox', disabled: ro, 'data-f': 'required', ...(f.required ? { checked: true } : {}) }), document.createTextNode(t('dtm.required'))]),
        h('button', { type: 'button', text: '✕', title: t('tpl.delete'), disabled: ro, onclick: () => { r.remove(); updateExample(); } }),
      ]);
      table.append(r);
    };
    for (const f of m.fields) addField(f);
    fieldsSet.append(table, h('button', { type: 'button', text: `+ ${t('dtm.addField')}`, disabled: ro, onclick: () => addField() }));
    box.append(fieldsSet);

    const metaSet = h('fieldset', {}, [h('legend', { text: t('dtm.meta') }), h('p', { class: 'hint', text: t('dtm.metaHint') })]);
    const metaArea = h('textarea', { class: 'mono', rows: '5', disabled: ro, spellcheck: 'false' });
    metaArea.value = Object.keys(m.meta).length ? dump(m.meta, { lineWidth: -1 }) : '';
    const metaTitle = h('input', { type: 'checkbox', disabled: ro, ...(m.metaTitle ? { checked: true } : {}) });
    const metaErr = h('p', { class: 'fm-error' });
    metaSet.append(metaArea, metaErr, h('label', { class: 'dtm-check' }, [metaTitle, document.createTextNode(t('dtm.metaTitle'))]));
    box.append(metaSet);

    const textSet = h('fieldset', {}, [h('legend', { text: t('dtm.content') }), h('p', { class: 'hint', text: t('dtm.contentHint') })]);
    const area = h('textarea', { class: 'mono dtm-text', rows: '16', disabled: ro, spellcheck: 'false' });
    area.value = cur.text;
    textSet.append(area);
    if (cur.variants.length) textSet.append(h('p', { class: 'hint', text: t('dtm.variants', { files: cur.variants.join(', ') }) }));
    box.append(textSet);

    const val = (k) => box.querySelector(`[data-k="${k}"]`).value;
    const fields = () => [...table.querySelectorAll('.dtm-field')].map((r) => ({
      key: r.querySelector('[data-f=key]').value.trim(), label: r.querySelector('[data-f=label]').value.trim(),
      required: r.querySelector('[data-f=required]').checked,
    })).filter((f) => f.key);
    function updateExample() {
      const fl = fields();
      const c = creationContext({ input: t('sat.sample'), fields: Object.fromEntries(fl.map((f) => [f.key, f.label || f.key])), lang,
                                  code: project ? 'XX-001' : '', project: project?.name || '' });
      const { title, fileName } = composeNames({ title: val('title') || '{{input}}', fileName: val('fileName') }, c, { inProject: !!project });
      example.textContent = t('dtm.example', { sample: t('sat.sample'), title: title || '—', file: `${fileName || '—'}.md` });
    }
    box.addEventListener('input', updateExample);
    updateExample();

    async function save() {
      let meta = {};
      metaErr.textContent = '';
      if (metaArea.value.trim()) {
        try {
          meta = load(metaArea.value, { schema: FAILSAFE_SCHEMA });
          if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error(t('dtm.metaMap'));
        } catch (e) { metaErr.textContent = e.message.split('\n')[0]; return; }
      }
      const manifest = { ...m, name: val('name').trim() || m.name, description: val('description').trim(), title: val('title').trim() || '{{input}}',
                         fileName: val('fileName').trim(), inputLabel: val('inputLabel').trim(), fields: fields(), meta, metaTitle: metaTitle.checked };
      await api.docSave(cur.id, manifest, area.value);
      saveBtn.textContent = `✓ ${t('tpl.saved')}`;
      setTimeout(() => { saveBtn.textContent = t('tpl.save'); }, 1500);
      onChanged(cur.id);
    }
  }

  async function duplicate() {
    const entry = getList().find((x) => x.id === cur.id);
    const scope = cur.scope === 'project' ? 'project' : entry?.library && !readOnly(entry) ? `library:${entry.library}` : 'user';
    const id = await api.duplicateKind('documents', cur.id, t('tpl.copyOf', { name: cur.manifest.name }), scope);
    onChanged(id);
  }
  async function copyToProject() { const id = await api.copyKind('documents', cur.id); if (id) onChanged(id); }
  async function remove() { if (await api.docRemove(cur.id)) onChanged(null); }

  return { show, current: () => cur };
}
