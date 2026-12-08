// Shell of a window: in the top bar the project button (opens the selector), the Project / Edit
// switch and a short notice; on the right the column of the open documents of the workspace shown.
// The main process sends what to show (shell:state).
import { makeT } from '../shared/i18n.js';

const api = window.qpShell;
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});
const svg = (paths, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICON_FOLDER = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>';
const ICON_FILE = '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>';
const ICON_HOME = '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>';
const ICON_CHEV = '<path d="m6 9 6 6 6-6"/>';
const ICON_X = '<path d="M6 6l12 12M18 6 6 18"/>';

let t = makeT('en');
let state = null;
let dragId = null;
let mac = false;

function render() {
  const s = state;
  t = makeT(s.lang);
  mac = s.platform === 'darwin';
  document.documentElement.lang = s.lang;
  document.body.classList.toggle('mac', mac);
  document.body.classList.toggle('compact', !!s.railCollapsed);
  const emptyHome = s.home && !s.items.length;
  const pb = $('#sh-project');
  pb.classList.toggle('none', !s.project);
  pb.innerHTML = `${svg(s.project ? ICON_FOLDER : emptyHome ? ICON_HOME : ICON_FILE, 'ico')}<span class="name"></span>${svg(ICON_CHEV, 'chev')}`;
  pb.querySelector('.name').textContent = s.project ? s.project.name : emptyHome ? 'mdQuillPress' : t('shell.noProject');
  pb.title = `${s.project ? `${s.project.root}\n` : s.home && s.items.length ? `${t('shell.noProjectHint')}\n` : ''}${t('shell.projectHint')} (${mac ? '⌘J' : 'Ctrl+J'})`;
  const mp = $('#sh-mode-project');
  const me = $('#sh-mode-edit');
  mp.textContent = s.project ? t('shell.modeProject') : t('shell.home');
  me.textContent = t('shell.modeEdit');
  me.disabled = !s.items.length;
  mp.classList.toggle('on', s.mode === 'project');
  me.classList.toggle('on', s.mode === 'edit');
  mp.title = me.title = `${mac ? '⇧⌘H' : 'Shift+Ctrl+H'}`;
  const nt = $('#sh-notice');
  nt.hidden = !s.notice;
  nt.textContent = s.notice || '';

  $('#sh-open-label').textContent = t('shell.open');
  $('#sh-count').textContent = String(s.items.length);
  for (const [id, key] of [['#sh-new', 'shell.new'], ['#sh-openfile', 'shell.openFile']]) {
    $(id).title = t(key);
    $(id).setAttribute('aria-label', t(key));
  }
  const rt = $('#sh-rail-toggle');
  rt.title = `${t(s.railCollapsed ? 'shell.expand' : 'shell.collapse')} (${mac ? '⇧⌘D' : 'Shift+Ctrl+D'})`;
  rt.setAttribute('aria-label', rt.title);
  $('#sh-empty').hidden = s.items.length > 0;
  $('#sh-empty').textContent = t('shell.empty');
  const foot = $('#sh-foot');
  foot.hidden = !s.others && !s.unsavedElsewhere;
  foot.replaceChildren();
  if (s.others) {
    foot.append(el('span', '', t('shell.otherProjects', { n: s.others })));
    const b = el('button', '', t('shell.show'));
    b.addEventListener('click', () => api.chooseProject());
    foot.append(b);
  }
  if (s.unsavedElsewhere) foot.append(el('span', 'warn', t('shell.unsavedElsewhere', { n: s.unsavedElsewhere })));

  $('#sh-docs').replaceChildren(...s.items.map((it, i) => item(it, i)));
}

/** Two letters for the compact column: the code, else the name. */
const badgeOf = (it) => (it.code || it.name).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '·';

function item(it, i) {
  const on = it.id === state.active && state.mode === 'edit';
  const li = el('li', `sh-doc${on ? ' on' : ''}${it.asleep ? ' asleep-doc' : ''}`);
  li.draggable = true;
  li.title = it.path || it.name;
  const l1 = el('div', 'l1');
  l1.append(el('span', 'badge', badgeOf(it)));
  if (it.code && !it.name.startsWith(it.code)) l1.append(el('span', 'code', it.code));
  l1.append(el('span', 'name', it.name));
  if (it.dirty) { const d = el('span', 'dot'); d.title = t('shell.unsaved'); l1.append(d); }
  if (i < 9) l1.append(el('span', 'key', `${mac ? '⌃' : 'Alt+'}${i + 1}`));
  li.append(l1);
  if (it.dir || it.readOnly) {
    const l2 = el('div', 'l2');
    // direction rtl keeps the end of a long folder in view; the marks keep "~/" in place
    if (it.dir) l2.append(el('span', 'dir', `‎${it.dir}‎`));
    if (it.readOnly) l2.append(el('span', 'ro', t('shell.readOnly')));
    li.append(l2);
  }
  const x = el('button', 'sh-icon x');
  x.innerHTML = svg(ICON_X);
  x.title = t('shell.close');
  x.setAttribute('aria-label', `${t('shell.close')} ${it.name}`);
  x.addEventListener('click', (e) => { e.stopPropagation(); api.close(it.id); });
  li.append(x);
  li.addEventListener('click', () => api.activate(it.id));
  li.addEventListener('auxclick', (e) => { if (e.button === 1) api.close(it.id); });
  li.addEventListener('contextmenu', (e) => { e.preventDefault(); api.itemMenu(it.id); });
  li.addEventListener('dragstart', (e) => { dragId = it.id; e.dataTransfer.effectAllowed = 'move'; });
  li.addEventListener('dragover', (e) => { if (dragId === null) return; e.preventDefault(); li.classList.add('drop-before'); });
  li.addEventListener('dragleave', () => li.classList.remove('drop-before'));
  li.addEventListener('drop', (e) => {
    e.preventDefault();
    li.classList.remove('drop-before');
    if (dragId !== null && dragId !== it.id) {
      const from = state.items.findIndex((x2) => x2.id === dragId);
      api.move(dragId, from < i ? i - 1 : i);
    }
    dragId = null;
  });
  li.addEventListener('dragend', () => { dragId = null; });
  return li;
}

$('#sh-project').addEventListener('click', () => api.chooseProject());
$('#sh-mode-project').addEventListener('click', () => api.mode('project'));
$('#sh-mode-edit').addEventListener('click', () => api.mode('edit'));
$('#sh-new').addEventListener('click', () => api.newDoc());
$('#sh-openfile').addEventListener('click', () => api.open());
$('#sh-rail-toggle').addEventListener('click', () => api.toggleRail());
// the end of the list takes a dragged document too
$('#sh-docs').addEventListener('dragover', (e) => { if (dragId !== null) e.preventDefault(); });
$('#sh-docs').addEventListener('drop', (e) => {
  if (dragId === null || e.target.closest('.sh-doc')) return;
  e.preventDefault();
  api.move(dragId, state.items.length);
  dragId = null;
});

api.onState((s) => { state = s; render(); });
