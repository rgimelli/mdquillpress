// Shell of a window: the project button and the mode switch in the top bar, the column of the open
// documents of the project on the right. The main process sends what to show (shell:state).
import { makeT } from '../shared/i18n.js';

const api = window.qpShell;
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});
const svg = (paths, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICON_FOLDER = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>';
const ICON_FILE = '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>';
const ICON_CHEV = '<path d="m6 9 6 6 6-6"/>';
const ICON_X = '<path d="M6 6l12 12M18 6 6 18"/>';
const isMacKeys = navigator.platform.startsWith('Mac');

let t = makeT('en');
let state = null;
let dragId = null;

function render() {
  const s = state;
  t = makeT(s.lang);
  document.body.classList.toggle('mac', s.platform === 'darwin');
  const pb = $('#sh-project');
  pb.classList.toggle('none', !s.project);
  pb.innerHTML = `${svg(s.project ? ICON_FOLDER : ICON_FILE, 'ico')}<span class="name"></span>${svg(ICON_CHEV, 'chev')}`;
  pb.querySelector('.name').textContent = s.project ? s.project.name : t('shell.noProject');
  pb.title = s.project ? `${s.project.root}\n${t('shell.projectHint')}` : `${t('shell.noProjectHint')}\n${t('shell.projectHint')}`;
  const mp = $('#sh-mode-project');
  mp.textContent = t('shell.modeProject');
  mp.disabled = !s.project;
  mp.title = s.project ? t('shell.showProject') : t('shell.noProjectHint');
  $('#sh-mode-edit').textContent = t('shell.modeEdit');
  $('#sh-open-label').textContent = t('shell.open');
  $('#sh-count').textContent = String(s.items.length);
  $('#sh-new').title = t('shell.new');
  $('#sh-new').setAttribute('aria-label', t('shell.new'));
  $('#sh-openfile').title = t('shell.openFile');
  $('#sh-openfile').setAttribute('aria-label', t('shell.openFile'));
  $('#sh-empty').hidden = s.items.length > 0;
  $('#sh-empty').textContent = t('shell.empty');
  const foot = $('#sh-foot');
  foot.hidden = !s.others.length;
  foot.textContent = t('shell.others', { n: s.others.length });

  const list = $('#sh-docs');
  list.replaceChildren(...s.items.map((it, i) => item(it, i)));
}

function item(it, i) {
  const li = el('li', `sh-doc${it.id === state.active ? ' on' : ''}`);
  li.draggable = true;
  li.dataset.id = it.id;
  li.title = it.path || it.name;
  const l1 = el('div', 'l1');
  if (it.code) l1.append(el('span', 'code', it.code));
  l1.append(el('span', 'name', it.name));
  if (it.dirty) { const d = el('span', 'dot'); d.title = t('shell.unsaved'); l1.append(d); }
  if (i < 9) l1.append(el('span', 'key', `${isMacKeys ? '⌥⌘' : 'Alt+Ctrl+'}${i + 1}`));
  li.append(l1);
  if (it.dir || it.readOnly) {
    const l2 = el('div', 'l2');
    // direction rtl keeps the end of a long folder in view; the bidi mark keeps "~/" in place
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

$('#sh-project').addEventListener('click', () => {
  const r = $('#sh-project').getBoundingClientRect();
  api.chooseProject(Math.round(r.left), Math.round(r.bottom + 4));
});
$('#sh-mode-project').addEventListener('click', () => api.showProject());
$('#sh-new').addEventListener('click', () => api.newDoc());
$('#sh-openfile').addEventListener('click', () => api.open());
// the end of the list takes a dragged document too
$('#sh-docs').addEventListener('dragover', (e) => { if (dragId !== null) e.preventDefault(); });
$('#sh-docs').addEventListener('drop', (e) => {
  if (dragId === null || e.target.closest('.sh-doc')) return;
  e.preventDefault();
  api.move(dragId, state.items.length);
  dragId = null;
});

api.onState((s) => { state = s; render(); });
