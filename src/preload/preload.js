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
  manageTemplates: (id) => ipcRenderer.send('app:manage-templates', id),
  exportPdf: (content, templateId, preview) => ipcRenderer.invoke('doc:export', { content, templateId, preview }),
  pickImage: () => ipcRenderer.invoke('doc:pick-image'),
  relativePath: (abs) => ipcRenderer.invoke('doc:relative-path', abs),
  pathForFile: (file) => webUtils.getPathForFile(file),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  rename: (name) => ipcRenderer.invoke('doc:rename', name),
  move: () => ipcRenderer.invoke('doc:move'),
  listTemplates: () => ipcRenderer.invoke('templates:list'),
  loadTemplate: (id) => ipcRenderer.invoke('templates:load', id),
  onLoad: on('doc:load'),
  onSaveAndClose: on('doc:save-and-close'),
  onMenu: on('menu'),
  onSettings: on('settings:changed'),
  onTemplates: on('templates:changed'),
});
