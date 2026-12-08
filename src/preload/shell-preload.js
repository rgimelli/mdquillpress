// Bridge between the shell of a window (top bar, column of open documents) and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qpShell', {
  onState: (fn) => ipcRenderer.on('shell:state', (_e, state) => fn(state)),
  activate: (sid) => ipcRenderer.send('shell:activate', sid),
  close: (sid) => ipcRenderer.send('shell:close', sid),
  move: (sid, index) => ipcRenderer.send('shell:move', sid, index),
  itemMenu: (sid) => ipcRenderer.send('shell:item-menu', sid),
  newDoc: () => ipcRenderer.send('shell:new'),
  open: () => ipcRenderer.send('shell:open'),
  mode: (mode) => ipcRenderer.send('shell:mode', mode),
  chooseProject: () => ipcRenderer.send('shell:projects'),
  toggleRail: () => ipcRenderer.send('shell:toggle-rail'),
});
