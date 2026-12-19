// Plugin engine: turns the Stream Deck app's action instances + their settings into the
// same config model the desktop app uses, then drives tally images from live vMix/OBS state.
import { VmixBackend } from '../../src/backends/vmix.js';
import { ObsBackend } from '../../src/backends/obs.js';
import { keyView, pressKey } from '../../src/keys.js';
import { makePalette } from '../../src/themes.js';

export const PREFIX = 'id.co.scm.steamdeckz.';
export const DEFAULT_GLOBAL = {
  backend: 'vmix', vmixHost: '127.0.0.1', vmixPort: 8088,
  obsHost: '127.0.0.1', obsPort: 4455, obsPassword: '', cutTransition: 'Cut', blackScene: 'BLACK',
  theme: 'broadcast-dark',
};

const kindOf = (manifestId) => String(manifestId ?? '').replace(PREFIX, '');
const vmixRef = (v) => (/^\s*\d+\s*$/.test(String(v ?? '')) ? Number(v) : String(v ?? '').trim());

export class Engine {
  constructor({ render, log = () => {} }) {
    this.render = render;            // (view) => image string
    this.log = log;
    this.instances = new Map();      // action id -> { action, kind, settings, last }
    this.global = { ...DEFAULT_GLOBAL };
    this.shared = { armed: null };
    this.armedId = null;
    this.tbar = 0; this.tbarLock = 0;
    this.queued = false;
    this.rebuild();
  }

  // ---------- connection ----------
  setGlobal(g) {
    const next = { ...DEFAULT_GLOBAL, ...(g ?? {}) };
    const connKeys = ['backend', 'vmixHost', 'vmixPort', 'obsHost', 'obsPort', 'obsPassword', 'cutTransition', 'blackScene'];
    const changed = !this.backend || connKeys.some((k) => String(next[k]) !== String(this.global[k]));
    this.global = next;
    this.palette = makePalette(next.theme);
    this.rebuild();
    if (changed) this.connect();
    this.refresh(true);
  }

  connect() {
    this.backend?.removeAllListeners();
    this.backend?.stop();
    const g = this.global;
    this.backend = g.backend === 'obs'
      ? new ObsBackend({ host: g.obsHost, port: Number(g.obsPort), password: g.obsPassword, cutTransition: g.cutTransition || 'Cut', blackScene: g.blackScene || 'BLACK', forceStudioMode: true })
      : new VmixBackend({ host: g.vmixHost, port: Number(g.vmixPort), pollMs: 150 });
    this.backend.setConfig?.(this.config);
    this.backend.on('change', () => this.refresh());
    this.backend.on('status', (up) => this.log(`${g.backend === 'obs' ? 'OBS' : 'vMix'} ${up ? 'connected' : 'disconnected'}`));
    this.backend.on('error', (e) => this.log(`OBS: ${e.message}`));
    this.backend.start();
  }

  stop() { this.backend?.stop(); }

  // ---------- instances ----------
  appear(action, settings) {
    this.instances.set(action.id, { action, kind: kindOf(action.manifestId), settings: settings ?? {}, last: null });
    this.rebuild();
    this.refresh();
  }
  disappear(id) { this.instances.delete(id); this.rebuild(); }
  updateSettings(action, settings) {
    const inst = this.instances.get(action.id);
    if (!inst) return this.appear(action, settings);
    inst.settings = settings ?? {};
    this.rebuild();
    this.refresh(true);
  }

