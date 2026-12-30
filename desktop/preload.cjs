const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  theme: (t) => ipcRenderer.send('theme', t),
  updateState: () => ipcRenderer.invoke('update-state'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  onUpdate: (run) => ipcRenderer.on('update', (e, s) => run(s)),
  savePdf: (id, title) => ipcRenderer.invoke('save-pdf', id, title),
  openFile: (chat, n, folder) => ipcRenderer.invoke('open-file', chat, n, folder),
  settings: (patch) => ipcRenderer.invoke('settings', patch),
  quickSize: (h) => ipcRenderer.send('quick-size', h),
  quickHide: () => ipcRenderer.send('quick-hide'),
  quickOpen: (id) => ipcRenderer.send('quick-open', id),
  onQuick: (run) => ipcRenderer.on('quick', (e, text) => run(text)),
  onOpenChat: (run) => ipcRenderer.on('open-chat', (e, id) => run(id)),
  showBrowser: () => ipcRenderer.send('show-browser'),
  stop: () => ipcRenderer.send('stop'),
});
