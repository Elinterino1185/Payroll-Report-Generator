const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApp', {
  isDesktop: true,
  version: process.env.APP_VERSION || '1.0.2',
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('app:download-update'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('app:quit-and-install'),
  getLicenseStatus: () => ipcRenderer.invoke('license:status'),
  activateLicense: (payload) => ipcRenderer.invoke('license:activate', payload),
  signInWithGoogleDesktop: (options) => ipcRenderer.invoke('auth:google-sign-in', options),
  onUpdateStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('app:update-status', handler);
    return () => ipcRenderer.removeListener('app:update-status', handler);
  },
  onToggleMotherConsole: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = () => callback();
    ipcRenderer.on('app:toggle-mother-console', handler);
    return () => ipcRenderer.removeListener('app:toggle-mother-console', handler);
  },
});
