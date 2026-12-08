// Bridge between the project selector (an overlay over a window) and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qpSel', {
  onState: (fn) => ipcRenderer.on('sel:state', (_e, state) => fn(state)),
  pick: (kind, key) => ipcRenderer.send('sel:pick', kind, key),
  closeProject: (key) => ipcRenderer.send('sel:close-project', key),
  close: () => ipcRenderer.send('sel:close'),
});
