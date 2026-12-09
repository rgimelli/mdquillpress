// The "⋮" menu of every window: language and theme first (changed at once, for all windows), then
// the window's own less used actions. A page menu, not a native one: same look everywhere, with
// the current choice ticked.
import { LANGUAGES } from '../shared/i18n.js';
import { contentRight } from './topnav.js';

const DOTS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5.5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="18.5" r="1.6"/></svg>';
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/**
 * @param {object} o
 * @param {Function} o.t                 translations
 * @param {HTMLElement} o.host           where the button goes (appended)
 * @param {() => Promise<object>|object} o.getSettings
 * @param {(patch: object) => any} o.setSettings
 * @param {() => Array<{label: string, onClick: Function, disabled?: boolean}|null>} [o.items]
 *   the window's actions, built when the menu opens; null is a separator
 * @returns {{button: HTMLButtonElement, close: Function}}
 */
export function createMoreMenu({ t, host, getSettings, setSettings, items = () => [] }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'more-btn';
  button.title = t('more.title');
  button.setAttribute('aria-label', t('more.title'));
  button.setAttribute('aria-haspopup', 'menu');
  button.innerHTML = DOTS;
  host.append(button);

  let menu = null;
  const close = () => {
    if (!menu) return;
    menu.remove();
    menu = null;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', onKey, true);
  };
  const outside = (e) => { if (menu && !menu.contains(e.target) && !button.contains(e.target)) close(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); button.focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const list = [...menu.querySelectorAll('button:not(:disabled)')];
    const i = list.indexOf(document.activeElement);
    list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
  };

  const entry = (label, onClick, { checked = null, disabled = false } = {}) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', checked === null ? 'menuitem' : 'menuitemradio');
    if (checked !== null) b.setAttribute('aria-checked', String(checked));
    b.disabled = !!disabled;
    b.innerHTML = `<span class="tick">${checked ? TICK : ''}</span><span class="lbl"></span>`;
    b.querySelector('.lbl').textContent = label;
    b.addEventListener('click', () => { close(); onClick(); });
    return b;
  };
  const heading = (text) => Object.assign(document.createElement('div'), { className: 'more-head', textContent: text });
  const sep = () => Object.assign(document.createElement('div'), { className: 'more-sep', role: 'separator' });

  async function open() {
    const s = (await getSettings()) || {};
    menu = document.createElement('div');
    menu.className = 'more-menu';
    menu.setAttribute('role', 'menu');
    menu.append(heading(t('set.language')));
    for (const [code, name] of [['auto', t('set.auto')], ...LANGUAGES]) {
      menu.append(entry(name, () => { if (s.language !== code) setSettings({ language: code }); }, { checked: (s.language || 'auto') === code }));
    }
    menu.append(sep(), heading(t('set.theme')));
    for (const [v, k] of [['system', 'set.auto'], ['light', 'set.light'], ['dark', 'set.dark']]) {
      menu.append(entry(t(k), () => { if (s.theme !== v) setSettings({ theme: v }); }, { checked: (s.theme || 'system') === v }));
    }
    const own = items().filter((x, i, a) => x || (i > 0 && a[i - 1]));   // no separator first or twice
    if (own.length) {
      menu.append(sep());
      for (const it of own) menu.append(it ? entry(it.label, it.onClick, { disabled: it.disabled }) : sep());
    }
    document.body.append(menu);
    const r = button.getBoundingClientRect();
    const w = menu.offsetWidth;
    menu.style.top = `${Math.round(r.bottom + 4)}px`;
    menu.style.left = `${Math.round(Math.max(8, Math.min(r.right - w, contentRight() - w - 8)))}px`;   // not under the column
    menu.style.maxHeight = `${Math.max(160, innerHeight - r.bottom - 16)}px`;
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', onKey, true);
    menu.querySelector('button:not(:disabled)')?.focus();
  }

  button.addEventListener('click', () => (menu ? close() : open()));
  return { button, close };
}
