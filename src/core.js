// SteamdeckZ core: config, active backend, surfaces (Stream Decks + touch panels), logging.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VmixBackend } from './backends/vmix.js';
import { ObsBackend } from './backends/obs.js';
import { DeckManager } from './decks.js';
import { keyView, pressKey, pickGrid } from './keys.js';
import { makePalette } from './themes.js';
import { validateConfig } from './validate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONFIG_PATH = path.join(here, '..', 'config.default.json');

export class Core extends EventEmitter {
  constructor({ configPath, hardware = true }) {
    super();
    this.configPath = configPath;
    this.hardware = hardware;
    this.logs = [];
    this.shared = { armed: null };
    this.changeQueued = false;
    this.config = this.loadConfig();
    this.palette = makePalette(this.config.appearance?.theme);
  }

  // ---------- config ----------
  defaults() { return JSON.parse(fs.readFileSync(DEFAULT_CONFIG_PATH, 'utf8')); }

  loadConfig() {
    const defaults = this.defaults();
    if (!fs.existsSync(this.configPath)) {
      fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
      fs.writeFileSync(this.configPath, JSON.stringify(defaults, null, 2));
      this.log(`Created config at ${this.configPath}`);
      return defaults;
    }
    try {
      const user = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
      const merged = { ...defaults, ...user };
      for (const k of ['vmix', 'obs', 'panel', 'appearance']) merged[k] = { ...defaults[k], ...user[k] };
      return merged;
    } catch (e) {
      const bak = `${this.configPath}.broken-${Date.now()}`;
      fs.copyFileSync(this.configPath, bak);
      this.log(`Config was invalid (${e.message}); backed up to ${bak} and using defaults`, 'error');
      return defaults;
    }
  }

  /** Validate, persist and hot-apply a new config. Returns list of problems (empty = saved). */
  saveConfig(next) {
    const problems = validateConfig(next);
    if (problems.length) return problems;
    const prev = this.config;
    // keep secrets the UI never sees
    if (next.obs && next.obs.password === undefined) next.obs.password = prev.obs?.password ?? '';
    const tmp = `${this.configPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    fs.renameSync(tmp, this.configPath);
    this.config = next;
    this.palette = makePalette(next.appearance?.theme);
    const connChanged = prev.backend !== next.backend
      || JSON.stringify(prev[prev.backend]) !== JSON.stringify(next[next.backend]);
    if (connChanged) this.startBackend();
    else this.backend.setConfig?.(next);
    this.decks?.assign();
    this.decks?.decks.forEach((s) => s.last.clear());
    this.log('Settings saved');
    this.emitChange();
    this.emit('config');
    return [];
  }

  publicConfig() {
    const c = structuredClone(this.config);
    if (c.obs) { c.obs.hasPassword = !!c.obs.password; delete c.obs.password; }
    return c;
  }

  // ---------- lifecycle ----------
  start() {
    this.startBackend();
    if (this.hardware) {
      this.decks = new DeckManager(this);
      this.decks.on('change', () => this.emitChange());
      this.decks.start();
    }
  }

  async stop() {
    this.backend?.stop();
    await this.decks?.stop();
  }

  startBackend() {
    this.backend?.removeAllListeners();
    this.backend?.stop();
    const kind = this.config.backend === 'obs' ? 'obs' : 'vmix';
    this.backend = kind === 'obs' ? new ObsBackend(this.config.obs) : new VmixBackend(this.config.vmix);
    this.backend.setConfig?.(this.config);
    this.backend.on('change', () => this.emitChange());
    this.backend.on('error', (e) => this.log(`OBS: ${e.message} — check the WebSocket password in Settings`, 'error'));
    this.backend.on('status', (up) => {
      const c = this.config[kind];
      this.log(up ? `Connected to ${kind === 'obs' ? 'OBS' : 'vMix'} at ${c.host}:${c.port}` : `Lost connection to ${kind === 'obs' ? 'OBS' : 'vMix'}`, up ? 'info' : 'warn');
    });
    this.backend.start();
    this.log(`Connecting to ${kind === 'obs' ? 'OBS' : 'vMix'} at ${this.config[kind].host}:${this.config[kind].port}…`);
    this.emitChange();
  }

  // ---------- state ----------
  snapshot() { return this.backend.snapshot(this.config); }
  viewCtx() { return { config: this.config, snap: this.snapshot(), deckState: this.shared, palette: this.palette }; }
  pressCtx() { return { config: this.config, backend: this.backend, deckState: this.shared, log: (m) => this.log(m) }; }

  /** Coalesce bursts of changes into one redraw per tick. */
  emitChange() {
    if (this.changeQueued) return;
    this.changeQueued = true;
    setImmediate(() => {
      this.changeQueued = false;
      this.decks?.redrawAll();
      this.emit('change');
    });
  }

  /** Views for a page at a given key count (used by touch panels). */
  gridViews(pageId, size) {
    const page = this.config.pages[pageId];
    const grid = pickGrid(page, Number(size));
    const ctx = this.viewCtx();
    return grid.map((row) => row.map((k) => keyView(k, ctx)));
  }

  async pressAt(pageId, size, row, col) {
    const grid = pickGrid(this.config.pages[pageId], Number(size));
    return this.pressDef(grid[row]?.[col] ?? null);
  }

  async pressDef(key) {
    if (!key) return null;
    try {
      const r = await pressKey(key, this.pressCtx());
      this.emitChange();
      return r ?? null;
    } catch (e) {
      this.log(`Key failed: ${e.message}`, 'error');
      return { error: e.message };
    }
  }

  status() {
    const snap = this.snapshot();
    return {
      backend: this.config.backend,
      connected: snap.connected,
      program: snap.pgmName, preview: snap.pvwName,
      rec: snap.rec, stream: snap.stream, ftb: snap.ftb,
      armed: this.shared.armed,
      decks: this.decks?.list() ?? [],
    };
  }

  log(msg, level = 'info') {
    const entry = { t: Date.now(), level, msg };
    this.logs.push(entry);
    if (this.logs.length > 300) this.logs.shift();
    const line = `[${new Date(entry.t).toISOString()}] ${level.toUpperCase()} ${msg}`;
    (level === 'error' ? console.error : console.log)(line);
    this.emit('log', entry);
  }
}
