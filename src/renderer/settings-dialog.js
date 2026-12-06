// General settings dialog, shared by the document and the project windows. Every change is saved
// at once through `setSettings` (the main process broadcasts the new settings to all windows).
import { LANGUAGES } from '../shared/i18n.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function build(t) {
  const dlg = document.createElement('dialog');
  dlg.id = 'settings-dialog';
  const row = (key, control) => `<label for="s-${key}">${esc(t(`set.${key}`))}</label>${control}`;
  const check = (key) => row(key, `<input type="checkbox" class="switch" id="s-${key}" name="${key}">`);
  const opts = (list) => list.map(([v, k]) => `<option value="${v}">${esc(t(k))}</option>`).join('');
  dlg.innerHTML = `
    <form method="dialog" id="settings-form">
      <h2>${esc(t('set.title'))}</h2>
      <div class="grid">
        ${row('language', '<select id="s-language" name="language"></select>')}
        ${row('theme', `<select id="s-theme" name="theme">${opts([['system', 'set.auto'], ['light', 'set.light'], ['dark', 'set.dark']])}</select>`)}
        ${check('autosave')}
        ${row('autosaveDelay', '<input type="number" min="1" max="60" id="s-autosaveDelay" name="autosaveDelay">')}
        <span></span><small>${esc(t('set.autosaveHint'))}</small>
        ${row('fontSize', '<input type="number" min="9" max="32" id="s-fontSize" name="fontSize">')}
        ${check('lineNumbers')}
        ${check('wrap')}
        ${check('syncScroll')}
        ${row('defaultTemplate', '<select id="s-defaultTemplate" name="defaultTemplate"></select>')}
        ${row('exportTemplate', '<select id="s-exportTemplate" name="exportTemplate"></select>')}
        <span></span><small>${esc(t('set.templatesHint'))}</small>
        ${row('afterExport', `<select id="s-afterExport" name="afterExport">${opts([['preview', 'set.afterPreview'], ['system', 'set.afterSystem'], ['none', 'set.afterNone']])}</select>`)}
      </div>
      <p><small>${esc(t('set.restart'))}</small></p>
      <div class="actions"><button value="close" class="primary">${esc(t('set.close'))}</button></div>
    </form>`;
  document.body.append(dlg);
  return dlg;
}

/**
 * @param {{t: Function, settings: object, templates: Array<{id, name}>, setSettings: (patch) => Promise}} o
 */
export function openSettingsDialog({ t, settings, templates, setSettings }) {
  const dlg = document.getElementById('settings-dialog') || build(t);
  const form = dlg.querySelector('form');
  const lang = form.querySelector('#s-language');
  lang.replaceChildren(new Option(t('set.auto'), 'auto'), ...LANGUAGES.map(([code, name]) => new Option(name, code)));
  for (const sel of form.querySelectorAll('#s-defaultTemplate, #s-exportTemplate')) {
    sel.replaceChildren(...templates.map((tp) => new Option(tp.name, tp.id)));
  }
  for (const el of form.elements) {
    if (!el.name || !(el.name in settings)) continue;
    if (el.type === 'checkbox') el.checked = !!settings[el.name];
    else el.value = settings[el.name];
  }
  form.onchange = (e) => {
    const el = e.target;
    const v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
    setSettings({ [el.name]: v });
  };
  dlg.showModal();
}
