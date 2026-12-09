// Bridge between the user guide window (Help › User Guide) and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qpHelp', {
  get: () => ipcRenderer.invoke('help:get'),
  onShow: (fn) => ipcRenderer.on('help:show', (_e, id) => fn(id)),
});
