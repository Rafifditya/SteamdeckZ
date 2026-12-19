// HTTP + WebSocket server for the touch panel and settings UI.
import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { listThemes } from './themes.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PANEL_DIR = path.join(here, '..', 'panel');
const FONT_DIR = path.join(here, '..', 'assets', 'fonts');

const isLocal = (req) => {
  const a = req.socket.remoteAddress ?? '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
};

export function lanAddresses(port) {
  return Object.values(os.networkInterfaces()).flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => `http://${n.address}:${port}`);
}

export function startServer(core) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use('/fonts', express.static(FONT_DIR, { maxAge: '7d' }));
  app.use(express.static(PANEL_DIR));

  const canConfigure = (req) => isLocal(req) || core.config.panel?.allowRemoteConfig;
  const guard = (req, res, next) => canConfigure(req) ? next() : res.status(403).json({ error: 'Settings can only be changed on the SteamdeckZ computer (enable "Allow settings from LAN" to change this).' });

  app.get('/api/bootstrap', (req, res) => {
    res.json({
      config: core.publicConfig(),
      themes: listThemes(),
      status: core.status(),
      logs: core.logs.slice(-100),
      canConfigure: canConfigure(req),
      lan: lanAddresses(core.config.panel.port),
      version: core.version,
    });
  });
  app.get('/api/discover', guard, async (_req, res) => {
    try { res.json(await core.backend.discover()); }
    catch (e) { res.status(502).json({ error: e.message }); }
  });
  app.get('/api/config/export', guard, (_req, res) => {
    res.setHeader('Content-Disposition', 'attachment; filename="steamdeckz-config.json"');
    res.json(core.publicConfig());
  });
  app.put('/api/config', guard, (req, res) => {
    const problems = core.saveConfig(req.body);
    if (problems.length) return res.status(422).json({ problems });
    res.json({ ok: true, config: core.publicConfig() });
  });
  app.post('/api/config/reset', guard, (_req, res) => {
    const problems = core.saveConfig(core.defaults());
    res.json({ ok: !problems.length, problems, config: core.publicConfig() });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.sub = { page: core.config.panel.page, size: core.config.panel.size };
    const push = () => {
      if (ws.readyState !== 1) return;
      ws.send(JSON.stringify({ type: 'state', page: ws.sub.page, size: ws.sub.size, grid: core.gridViews(ws.sub.page, ws.sub.size), status: core.status() }));
    };
    ws.push = push;
    push();
    ws.on('message', async (buf) => {
      let m;
      try { m = JSON.parse(buf); } catch { return; }
      if (m.type === 'subscribe') {
        if (core.config.pages[m.page]) ws.sub.page = m.page;
        if (m.size) ws.sub.size = String(m.size);
        push();
      } else if (m.type === 'press') {
        const r = await core.pressAt(ws.sub.page, ws.sub.size, m.row, m.col);
        if (r?.page && core.config.pages[r.page]) { ws.sub.page = r.page; push(); }
        if (r?.error) ws.send(JSON.stringify({ type: 'toast', level: 'error', msg: r.error }));
      } else if (m.type === 'key' && m.key && typeof m.key === 'object') {
        // keyboard shortcuts: only bus + transition actions are accepted from this path
        const k = m.key;
        const ok = (k.pvw && typeof k.pvw === 'string') || (k.pgm && typeof k.pgm === 'string') || ['cut', 'auto'].includes(k.do);
        if (ok) {
          const r = await core.pressDef(k.pvw ? { pvw: k.pvw } : k.pgm ? { pgm: k.pgm } : { do: k.do });
          if (r?.error) ws.send(JSON.stringify({ type: 'toast', level: 'error', msg: r.error }));
        }
      } else if (m.type === 'tbar') {
        core.backend.tbar(Math.max(0, Math.min(1, Number(m.value) || 0))).catch((e) => core.log(`T-bar: ${e.message}`, 'error'));
      }
    });
  });

  const onChange = () => wss.clients.forEach((c) => c.push?.());
  const onLog = (entry) => { const s = JSON.stringify({ type: 'log', entry }); wss.clients.forEach((c) => c.readyState === 1 && c.send(s)); };
  const onConfig = () => { const s = JSON.stringify({ type: 'config', config: core.publicConfig() }); wss.clients.forEach((c) => c.readyState === 1 && c.send(s)); };
  core.on('change', onChange);
  core.on('log', onLog);
  core.on('config', onConfig);

  const host = core.config.panel.lan ? '0.0.0.0' : '127.0.0.1';
  const port = core.config.panel.port;
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      core.log(`Touch panel on http://127.0.0.1:${port}${core.config.panel.lan ? ' and ' + lanAddresses(port).join(', ') : ''}`);
      resolve({ server, port, close: () => new Promise((r) => { wss.close(); server.close(() => r()); }) });
    });
  });
}
