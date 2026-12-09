// The start of the window's top bar: the project button (opens the selector) and the Project / Edit
// switch, plus a short notice. Drawn by the shell and, over it, by the document or page shown, whose
// own bar is the rest of the top bar. `nav` is what the main process sends (navState in main.js).
import { makeT } from '../shared/i18n.js';

const svg = (paths, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICON_FOLDER = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>';
const ICON_FILE = '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>';
const ICON_HOME = '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>';
const ICON_CHEV = '<path d="m6 9 6 6 6-6"/>';

/** Builds the controls; `api` has chooseProject() and mode(m). Returns { el, set(nav) }. */
export function createTopNav(api) {
  const el = document.createElement('div');
  el.className = 'topnav';
  el.innerHTML = '<button class="tn-project"></button><nav class="tn-mode"><button data-m="project"></button><button data-m="edit"></button></nav>'
    + '<span class="tn-notice" hidden></span>';
  const pb = el.querySelector('.tn-project');
  const [mp, me] = el.querySelectorAll('.tn-mode button');
  const nt = el.querySelector('.tn-notice');
  pb.addEventListener('click', () => api.chooseProject());
  mp.addEventListener('click', () => { if (!mp.classList.contains('on')) api.mode('project'); });
  me.addEventListener('click', () => { if (!me.classList.contains('on')) api.mode('edit'); });
  function set(s) {
    if (!s) return;
    const t = makeT(s.lang);
    const mac = s.platform === 'darwin';
    const emptyHome = s.home && !s.count;
    pb.classList.toggle('none', !s.project);
    pb.innerHTML = `${svg(s.project ? ICON_FOLDER : emptyHome ? ICON_HOME : ICON_FILE, 'ico')}<span class="name"></span>${svg(ICON_CHEV, 'chev')}`;
    pb.querySelector('.name').textContent = s.project ? s.project.name : emptyHome ? 'mdQuillPress' : t('shell.noProject');
    pb.title = `${s.project ? `${s.project.root}\n` : s.home && s.count ? `${t('shell.noProjectHint')}\n` : ''}${t('shell.projectHint')} (${mac ? '⌘J' : 'Ctrl+J'})`;
    mp.textContent = s.project ? t('shell.modeProject') : t('shell.home');
    me.textContent = t('shell.modeEdit');
    me.disabled = !s.count;
    mp.classList.toggle('on', s.mode === 'project');
    me.classList.toggle('on', s.mode === 'edit');
    mp.title = me.title = mac ? '⇧⌘H' : 'Shift+Ctrl+H';
    nt.hidden = !s.notice;
    nt.textContent = s.notice || '';
  }
  return { el, set };
}

/** In a window with the shell (main/hosts.js) the view's bar is the top bar: the project and the mode come first. */
export async function mountTopNav(bar, navApi) {
  const nav = createTopNav(navApi);
  const sep = document.createElement('span');
  sep.className = 'tn-sep';
  bar.prepend(nav.el, sep);
  // the bar reaches the window's right edge; below it the column of open documents covers --rail px
  const apply = (s) => {
    if (!s) return;
    document.documentElement.style.setProperty('--rail', `${s.rail || 0}px`);
    nav.set(s);
  };
  navApi.onState(apply);
  apply(await navApi.get());
}

/** Where the view's content ends on the right: before the column of open documents, if any (menus stay within it). */
export function contentRight() {
  return innerWidth - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rail')) || 0);
}
