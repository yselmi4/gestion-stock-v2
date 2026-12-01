/**
 * preload.js — Secure contextBridge
 * Exposes only the safe APIs the renderer needs.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Window controls
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  maximizeWindow: () => ipcRenderer.send('window-maximize'),
  closeWindow:    () => ipcRenderer.send('window-close'),

  // File exports (handled safely in main process)
  exportJSON:  (data) => ipcRenderer.invoke('export-json', data),
  exportExcel: (data) => ipcRenderer.invoke('export-excel', data),
});
