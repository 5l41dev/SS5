// Desktop app: the same local server (server.js) inside Electron, full screen.
// Data (Steam account, API key, art cache) goes to the app's own user-data folder.
'use strict';
const { app, BrowserWindow, shell, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const { start } = require('./server');

const PORTS = [5577, 5578, 5579, 5580];
let win = null;

// One SS5 at a time: opening it again (or Windows starting it) brings the open one forward.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});

// What Windows runs at sign-in when "Start with Windows" is on.
const autostartCommand = app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`;

async function listen() {
  // A fixed port keeps the page's origin (and so its saved settings) the same each run.
  for (const port of PORTS) {
    try {
      await start({ port, dataDir: app.getPath('userData'), autostartCommand });
      return port;
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
    }
  }
  throw new Error('No free port for the local server.');
}

async function createWindow() {
  // Every build.bat output has its own fresh profile ID. This keeps Steam
  // accounts from the development install out of the compiled app while
  // letting the compiled copy save its own settings after first launch.
  if (app.isPackaged) {
    try {
      const marker = JSON.parse(fs.readFileSync(path.join(path.dirname(process.execPath), 'build-profile.json'), 'utf8'));
      if (/^\d+(?:-\d+){3}$/.test(marker.id || '')) {
        app.setPath('userData', path.join(app.getPath('appData'), 'SS5-build-profiles', marker.id));
      }
    } catch {}
  }
  const port = await listen();
  const origin = `http://127.0.0.1:${port}`;
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1600,
    height: 900,
    fullscreen: true,
    backgroundColor: '#000000',
    icon: path.join(__dirname, 'assets', 'ss5.ico'),
    autoHideMenuBar: true,
    title: 'SS5 - Steam Station 5',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // Steam's sign-in page does not finish inside an app window (it keeps coming back),
  // so it happens in the normal browser, where Steam usually is signed in already.
  // That tab returns to this local server; the window waits and then carries on.
  // Anything else outside SS5 opens in the browser too; steam:// links go to Steam.
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(`${origin}/api/steam/login`)) {
      e.preventDefault();
      shell.openExternal(`${origin}/api/steam/login?via=browser`);
      win.loadURL(`${origin}/?steam=waiting&t=${Date.now()}`);
      return;
    }
    if (url.startsWith(origin)) return;
    e.preventDefault();
    if (/^(https?|steam):/.test(url)) shell.openExternal(url);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|steam):/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
  });
  await win.loadURL(`${origin}/`);
}

app.whenReady().then(createWindow).catch((e) => {
  console.error(e);
  app.quit();
});
app.on('window-all-closed', () => app.quit());
