// SwitchDeck desktop shell. The engine (vMix/OBS + Stream Deck + panel server) runs in
// the main process; the window is the same touch panel that tablets open over the LAN.
import { app, BrowserWindow, Menu, shell, dialog, nativeTheme, powerSaveBlocker } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Core } from '../src/core.js';
import { startServer, lanAddresses } from '../src/server.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const isMac = process.platform === 'darwin';

// Portable Windows build keeps its config next to the .exe.
const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
if (portableDir) app.setPath('userData', path.join(portableDir, 'SwitchDeck-data'));

if (!app.requestSingleInstanceLock()) app.quit();

let core, srv, win;

async function boot() {
  core = new Core({ configPath: path.join(app.getPath('userData'), 'config.json') });
  core.version = app.getVersion();
  core.start();
  try {
    srv = await startServer(core);
  } catch (e) {
    dialog.showErrorBox('SwitchDeck', `Could not start the panel server on port ${core.config.panel.port}.\n\n${e.message}\n\nChange "panel.port" in Settings or close the other app using it.`);
    app.quit();
    return;
  }
  // A switcher must never be throttled or put to sleep mid-show.
  powerSaveBlocker.start('prevent-app-suspension');
  createWindow();
  buildMenu();
  core.on('config', buildMenu);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 600,
    title: 'SwitchDeck',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0c10' : '#f3f5fd',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 14, y: 16 },
    icon: path.join(here, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.loadURL(`http://127.0.0.1:${srv.port}/?app=1${isMac ? '&mac=1' : ''}`);
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.on('closed', () => { win = null; });
}

function buildMenu() {
  const port = core.config.panel.port;
  const lan = core.config.panel.lan ? lanAddresses(port) : [];
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open Config Folder', click: () => shell.openPath(app.getPath('userData')) },
        { label: 'Open Panel in Browser', click: () => shell.openExternal(`http://127.0.0.1:${port}/`) },
        ...(lan.length ? [{ type: 'separator' }, { label: 'Tablet / LAN panel:', enabled: false }, ...lan.map((u) => ({ label: u, click: () => shell.openExternal(u) }))] : []),
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'toggleDevTools' }],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [{ label: `SwitchDeck ${app.getVersion()}`, enabled: false }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('activate', () => { if (!win && srv) createWindow(); });
app.on('window-all-closed', () => { if (!isMac) app.quit(); });

let quitting = false;
app.on('before-quit', async (e) => {
  if (quitting || !core) return;
  e.preventDefault();
  quitting = true;
  // Give the Stream Decks back their Elgato logo so the hardware isn't left frozen.
  await Promise.race([Promise.all([core.stop(), srv?.close()]), new Promise((r) => setTimeout(r, 1500))]);
  app.quit();
});

app.whenReady().then(boot);
