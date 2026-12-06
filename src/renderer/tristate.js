// A true/false setting shown as a checkbox. The value stays in a hidden <select> ('' | 'true' |
// 'false'), so the forms read, write and disable it like any other field. An empty value means
// "not set here": the box shows the inherited value dimmed (or a dash when it is not known) and
// the reset button disappears. Clicking the box sets the value explicitly; reset clears it.

/**
 * @param {HTMLSelectElement} select the field, with options '', 'true', 'false'
 * @param {{t: Function, inherited?: string}} o inherited: 'true' | 'false' | '' (unknown)
 * @returns {HTMLElement} the control that replaces the select in the form
 */
export function boolSwitch(select, { t, inherited = '' } = {}) {
  const box = document.createElement('span');
  box.className = 'tri';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.id = `${select.id}-check`;
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'tri-reset';
  reset.textContent = '↺';
  reset.title = t('tri.reset');
  const state = document.createElement('span');
  state.className = 'tri-state';
  select.hidden = true;
  box.append(cb, state, reset, select);

  const render = () => {
    const v = select.value;
    const shown = v || inherited;
    cb.indeterminate = !shown;
    cb.checked = shown === 'true';
    box.classList.toggle('inherit', !v);
    cb.disabled = select.disabled;
    reset.hidden = !v || select.disabled;
    state.textContent = !v ? (inherited ? t('tri.inherited', { value: t(inherited === 'true' ? 'tri.on' : 'tri.off') }) : t('tri.unset'))
      : t(v === 'true' ? 'tri.on' : 'tri.off');
  };
  const set = (v) => {
    select.value = v;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    render();
  };
  cb.addEventListener('change', () => set(cb.checked ? 'true' : 'false'));
  reset.addEventListener('click', () => set(''));
  select.addEventListener('change', render);
  new MutationObserver(render).observe(select, { attributes: true, attributeFilter: ['disabled'] });
  render();
  queueMicrotask(render);   // the form may set the value or lock the field right after
  return box;
}
