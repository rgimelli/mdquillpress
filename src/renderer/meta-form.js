// Metadata form of a project, a folder or a document. Each field shows the level's own value;
// when it is empty, the value it inherits from the levels above and where that comes from.
// Keys of the document group are written "doc.code" here and kept under `doc` in the files.
import { dump, load, FAILSAFE_SCHEMA } from 'js-yaml';
import { fieldGroups, BOOL, NONE_KEYS, noneToggle } from './frontmatter-dialog.js';
import { boolSwitch } from './tristate.js';
import { STATUSES, statusKey } from '../shared/versions.js';

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const get = (obj, key) => (key.startsWith('doc.') ? (isMap(obj?.doc) ? obj.doc[key.slice(4)] : undefined) : obj?.[key]);
const text = (v) => (v === undefined || v === null ? '' : typeof v === 'object' ? dump(v, { lineWidth: -1 }).trimEnd() : String(v));

/** A status as stored: its state key; labels of older files ("Bozza", "Approved") become keys too. */
const statusValue = (v) => {
  const x = text(v).trim();
  return (x && statusKey(x)) || v;
};

/** Field groups of the form, from the most specific to the layout ones. */
export function formGroups(t, { kind, fields = [], lang = 'en' }) {
  const identity = [
    ...(kind === 'doc' ? [['doc.code', 'code']] : []),
    ...(kind === 'doc' ? [['title', 'text'], ['subtitle', 'text']] : []),
    // a state of the workflow, not free text: the four keys, shown in the UI language
    ['doc.status', 'status'],
    ['doc.owner', 'text'], ['doc.approver', 'text'],
  ];
  const extra = fields.map((f) => [f.key, f.type === 'select' ? 'select' : f.type === 'date' ? 'date' : 'text',
    f.type === 'select' ? [['', '—'], ...f.options.map((o) => [o, o])] : null, f.label, !f.inherit && kind !== 'doc']);
  // title and subtitle are in the first group; the first group of the front matter dialog is renamed
  const fm = fieldGroups(t).map(([title, list], i) => [i === 0 ? t('mf.textAndPdf') : title, list.filter(([k]) => !['title', 'subtitle'].includes(k) && (kind === 'doc' || !['date', 'version'].includes(k)))]);
  return [
    [t('mf.identity'), identity],
    ...(extra.length ? [[t('mf.fields'), extra]] : []),
    ...fm,
  ];
}

/**
 * Builds the form in `box`.
 * @param {object} o
 * @param {Function} o.t translations
 * @param {HTMLElement} o.box
 * @param {object} o.ctx editContext from the main process (own, inherited, origins, labels, project, proposal)
 * @param {Array} o.templates [{id, name}]
 * @param {object} [o.locked] keys set by the document's front matter: {key: value}
 * @param {Array} [o.variables] [[key, default]] of the template in use
 * @param {string} [o.lang]
 * @returns {{values: () => object, setError: (key, msg) => void, clearErrors: () => void}}
 */
