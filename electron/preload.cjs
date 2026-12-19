// Minimal, sandbox-safe bridge: the UI only needs to know it is inside the desktop app.
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('steamdeckz', { desktop: true, platform: process.platform });