  /** Build an app-style config from every visible action. */
  rebuild() {
    const g = this.global;
    const cfg = { backend: g.backend, sources: [], graphics: {}, layers: {}, cg: [], pages: {} };
    const srcIds = new Map();
    this.defs = new Map();
    const defaultLabel = (ref) => {
      if (g.backend === 'vmix' && this.backend?.raw) {
        const inp = this.backend.input(vmixRef(ref));
        if (inp) return inp.title.toUpperCase().slice(0, 14);
      }
      return String(ref ?? '').toUpperCase() || '—';
    };
    const source = (s) => {
      const ref = String(s.source ?? '').trim();
      if (!ref) return null;
      if (!srcIds.has(ref)) {
        const id = `S${srcIds.size}`;
        srcIds.set(ref, id);
        cfg.sources.push({ id, label: s.label || defaultLabel(ref), vmix: vmixRef(ref), obs: ref });
      } else if (s.label) cfg.sources.find((x) => x.id === srcIds.get(ref)).label = s.label;
      return srcIds.get(ref);
    };
    const graphic = (s, label) => ({
      label: s.label || label,
      vmix: { input: vmixRef(s.vmixInput), overlay: Number(s.overlay) || 1 },
      obs: { scene: s.obsScene ?? '', source: s.obsSource ?? '', fields: Object.fromEntries((s.fields ?? []).filter((f) => f.name).map((f) => [f.name, f.obs ?? ''])) },
    });
    this.cgIndex = new Map();
    for (const [id, inst] of this.instances) {
      const s = inst.settings;
      let def = null;
      switch (inst.kind) {
        case 'program': { const sid = source(s); def = sid ? { pgm: sid } : null; break; }
        case 'preview': { const sid = source(s); def = sid ? { pvw: sid } : null; break; }
        case 'cut': case 'auto': case 'ftb': case 'take': case 'rec': case 'stream': def = { do: inst.kind }; break;
        case 'dsk': cfg.graphics[`G${id}`] = graphic(s, 'DSK'); def = { gfx: `G${id}` }; break;
        case 'layer':
          cfg.layers[`L${id}`] = { label: s.label || `LAYER ${Number(s.layer) || 1}`, vmix: { input: vmixRef(s.vmixInput), layer: Number(s.layer) || 1 }, obs: { scene: s.obsScene ?? '', source: s.obsSource ?? '' } };
          def = { layer: `L${id}` }; break;
        case 'cg': {
          cfg.graphics[`G${id}`] = graphic(s, 'CG');
          const idx = cfg.cg.length;
          cfg.cg.push({ label: s.label || 'CG', sub: s.sub || 'CG', graphic: `G${id}`, fields: Object.fromEntries((s.fields ?? []).filter((f) => f.name).map((f) => [f.name, f.value ?? ''])) });
          this.cgIndex.set(id, idx);
          def = { cg: idx }; break;
        }
      }
      this.defs.set(id, def);
    }
    this.config = cfg;
    this.shared.armed = this.armedId != null ? (this.cgIndex.get(this.armedId) ?? null) : null;
    this.backend?.setConfig?.(cfg);
  }

  ctx() { return { config: this.config, snap: this.backend.snapshot(this.config), deckState: this.shared, palette: this.palette }; }

  // ---------- drawing ----------
  refresh(force = false) {
    if (force) for (const i of this.instances.values()) i.last = null;
    if (this.queued || !this.backend) return;
    this.queued = true;
    setImmediate(() => { this.queued = false; this.draw(); });
  }

  draw() {
    // vMix input titles may have arrived — keep default labels fresh
    if (this.global.backend === 'vmix' && this.backend.raw && this.config.sources.some((s) => /^\d+$/.test(s.label))) this.rebuild();
    const ctx = this.ctx();
    for (const [id, inst] of this.instances) {
      if (inst.kind === 'tbar') {
        const pct = Math.round(this.tbar * 100);
        const sig = `${pct}|${ctx.snap.pgmName}|${ctx.snap.pvwName}|${ctx.snap.connected}`;
        if (inst.last !== sig && inst.action.setFeedback) {
          inst.last = sig;
          inst.action.setFeedback({ title: 'T-BAR', value: ctx.snap.connected ? `${ctx.snap.pvwName || '—'}  ${pct}%` : 'OFFLINE', indicator: { value: pct } }).catch(() => {});
        }
        continue;
      }
      const def = this.defs.get(id);
      const view = def ? keyView(def, ctx) : { kind: 'unset', label: 'SET UP', sub: inst.kind.toUpperCase(), ...this.palette.offline, base: this.palette.base };
      const img = this.render(view);
      if (img !== inst.last) { inst.last = img; inst.action.setImage?.(img).catch(() => {}); }
    }
  }

  // ---------- input ----------
  async press(id) {
    const inst = this.instances.get(id);
    if (!inst) return;
    const def = this.defs.get(id);
    try {
      if (!def) throw new Error('Not configured — open the key in the Stream Deck app');
      if (inst.kind === 'cg') this.armedId = id;
      await pressKey(def, { config: this.config, backend: this.backend, deckState: this.shared, log: this.log });
      if (inst.kind === 'cg' && inst.settings.takeOnPress) await this.backend.gfx(this.config.graphics[`G${id}`], true);
      this.refresh();
    } catch (e) {
      this.log(`Key failed: ${e.message}`);
      inst.action.showAlert?.().catch(() => {});
    }
  }

  async rotate(id, ticks) {
    if (Date.now() < this.tbarLock) return;
    this.tbar = Math.max(0, Math.min(1, this.tbar + ticks * 0.04));
    const pos = this.tbar;
    if (pos >= 1) { this.tbar = 0; this.tbarLock = Date.now() + 400; }
    this.refresh();
    try { await this.backend.tbar(pos); } catch (e) { this.log(`T-bar: ${e.message}`); }
  }

  async dialPress() { this.tbar = 0; try { await this.backend.auto(); } catch (e) { this.log(e.message); } this.refresh(); }
  async touchTap() { try { await this.backend.cut(); } catch (e) { this.log(e.message); } }

  async discover() {
    const snap = this.backend.snapshot(this.config);
    if (!snap.connected) return { connected: false, backend: this.global.backend };
    return { connected: true, backend: this.global.backend, ...(await this.backend.discover()) };
  }
}
