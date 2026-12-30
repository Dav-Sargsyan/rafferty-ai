const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  theme: (t) => ipcRenderer.send('theme', t),
  updateState: () => ipcRenderer.invoke('update-state'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  onUpdate: (run) => ipcRenderer.on('update', (e, s) => run(s)),
  savePdf: (id, title) => ipcRenderer.invoke('save-pdf', id, title),
  stop: () => ipcRenderer.send('stop'),
});
