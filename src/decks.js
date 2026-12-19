// Stream Deck hardware manager: hot-plug, multi-device, per-deck pages, dials.
import { EventEmitter } from 'node:events';
import { listStreamDecks, openStreamDeck } from '@elgato-stream-deck/node';
import { keyView, pressKey, pickGrid } from './keys.js';
import { renderKey, renderStrip } from './render.js';

export class DeckManager extends EventEmitter {
  constructor(core) {
    super();
    this.core = core;
    this.decks = new Map(); // path -> Surface
    this.scanning = false;
  }

  start() {
    this.scan();
    this.timer = setInterval(() => this.scan(), 2000);
  }

  async stop() {
    clearInterval(this.timer);
    for (const s of this.decks.values()) await s.close(true);
    this.decks.clear();
  }

  async scan() {
    if (this.scanning) return;
    this.scanning = true;
    try {
      const found = await listStreamDecks();
      for (const info of found) {
        if (this.decks.has(info.path)) continue;
        try {
          const dev = await openStreamDeck(info.path);
          const serial = info.serialNumber || (await dev.getSerialNumber().catch(() => '')) || info.path;
          const s = new Surface(this, dev, info, serial);
          this.decks.set(info.path, s);
          this.assign();
          await s.init();
          this.core.log(`Stream Deck connected: ${dev.PRODUCT_NAME} (${serial}) → page "${s.page}"`);
          this.emit('change');
        } catch (e) {
          // Typical cause: the Elgato Stream Deck app still owns the device.
          if (!this.warned?.has(info.path)) {
            (this.warned ??= new Set()).add(info.path);
            this.core.log(`Cannot open Stream Deck (${info.model}). Quit the Elgato Stream Deck app. ${e.message}`, 'warn');
          }
        }
      }
      for (const [p, s] of this.decks) {
        if (!found.some((f) => f.path === p)) { await s.close(false); this.decks.delete(p); this.core.log(`Stream Deck removed: ${s.serial}`); this.emit('change'); }
      }
    } catch (e) {
      this.core.log(`Stream Deck scan failed: ${e.message}`, 'warn');
    } finally {
      this.scanning = false;
    }
  }

  /** Map config.decks entries to physical devices: exact serial first, then "*" in plug order. */
  assign() {
    const entries = this.core.config.decks ?? [{ serial: '*', page: 'switcher' }];
    const used = new Set();
    const surfaces = [...this.decks.values()];
    for (const s of surfaces) {
      const i = entries.findIndex((e, idx) => e.serial === s.serial && !used.has(idx));
      if (i >= 0) { used.add(i); s.applyEntry(entries[i]); s.assigned = true; } else s.assigned = false;
    }
    for (const s of surfaces.filter((x) => !x.assigned)) {
      const i = entries.findIndex((e, idx) => (e.serial === '*' || !e.serial) && !used.has(idx));
      if (i >= 0) { used.add(i); s.applyEntry(entries[i]); }
      else s.applyEntry({ page: Object.keys(this.core.config.pages)[0] });
    }
  }

  redrawAll() { for (const s of this.decks.values()) s.redraw(); }

  list() {
    return [...this.decks.values()].map((s) => ({ serial: s.serial, model: s.dev.PRODUCT_NAME, keys: s.keyCount, page: s.page }));
  }
}

export class Surface {
  constructor(mgr, dev, info, serial) {
    this.mgr = mgr;
    this.core = mgr.core;
    this.dev = dev;
    this.info = info;
    this.serial = serial;
    this.buttons = dev.CONTROLS.filter((c) => c.type === 'button');
    this.encoders = dev.CONTROLS.filter((c) => c.type === 'encoder');
    this.lcd = dev.CONTROLS.find((c) => c.type === 'lcd-segment');
    this.keyCount = this.buttons.length;
    this.cols = Math.max(...this.buttons.map((b) => b.column)) + 1;
    this.page = 'switcher';
    this.brightness = 70;
    this.last = new Map();
    this.tbar = 0;
  }

