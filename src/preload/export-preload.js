// Bridge for the hidden layout window used by the PDF export.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qpExport', {
  getJob: () => ipcRenderer.invoke('export:get-job'),
  ready: (info) => ipcRenderer.send('export:ready', info),
  error: (msg) => ipcRenderer.send('export:error', String(msg)),
});
