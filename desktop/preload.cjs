const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApp', {
  isDesktop: true,
  version: process.env.APP_VERSION || '1.0.1',
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('app:quit-and-install'),
  onUpdateStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('app:update-status', handler);
    return () => ipcRenderer.removeListener('app:update-status', handler);
  },
});
