// Bridge for the template manager window.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qpTpl', {
  init: () => ipcRenderer.invoke('tpl:init'),
  read: (id) => ipcRenderer.invoke('tpl:read', id),
  create: (name) => ipcRenderer.invoke('tpl:new', name),
  duplicate: (id, name) => ipcRenderer.invoke('tpl:duplicate', id, name),
  save: (id, manifest, files) => ipcRenderer.invoke('tpl:save', id, manifest, files),
  remove: (id) => ipcRenderer.invoke('tpl:delete', id),
  importFolder: () => ipcRenderer.invoke('tpl:import'),
  setAsset: (id, name, remove) => ipcRenderer.invoke('tpl:set-asset', id, name, remove),
  reveal: (id) => ipcRenderer.send('tpl:reveal', id),
  setDefault: (id, kind) => ipcRenderer.invoke('tpl:set-default', id, kind),
  tryIt: (id) => ipcRenderer.invoke('tpl:try', id),
  onTemplates: (fn) => ipcRenderer.on('templates:changed', (_e, l) => fn(l)),
  onSelect: (fn) => ipcRenderer.on('tpl:select', (_e, id) => fn(id)),
});
