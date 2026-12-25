const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApp', {
  isDesktop: true,
  version: process.env.APP_VERSION || '1.0.0',
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('app:quit-and-install'),
});
