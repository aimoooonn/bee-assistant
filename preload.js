const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  hasApiKey: () => ipcRenderer.invoke('has-api-key'),
  saveApiKey: (k) => ipcRenderer.invoke('save-api-key', k),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragMove: (x, y) => ipcRenderer.send('drag-move', { x, y }),
  dragEnd: () => ipcRenderer.send('drag-end'),
  setPaused: (p) => ipcRenderer.send('set-paused', p),
  analyzeScreen: (mob) => ipcRenderer.invoke('analyze-screen', mob),
  askAssistant: (q, mob) => ipcRenderer.invoke('ask-assistant', q, mob),
  onCursorPos: (cb) => ipcRenderer.on('cursor-pos', (_e, data) => cb(data)),
  onSetActive: (cb) => ipcRenderer.on('set-active', (_e, active) => cb(active)),
  quitApp: () => ipcRenderer.send('quit-app'),
});
