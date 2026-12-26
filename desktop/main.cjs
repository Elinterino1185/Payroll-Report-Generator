const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

const APP_VERSION = app.getVersion() || '1.0.0';
process.env.APP_VERSION = APP_VERSION;

let mainWindow = null;
let serverProcess = null;

function findAvailablePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

function waitForServer(port, timeoutMs = 15000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
          return;
        }
        retry();
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error('Timed out waiting for local Payroll Reports server.'));
        return;
      }
      setTimeout(check, 200);
    };

    check();
  });
}

async function startLocalBackend() {
  const port = await findAvailablePort();
  const isPackaged = app.isPackaged;
  const serverEntry = isPackaged
    ? path.join(__dirname, 'server.mjs')
    : path.resolve(__dirname, '..', 'server.js');
  const distPath = isPackaged
    ? path.join(process.resourcesPath, 'app-dist')
    : path.resolve(__dirname, '..', 'dist');
  const dataDir = path.join(app.getPath('userData'), 'data');

  serverProcess = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      PORT: String(port),
      BIND_HOST: '127.0.0.1',
      DIST_DIR: distPath,
      APP_DATA_DIR: dataDir,
    },
    stdio: 'ignore',
    windowsHide: true,
  });

  await waitForServer(port);
  return port;
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'Payroll Reports Generator',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const isAuthPopup = (() => {
      if (!url || url === 'about:blank') return true;
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:') return false;
        const host = parsed.hostname.toLowerCase();
        if (host === 'accounts.google.com' || host === 'apis.google.com' || host === 'oauth2.googleapis.com') {
          return true;
        }
        if (
          (host.endsWith('.firebaseapp.com') || host.endsWith('.web.app')) &&
          parsed.pathname.startsWith('/__/auth/')
        ) {
          return true;
        }
        return false;
      } catch {
        return false;
      }
    })();

    if (isAuthPopup) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          parent: mainWindow,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }

    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}`);
}

let updateDownloadedVersion = null;

function sendUpdateStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:update-status', payload);
  }
}

if (autoUpdater) {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    sendUpdateStatus({
      status: 'checking',
      message: `Checking new updates releases (current: v${APP_VERSION})...`,
    });
  });

  autoUpdater.on('update-available', (info) => {
    const nextVersion = info?.version || 'latest';
    sendUpdateStatus({
      status: 'available',
      version: nextVersion,
      message: `Update v${nextVersion} found. Downloading in the background...`,
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    const pct = Math.max(0, Math.min(100, Math.round(progress?.percent || 0)));
    sendUpdateStatus({
      status: 'downloading',
      percent: pct,
      message: `Downloading update (${pct}%)...`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    const nextVersion = info?.version || 'latest';
    updateDownloadedVersion = nextVersion;
    sendUpdateStatus({
      status: 'downloaded',
      version: nextVersion,
      downloaded: true,
      message: `Update v${nextVersion} is ready to install. Click Restart & Install Update to apply it now.`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    sendUpdateStatus({
      status: 'not-available',
      version: APP_VERSION,
      message: `You are on the latest desktop version (v${APP_VERSION}).`,
    });
  });

  autoUpdater.on('error', (err) => {
    const raw = err instanceof Error ? err.message : String(err || 'Update check failed.');
    const friendly = /404|releases feed|Cannot find latest\.yml/i.test(raw)
      ? 'No public update release found on GitHub yet. Make sure the GitHub repository is Public and a newer release has finished building.'
      : raw;
    sendUpdateStatus({
      status: 'error',
      message: friendly,
    });
  });
}

ipcMain.handle('app:check-for-updates', async () => {
  if (updateDownloadedVersion) {
    return {
      available: true,
      downloaded: true,
      version: updateDownloadedVersion,
      message: `Update v${updateDownloadedVersion} is already downloaded and ready to install.`,
    };
  }
  const updateConfigPath = path.join(process.resourcesPath || '', 'app-update.yml');
  if (!autoUpdater || !app.isPackaged || !fs.existsSync(updateConfigPath)) {
    return {
      available: false,
      error: true,
      version: APP_VERSION,
      message: `Running standalone desktop v${APP_VERSION}. Automatic desktop updates are not configured in this build — install Setup v1.0.1+ once to enable direct in-app updates.`,
    };
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    const nextVersion = result?.updateInfo?.version;
    if (nextVersion && nextVersion !== APP_VERSION) {
      return {
        available: true,
        downloaded: Boolean(updateDownloadedVersion),
        version: nextVersion,
        message: updateDownloadedVersion
          ? `Update v${nextVersion} is downloaded and ready to install.`
          : `Update v${nextVersion} found and downloading in the background...`,
      };
    }
    return {
      available: false,
      version: APP_VERSION,
      message: `You are on the latest desktop version (v${APP_VERSION}).`,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Unable to check for updates right now.';
    const friendly = /404|releases feed|Cannot find latest\.yml/i.test(raw)
      ? 'No public update release found on GitHub yet. Make sure the GitHub repository is Public and a newer release has finished building.'
      : raw;
    return {
      available: false,
      error: true,
      version: APP_VERSION,
      message: friendly,
    };
  }
});

ipcMain.handle('app:quit-and-install', () => {
  if (autoUpdater) {
    autoUpdater.quitAndInstall();
  }
});

app.whenReady().then(async () => {
  try {
    const port = await startLocalBackend();
    createWindow(port);
  } catch (err) {
    console.error('Desktop startup error:', err);
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      app.relaunch();
    }
  });
});

app.on('before-quit', () => {
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill();
    serverProcess = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