export function buildMetaForm({ t, box, ctx, templates, locked = {}, variables = [], lang = 'en' }) {
  box.replaceChildren();
  const rows = new Map();
  const known = new Set();
  const originLabel = (src) => {
    if (!src) return '';
    if (src === 'project') return t('mf.fromProject');
    if (src.startsWith('folder:')) return t('mf.fromFolder', { name: ctx.labels[src] || src.slice(7) });
    return src;
  };

  const group = (title) => {
    const fs = document.createElement('fieldset');
    const lg = document.createElement('legend');
    lg.textContent = title;
    fs.append(lg);
    box.append(fs);
    return fs;
  };

  const addRow = (fs, key, kind, options, labelText, notHere) => {
    known.add(key);
    const row = document.createElement('div');
    row.className = 'mf-row';
    const label = document.createElement('label');
    const human = t(`mf.l.${key}`);
    label.textContent = labelText || (human === `mf.l.${key}` ? key : human);
    const hint = t(`fm.k.${key}`);
    label.title = hint === `fm.k.${key}` ? key : `${key} — ${hint}`;
    let own = get(ctx.own, key);
    let inh = get(ctx.inherited, key);
    let lockedValue = key in locked ? locked[key] : undefined;
    if (kind === 'status') {
      // a value that is not a state (a custom status of an older file) stays, as an extra option
      kind = 'select';
      options = [['', '—'], ...STATUSES.map((k) => [k, t(`ver.st.${k}`)])];
      own = statusValue(own);
      inh = statusValue(inh);
      if (lockedValue !== undefined) lockedValue = statusValue(lockedValue);
    }
    const multiline = isMap(own) || isMap(inh);
    let input;
    if (multiline) {
      input = document.createElement('textarea');
      input.rows = Math.min(8, Math.max(2, text(own ?? inh).split('\n').length + 1));
      input.placeholder = text(inh);
    } else if (kind === 'select' || kind === 'template') {
      input = document.createElement('select');
      const opts = kind === 'template' ? [['', '—'], ...templates.map((x) => [x.id, x.name])] : options;
      const inhName = opts.find(([v]) => v !== '' && v === text(inh))?.[1] || text(inh);
      for (const [val, lbl] of opts) input.add(new Option(val === '' && inh !== undefined && text(inh) !== '' ? `— ${inhName}` : lbl, val));
      const cur = text(own);
      if (cur && ![...input.options].some((o) => o.value === cur)) input.add(new Option(cur, cur));
    } else {
      input = document.createElement('input');
      input.type = kind === 'date' ? 'date' : 'text';
      input.placeholder = text(inh);
      if (kind === 'list') {
        const dl = document.createElement('datalist');
        dl.id = `mf-list-${key.replace(/\W/g, '-')}`;
        for (const o of options) dl.append(new Option(o, o));
        row.append(dl);
        input.setAttribute('list', dl.id);
      }
    }
    input.value = text(lockedValue !== undefined ? lockedValue : own);
    // inherited "" (a level above chose none): said in the field
    if (inh === '' && NONE_KEYS.has(key)) input.placeholder = t('mf.none');
    input.id = `mf-${key.replace(/\W/g, '-')}`;
    label.htmlFor = input.id;
    const note = document.createElement('span');
    note.className = 'mf-origin';
    let none = null;   // the "None" box (NONE_KEYS): `key: ""` at this level
    const inherits = inh !== undefined && (text(inh) !== '' || (inh === '' && NONE_KEYS.has(key)));
    if (lockedValue !== undefined) {
      input.disabled = true;
      note.textContent = t('mf.inFrontMatter');
      note.classList.add('locked');
    } else if (notHere) {
      input.disabled = true;
      note.textContent = t('mf.notInherited');
    } else {
      const showOrigin = () => { note.textContent = input.value.trim() === '' && !none?.box.checked && inherits ? originLabel(ctx.origins[key]) : ''; };
      input.addEventListener('input', showOrigin);
      input.addEventListener('change', showOrigin);
      showOrigin();
    }
    const mark = () => input.classList.toggle('set', (input.value.trim() !== '' || !!none?.box.checked) && !(lockedValue !== undefined || notHere));
    input.addEventListener('input', mark);
    input.addEventListener('change', mark);
    mark();
    const cell = document.createElement('div');
    cell.className = 'mf-cell';
    if (!multiline && kind === 'select' && options === BOOL) {
      const inherited = ['true', 'false'].includes(text(inh)) ? text(inh) : '';
      label.htmlFor = `${input.id}-check`;
      cell.append(boolSwitch(input, { t, inherited }));
    } else cell.append(input);
    if (!multiline && kind === 'text' && NONE_KEYS.has(key)) {
      const fixed = lockedValue !== undefined || notHere;
      none = noneToggle(t, input, { checked: fixed ? lockedValue === '' : own === '', disabled: fixed,
                                    onChange: () => { input.dispatchEvent(new Event('change')); } });
      cell.append(none.el);
      input.dispatchEvent(new Event('change'));   // origin and mark, now that the box is known
    }
    if (kind === 'code' && ctx.proposal && !own && lockedValue === undefined) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mf-suggest';
      b.textContent = t('mf.useCode', { code: ctx.proposal });
      b.onclick = () => { input.value = ctx.proposal; input.dispatchEvent(new Event('input')); b.remove(); };
      cell.append(b);
    }
    const err = document.createElement('div');
    err.className = 'mf-error';
    cell.append(err);
    row.append(label, cell, note);
    fs.append(row);
    rows.set(key, { input, multiline, locked: lockedValue !== undefined || notHere, err, none: none?.box });
  };

  for (const [title, list] of formGroups(t, { kind: ctx.kind, fields: ctx.project.fields, lang })) {
    const fs = group(title);
    for (const [key, kind, options, labelText, notHere] of list) addRow(fs, key, kind, options, labelText, notHere);
  }
  const vars = variables.filter(([k]) => !known.has(k));
  if (vars.length) {
    const fs = group(t('mf.variables'));
    for (const [k, def] of vars) {
      addRow(fs, k, 'text', null, k);
      const r = rows.get(k);
      if (!r.input.placeholder) r.input.placeholder = String(def).split('\n')[0];
    }
  }
  const ownKeys = [...Object.keys(ctx.own).filter((k) => k !== 'doc'), ...Object.keys(isMap(ctx.own.doc) ? ctx.own.doc : {}).map((k) => `doc.${k}`)];
  const others = ownKeys.filter((k) => !known.has(k));
  if (others.length) {
    const fs = group(t('fm.other'));
    for (const k of others) addRow(fs, k, 'text', null, k);
  }

  return {
    /** The level's own values: {doc: {...}, ...}; empty fields left out. Throws on invalid YAML. */
    values() {
      const out = {};
      for (const [key, r] of rows) {
        if (r.locked) {
          const own = get(ctx.own, key);           // keep what the level had, even if shown locked
          if (own === undefined) continue;
          if (key.startsWith('doc.')) (out.doc ||= {})[key.slice(4)] = own; else out[key] = own;
          continue;
        }
        if (r.none?.checked) { if (key.startsWith('doc.')) (out.doc ||= {})[key.slice(4)] = ''; else out[key] = ''; continue; }
        const raw = r.input.value;
        if (raw.trim() === '') continue;
        let v = raw.trim();
        if (r.multiline || /\n/.test(raw)) {
          try { v = load(raw, { schema: FAILSAFE_SCHEMA }); }
          catch (e) { throw Object.assign(new Error(`${key}: ${e.message.split('\n')[0]}`), { key }); }
        }
        if (key.startsWith('doc.')) (out.doc ||= {})[key.slice(4)] = v; else out[key] = v;
      }
      return out;
    },
    setError(key, msg) { const r = rows.get(key); if (r) { r.err.textContent = msg; r.input.focus(); } },
    clearErrors() { for (const r of rows.values()) r.err.textContent = ''; },
  };
}
