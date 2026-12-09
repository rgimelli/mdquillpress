// Bridge between a document window and the main process (contextIsolation + sandbox).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const on = (channel) => (fn) => {
  const h = (_e, ...args) => fn(...args);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('qp', {
  init: () => ipcRenderer.invoke('doc:init'),
  save: (content, saveAs = false) => ipcRenderer.invoke('doc:save', { content, saveAs }),
  setState: (dirty, content) => ipcRenderer.send('doc:state', { dirty, content }),
  closeNow: () => ipcRenderer.send('doc:close-now'),
  newDoc: () => ipcRenderer.send('doc:new'),
  openDialog: () => ipcRenderer.send('doc:open-dialog'),
  openPath: (p) => ipcRenderer.send('doc:open-path', p),
  openExternal: (url) => ipcRenderer.send('app:open-external', url),
  reveal: () => ipcRenderer.send('app:reveal'),
  copyText: (text) => ipcRenderer.send('app:copy-text', text),
  reload: () => ipcRenderer.send('app:reload'),
  manageTemplates: (id) => ipcRenderer.send('app:manage-templates', id),
  exportPdf: (content, templateId, preview) => ipcRenderer.invoke('doc:export', { content, templateId, preview }),
  pickImage: () => ipcRenderer.invoke('doc:pick-image'),
  savePastedImage: (bytes, type) => ipcRenderer.invoke('doc:save-pasted-image', bytes, type),
  relativePath: (abs) => ipcRenderer.invoke('doc:relative-path', abs),
  pathForFile: (file) => webUtils.getPathForFile(file),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  rename: (name) => ipcRenderer.invoke('doc:rename', name),
  move: () => ipcRenderer.invoke('doc:move'),
  showProject: () => ipcRenderer.send('doc:show-project'),
  metaContext: () => ipcRenderer.invoke('doc:meta-context'),
  saveMeta: (values) => ipcRenderer.invoke('doc:meta-save', values),
  listTemplates: () => ipcRenderer.invoke('templates:list'),
  loadTemplate: (id) => ipcRenderer.invoke('templates:load', id),
  docTemplates: () => ipcRenderer.invoke('dtpl:list'),
  docTemplateContext: (folder) => ipcRenderer.invoke('dtpl:context', folder),
  createFromTemplate: (id, values, folder) => ipcRenderer.invoke('dtpl:create', id, values, folder),
  saveAsTemplateContext: () => ipcRenderer.invoke('dtpl:save-context'),
  saveAsTemplate: (data) => ipcRenderer.invoke('dtpl:save-as', data),
  copyTemplateToProject: (id) => ipcRenderer.invoke('templates:copy-to-project', id),
  verState: () => ipcRenderer.invoke('ver:state'),
  verSave: (o = {}) => ipcRenderer.invoke('ver:save', o),
  verTransition: (o = {}) => ipcRenderer.invoke('ver:transition', o),
  verDiff: (version) => ipcRenderer.invoke('ver:diff', version),
  verTrust: () => ipcRenderer.invoke('ver:trust'),
  verView: (version) => ipcRenderer.invoke('ver:view', version),
  // a window showing a version read only
  viewStep: (version) => ipcRenderer.invoke('view:step', version),
  viewDiff: () => ipcRenderer.invoke('view:diff'),
  viewPrint: () => ipcRenderer.invoke('view:print'),
  viewRestore: () => ipcRenderer.invoke('view:restore'),
  viewOpenCurrent: () => ipcRenderer.invoke('view:open-current'),
  onViewLoad: on('view:load'),
  onVerChanged: on('ver:changed'),
  onLoad: on('doc:load'),
  onProject: on('doc:project'),
  onGoto: on('doc:goto'),
  onSaveAndClose: on('doc:save-and-close'),
  onMenu: on('menu'),
  onSettings: on('settings:changed'),
  onTemplates: on('templates:changed'),
  // the start of the window's top bar (renderer/topnav.js), when the view is in a window with the shell
  nav: {
    get: () => ipcRenderer.invoke('nav:get'),
    onState: (fn) => ipcRenderer.on('nav:state', (_e, s) => fn(s)),
    chooseProject: () => ipcRenderer.send('shell:projects'),
    mode: (m) => ipcRenderer.send('shell:mode', m),
  },
});
