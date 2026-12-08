// Bridge between the shell of a window (top bar, column of open documents) and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qpShell', {
  onState: (fn) => ipcRenderer.on('shell:state', (_e, state) => fn(state)),
  activate: (id) => ipcRenderer.send('shell:activate', id),
  close: (id) => ipcRenderer.send('shell:close', id),
  move: (id, index) => ipcRenderer.send('shell:move', id, index),
  newDoc: () => ipcRenderer.send('shell:new'),
  open: () => ipcRenderer.send('shell:open'),
  showProject: () => ipcRenderer.send('shell:show-project'),
  chooseProject: (x, y) => ipcRenderer.send('shell:projects', x, y),
});
