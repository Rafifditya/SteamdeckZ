// vMix backend — HTTP API (Function calls) + XML state polling.
import { EventEmitter } from 'node:events';
import { XMLParser } from 'fast-xml-parser';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  textNodeName: '#text',
  parseTagValue: false,
  isArray: (name) => ['input', 'overlay', 'text', 'audio'].includes(name),
});

const bool = (v) => String(v).toLowerCase() === 'true';

export class VmixBackend extends EventEmitter {
  constructor(cfg) {
    super();
    this.cfg = { host: '127.0.0.1', port: 8088, pollMs: 150, ...cfg };
    this.base = `http://${this.cfg.host}:${this.cfg.port}/api/`;
    this.connected = false;
    this.raw = null;
    this.lastXml = '';
    this.timer = null;
    this.stopped = false;
  }

  start() {
    this.stopped = false;
    const loop = async () => {
      if (this.stopped) return;
      await this.poll();
      this.timer = setTimeout(loop, this.connected ? this.cfg.pollMs : 2000);
    };
    loop();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  async poll() {
    try {
      const res = await fetch(this.base, { signal: AbortSignal.timeout(1500) });
      const xml = await res.text();
      if (!this.connected) { this.connected = true; this.emit('status', true); }
      if (xml === this.lastXml) return;
      this.lastXml = xml;
      this.raw = this.parse(xml);
      this.emit('change');
    } catch {
      if (this.connected) { this.connected = false; this.lastXml = ''; this.emit('status', false); this.emit('change'); }
    }
  }

  parse(xml) {
    const v = parser.parse(xml).vmix ?? {};
    const inputs = (v.inputs?.input ?? []).map((i) => ({
      number: Number(i.number),
      key: i.key,
      title: i.title ?? '',
      shortTitle: i.shortTitle ?? i.title ?? '',
      layers: new Set((i.overlay ?? []).map((o) => Number(o.index) + 1)),
      texts: Object.fromEntries((i.text ?? []).map((t) => [t.name, t['#text'] ?? ''])),
    }));
    const overlays = {};
    for (const o of v.overlays?.overlay ?? []) {
      const val = typeof o === 'object' ? o['#text'] : o;
      overlays[Number(o.number)] = val ? Number(val) : null;
    }
    return {
      inputs,
      program: Number(v.active),
      preview: Number(v.preview),
      overlays,
      ftb: bool(v.fadeToBlack),
      rec: bool(v.recording?.['#text'] ?? v.recording),
      stream: bool(v.streaming?.['#text'] ?? v.streaming),
    };
  }

  /** Resolve a source ref (number, title, short title or key) to an input number. */
  resolve(ref) {
    if (ref == null || !this.raw) return null;
    if (typeof ref === 'number' || /^\d+$/.test(String(ref))) return Number(ref);
    const s = String(ref).toLowerCase();
    const hit = this.raw.inputs.find((i) => i.key === ref || i.title.toLowerCase() === s || i.shortTitle.toLowerCase() === s);
    return hit ? hit.number : null;
  }

  input(ref) {
    const n = this.resolve(ref);
    return this.raw?.inputs.find((i) => i.number === n) ?? null;
  }

  async fn(Function, params = {}) {
    const q = new URLSearchParams({ Function });
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) q.set(k, String(v));
    const res = await fetch(`${this.base}?${q}`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) throw new Error(`vMix ${Function} → HTTP ${res.status}`);
    this.lastXml = '';           // force a fresh state on next poll
    setTimeout(() => this.poll(), 30);
  }

  // ---------- normalized commands ----------
  preview(src)  { return this.fn('PreviewInput', { Input: src.vmix }); }
  program(src)  { return this.fn('CutDirect',    { Input: src.vmix }); }
  cut()         { return this.fn('Cut'); }
  auto()        { return this.fn('Transition1'); }
  ftb()         { return this.fn('FadeToBlack'); }
  rec()         { return this.fn('StartStopRecording'); }
  stream()      { return this.fn('StartStopStreaming'); }
  /** `pos` is transition progress 0→1. vMix's fader completes at either end, so alternate direction like a real T-bar. */
  tbar(pos) {
    const value = Math.round((this.faderAtTop ? 1 - pos : pos) * 255);
    if (pos >= 1) this.faderAtTop = !this.faderAtTop;
    return this.fn('SetFader', { Value: value });
  }

  gfx(g, on) {
    const { input, overlay = 1 } = g.vmix ?? {};
    if (on === undefined) return this.fn(`OverlayInput${overlay}`, { Input: input });
    return this.fn(`OverlayInput${overlay}${on ? 'In' : 'Out'}`, { Input: input });
  }

  layer(l) {
    const { input, layer = 1 } = l.vmix ?? {};
    return this.fn('MultiViewOverlay', { Input: input, Value: layer });
  }

  async setText(g, fields) {
    const input = g.vmix?.input;
    for (const [name, value] of Object.entries(fields)) {
      await this.fn('SetText', { Input: input, SelectedName: name, Value: value });
    }
  }

  /** What exists in vMix right now — feeds the settings dropdowns. */
  async discover() {
    if (!this.raw) await this.poll();
    const inputs = (this.raw?.inputs ?? []).map((i) => ({ value: i.number, title: i.title, fields: Object.keys(i.texts) }));
    return { kind: 'vmix', inputs, overlays: [1, 2, 3, 4], layers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
  }

  // ---------- normalized state ----------
  snapshot(config) {
    const r = this.raw;
    const empty = { connected: this.connected, pgm: new Set(), pvw: new Set(), gfx: {}, layer: {}, cg: {}, ftb: false, rec: false, stream: false, pgmName: '', pvwName: '' };
    if (!r || !this.connected) return empty;
    const s = { ...empty, ftb: r.ftb, rec: r.rec, stream: r.stream };
    for (const src of config.sources) {
      const n = this.resolve(src.vmix);
      if (n === r.program) s.pgm.add(src.id);
      if (n === r.preview) s.pvw.add(src.id);
    }
    for (const [id, g] of Object.entries(config.graphics ?? {})) {
      const n = this.resolve(g.vmix?.input);
      s.gfx[id] = n != null && r.overlays[g.vmix?.overlay ?? 1] === n;
    }
    for (const [id, l] of Object.entries(config.layers ?? {})) {
      s.layer[id] = !!this.input(l.vmix?.input)?.layers.has(l.vmix?.layer ?? 1);
    }
    (config.cg ?? []).forEach((c, i) => {
      const inp = this.input(config.graphics?.[c.graphic]?.vmix?.input);
      s.cg[i] = !!inp && Object.entries(c.fields ?? {}).every(([k, v]) => inp.texts[k] === v);
    });
    s.pgmName = r.inputs.find((i) => i.number === r.program)?.title ?? '';
    s.pvwName = r.inputs.find((i) => i.number === r.preview)?.title ?? '';
    return s;
  }
}