  applyEntry(e) {
    if (e.page && this.core.config.pages[e.page]) this.page = e.page;
    this.brightness = e.brightness ?? this.core.config.appearance?.brightness ?? 70;
    this.dev?.setBrightness(this.brightness).catch(() => {});
  }

  async init() {
    await this.dev.setBrightness(this.brightness).catch(() => {});
    await this.dev.clearPanel().catch(() => {});
    this.dev.on('down', (c) => this.onDown(c));
    this.dev.on('rotate', (c, amt) => this.onRotate(c, amt));
    this.dev.on('error', (e) => this.core.log(`Stream Deck ${this.serial} error: ${e?.message ?? e}`, 'warn'));
    this.redraw();
  }

  grid() { return pickGrid(this.core.config.pages[this.page], this.keyCount); }

  keyAt(btn) { return this.grid()[btn.row]?.[btn.column] ?? null; }

  async onDown(control) {
    if (control.type === 'encoder') return this.onDialPress(control);
    const key = this.keyAt(control);
    if (!key) return;
    try {
      const r = await pressKey(key, this.core.pressCtx());
      if (r?.page) { this.page = r.page; this.last.clear(); }
      this.core.emitChange();
    } catch (e) {
      this.core.log(`Key failed: ${e.message}`, 'error');
    }
  }

  dialRole(c) { return (this.core.config.dials ?? [])[c.index] ?? null; }

  async onDialPress(c) {
    const role = this.dialRole(c);
    try {
      if (role === 'tbar') { this.tbar = 0; await this.core.backend.auto(); }
      if (role === 'pvwScroll') await this.core.backend.cut();
    } catch (e) { this.core.log(`Dial failed: ${e.message}`, 'error'); }
  }

  async onRotate(c, amount) {
    const role = this.dialRole(c);
    const b = this.core.backend;
    try {
      if (role === 'tbar') {
        // Latch after a completed transition so a fast spin can't fire it twice.
        if (Date.now() < (this.tbarLock ?? 0)) return;
        this.tbar = Math.max(0, Math.min(1, this.tbar + amount * 0.04));
        const pos = this.tbar;
        if (pos >= 1) { this.tbar = 0; this.tbarLock = Date.now() + 400; }
        await b.tbar(pos);
      } else if (role === 'pvwScroll') {
        const srcs = this.core.config.sources;
        const snap = this.core.snapshot();
        const cur = srcs.findIndex((s) => snap.pvw.has(s.id));
        const next = srcs[(cur + (amount > 0 ? 1 : -1) + srcs.length) % srcs.length];
        await b.preview(next);
      }
    } catch (e) { this.core.log(`Dial failed: ${e.message}`, 'error'); }
  }

  async redraw() {
    if (this.closed) return;
    const ctx = this.core.viewCtx();
    for (const btn of this.buttons) {
      if (btn.feedbackType !== 'lcd') continue;
      const view = keyView(this.keyAt(btn), ctx);
      const { width, height } = btn.pixelSize;
      const sig = `${view.base}|${view.label}|${view.sub}|${view.bg}|${view.fg}|${view.edge}|${view.air}`;
      if (this.last.get(btn.index) === sig) continue;
      this.last.set(btn.index, sig);
      try { await this.dev.fillKeyBuffer(btn.index, renderKey(view, width, height), { format: 'rgba' }); }
      catch { this.last.delete(btn.index); }
    }
    if (this.lcd) {
      const { width, height } = this.lcd.pixelSize;
      const snap = ctx.snap;
      const sig = `${ctx.palette.base}|${snap.connected}|${snap.pgmName}|${snap.pvwName}|${snap.rec}|${snap.stream}`;
      if (this.lastStrip !== sig) {
        this.lastStrip = sig;
        await this.dev.fillLcd(this.lcd.id, renderStrip(snap, this.core.config.backend, width, height, ctx.palette), { format: 'rgba' }).catch(() => {});
      }
    }
  }

  async close(reset) {
    this.closed = true;
    try { if (reset) await this.dev.resetToLogo(); } catch {}
    try { await this.dev.close(); } catch {}
  }
}
