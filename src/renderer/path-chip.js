// The path of a document or a folder beside its name, in the editor's bar and the project
// window's header: shortened when long (the end stays visible), the whole path on hover, a click
// copies it, the ↗ button shows it in Finder / Explorer.
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

/** `p` with the home folder written as ~ (macOS, Linux, Windows). */
export const tildePath = (p) => String(p || '')
  .replace(/^\/Users\/[^/]+(?=\/|$)/, '~').replace(/^\/home\/[^/]+(?=\/|$)/, '~').replace(/^[A-Za-z]:\\Users\\[^\\]+(?=\\|$)/, '~');

/**
 * @param {{t: Function, copy: (text: string) => Promise|void, reveal: () => void}} o
 * @returns {{el: HTMLElement, set: (full: string|null, shown?: string) => void}}
 *   set: `full` is copied and shown on hover, `shown` (default: `full` with ~) in the bar; null hides it.
 */
export function createPathChip({ t, copy, reveal }) {
  const el = document.createElement('span');
  el.className = 'path-chip';
  el.innerHTML = `<button type="button" class="pc-text"><span></span></button><button type="button" class="pc-reveal">${ARROW}</button>`;
  const text = el.querySelector('.pc-text');
  const label = text.querySelector('span');
  const open = el.querySelector('.pc-reveal');
  open.title = t('path.reveal');
  open.setAttribute('aria-label', t('path.reveal'));
  open.onclick = () => reveal();
  let full = '';
  let shownText = '';
  let timer;
  text.onclick = async () => {
    if (!full) return;
    try { await copy(full); } catch { return; }
    clearTimeout(timer);
    el.classList.add('copied');
    label.textContent = t('path.copied');
    timer = setTimeout(() => { el.classList.remove('copied'); label.textContent = `\u200E${shownText}\u200E`; }, 1200);
  };
  return {
    el,
    set(path, shown) {
      full = path || '';
      el.hidden = !full;
      shownText = shown ?? tildePath(full);
      if (!el.classList.contains('copied')) label.textContent = `\u200E${shownText}\u200E`;
      text.title = full ? `${full}\n${t('path.copyHint')}` : '';
      text.setAttribute('aria-label', full ? `${t('path.copyHint')}: ${full}` : '');
    },
  };
}
