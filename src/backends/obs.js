// OBS backend — obs-websocket v5 (OBS 28+). Scenes act as switcher inputs,
// Studio Mode gives a real Preview/Program pair, scene items act as overlays/layers.
import { EventEmitter } from 'node:events';
import OBSWebSocket from 'obs-websocket-js/json';

export class ObsBackend extends EventEmitter {
  constructor(cfg) {
    super();
    this.cfg = { host: '127.0.0.1', port: 4455, password: '', cutTransition: 'Cut', blackScene: 'BLACK', forceStudioMode: true, ...cfg };
    this.obs = new OBSWebSocket();
    this.connected = false;
    this.stopped = false;
    this.state = { program: '', preview: '', studio: false, rec: false, stream: false };
    this.items = new Map();     // "scene\u0000source" -> { id, enabled }
    this.texts = new Map();     // input name -> text
    this.beforeBlack = null;
    this.tbarPos = 0;

    const o = this.obs;
    o.on('ConnectionClosed', () => {
      if (this.connected) { this.connected = false; this.emit('status', false); this.emit('change'); }
      this.retry();
    });
    o.on('CurrentProgramSceneChanged', ({ sceneName }) => { this.state.program = sceneName; this.emit('change'); });
    o.on('CurrentPreviewSceneChanged', ({ sceneName }) => { this.state.preview = sceneName; this.emit('change'); });
    o.on('StudioModeStateChanged', ({ studioModeEnabled }) => { this.state.studio = studioModeEnabled; this.emit('change'); });
    o.on('RecordStateChanged', ({ outputActive }) => { this.state.rec = outputActive; this.emit('change'); });
    o.on('StreamStateChanged', ({ outputActive }) => { this.state.stream = outputActive; this.emit('change'); });
    o.on('SceneItemEnableStateChanged', ({ sceneName, sceneItemId, sceneItemEnabled }) => {
      for (const [k, v] of this.items) if (k.startsWith(sceneName + '\u0000') && v.id === sceneItemId) v.enabled = sceneItemEnabled;
      this.emit('change');
    });
    o.on('InputSettingsChanged', ({ inputName, inputSettings }) => {
      if (this.texts.has(inputName) && 'text' in inputSettings) { this.texts.set(inputName, inputSettings.text); this.emit('change'); }
    });
  }

  setConfig(config) {
    this.config = config;
    if (this.connected) this.prime().catch(() => {});
  }

  /** Fetch state for scene items / text inputs referenced by a new config without a full resync. */
  async prime() {
    const c = this.config ?? {};
    let changed = false;
    const refs = [...Object.values(c.graphics ?? {}), ...Object.values(c.layers ?? {})].map((x) => x.obs).filter((r) => r?.scene && r?.source);
    for (const { scene, source } of refs) {
      if (this.items.has(scene + '\u0000' + source)) continue;
      try { await this.item(scene, source); changed = true; } catch { /* not in OBS (yet) */ }
    }
    for (const g of Object.values(c.graphics ?? {})) for (const inputName of Object.values(g.obs?.fields ?? {})) {
      if (!inputName || this.texts.has(inputName)) continue;
      try { const { inputSettings } = await this.call('GetInputSettings', { inputName }); this.texts.set(inputName, inputSettings.text ?? ''); changed = true; } catch {}
    }
    if (changed) this.emit('change');
  }

  start() { this.stopped = false; this.connect(); }
  stop() { this.stopped = true; clearTimeout(this.retryTimer); this.obs.disconnect().catch(() => {}); }
  retry() { if (!this.stopped) { clearTimeout(this.retryTimer); this.retryTimer = setTimeout(() => this.connect(), 2000); } }

  async connect() {
    try {
      const { host, port, password } = this.cfg;
      await Promise.race([
        this.obs.connect(`ws://${host}:${port}`, password || undefined),
        new Promise((_, rej) => setTimeout(() => rej(new Error('connect timeout')), 5000)),
      ]);
      await this.sync();
      this.connected = true;
      this.emit('status', true);
      this.emit('change');
    } catch (e) {
      this.lastError = e.message;
      if (/auth/i.test(e.message) && this.lastLogged !== e.message) { this.lastLogged = e.message; this.emit('error', e); }
      this.obs.disconnect().catch(() => {});
      this.retry();
    }
  }

  call(req, data) { return this.obs.call(req, data); }

  async sync() {
    const s = this.state;
    s.studio = (await this.call('GetStudioModeEnabled')).studioModeEnabled;
    if (!s.studio && this.cfg.forceStudioMode) { await this.call('SetStudioModeEnabled', { studioModeEnabled: true }); s.studio = true; }
    s.program = (await this.call('GetCurrentProgramScene')).currentProgramSceneName;
    s.preview = s.studio ? (await this.call('GetCurrentPreviewScene')).currentPreviewSceneName : '';
    s.rec = (await this.call('GetRecordStatus')).outputActive;
    s.stream = (await this.call('GetStreamStatus')).outputActive;

    this.items.clear();
    const c = this.config ?? {};
    const refs = [...Object.values(c.graphics ?? {}), ...Object.values(c.layers ?? {})].map((x) => x.obs).filter(Boolean);
    for (const { scene, source } of refs) await this.item(scene, source).catch(() => {});
    this.texts.clear();
    for (const g of Object.values(c.graphics ?? {})) {
      for (const inputName of Object.values(g.obs?.fields ?? {})) {
        try {
          const { inputSettings } = await this.call('GetInputSettings', { inputName });
          this.texts.set(inputName, inputSettings.text ?? '');
        } catch { /* text source missing — ignore */ }
      }
    }
  }

  async item(scene, source) {
    const k = scene + '\u0000' + source;
    if (this.items.has(k)) return this.items.get(k);
    const { sceneItemId } = await this.call('GetSceneItemId', { sceneName: scene, sourceName: source });
    const { sceneItemEnabled } = await this.call('GetSceneItemEnabled', { sceneName: scene, sceneItemId });
    const v = { id: sceneItemId, enabled: sceneItemEnabled };
    this.items.set(k, v);
    return v;
  }

  async withTransition(name, fn) {
    const { currentSceneTransitionName: prev } = await this.call('GetCurrentSceneTransition');
    if (prev === name) return fn();
    await this.call('SetCurrentSceneTransition', { transitionName: name });
    try { await fn(); } finally { setTimeout(() => this.call('SetCurrentSceneTransition', { transitionName: prev }).catch(() => {}), 50); }
  }

  // ---------- normalized commands ----------
  preview(src) {
    if (!this.state.studio) return this.program(src);
    return this.call('SetCurrentPreviewScene', { sceneName: src.obs });
  }
  program(src) {
    return this.withTransition(this.cfg.cutTransition, () => this.call('SetCurrentProgramScene', { sceneName: src.obs }));
  }
  cut() {
    if (!this.state.studio) return;
    return this.withTransition(this.cfg.cutTransition, () => this.call('TriggerStudioModeTransition'));
  }
  auto() {
    if (!this.state.studio) return;
    return this.call('TriggerStudioModeTransition');
  }
  async ftb() {
    const black = this.cfg.blackScene;
    if (this.state.program === black) {
      if (this.beforeBlack) await this.call('SetCurrentProgramScene', { sceneName: this.beforeBlack });
    } else {
      this.beforeBlack = this.state.program;
      await this.call('SetCurrentProgramScene', { sceneName: black });
    }
  }
  rec()    { return this.call('ToggleRecord'); }
  stream() { return this.call('ToggleStream'); }
  async tbar(pos) {
    if (!this.state.studio) return;
    const done = pos >= 0.999;
    await this.call('SetTBarPosition', { position: Math.min(pos, 1), release: done });
  }

  async toggleItem(ref, on) {
    const it = await this.item(ref.scene, ref.source);
    const next = on === undefined ? !it.enabled : on;
    await this.call('SetSceneItemEnabled', { sceneName: ref.scene, sceneItemId: it.id, sceneItemEnabled: next });
    it.enabled = next;
    this.emit('change');
  }
  gfx(g, on) { return this.toggleItem(g.obs, on); }
  layer(l)   { return this.toggleItem(l.obs); }

  async setText(g, fields) {
    const map = g.obs?.fields ?? {};
    for (const [name, value] of Object.entries(fields)) {
      const inputName = map[name];
      if (!inputName) continue;
      await this.call('SetInputSettings', { inputName, inputSettings: { text: value } });
      this.texts.set(inputName, value);
    }
    this.emit('change');
  }

  /** Scenes, their sources and text inputs — feeds the settings dropdowns. */
  async discover() {
    if (!this.connected) return { kind: 'obs', scenes: [], textInputs: [], transitions: [] };
    const { scenes } = await this.call('GetSceneList');
    const out = [];
    for (const sc of scenes.slice().reverse()) {
      const { sceneItems } = await this.call('GetSceneItemList', { sceneName: sc.sceneName });
      out.push({ name: sc.sceneName, sources: sceneItems.map((i) => i.sourceName) });
    }
    const { inputs } = await this.call('GetInputList');
    const textInputs = inputs.filter((i) => /text/i.test(i.inputKind)).map((i) => i.inputName);
    const { transitions } = await this.call('GetSceneTransitionList');
    return { kind: 'obs', scenes: out, textInputs, transitions: transitions.map((t) => t.transitionName) };
  }

  // ---------- normalized state ----------
  snapshot(config) {
    const st = this.state;
    const s = { connected: this.connected, pgm: new Set(), pvw: new Set(), gfx: {}, layer: {}, cg: {},
      ftb: st.program === this.cfg.blackScene, rec: st.rec, stream: st.stream, pgmName: st.program, pvwName: st.preview };
    if (!this.connected) return s;
    for (const src of config.sources) {
      if (src.obs === st.program) s.pgm.add(src.id);
      if (src.obs === st.preview) s.pvw.add(src.id);
    }
    const on = (ref) => !!ref && !!this.items.get(ref.scene + '\u0000' + ref.source)?.enabled;
    for (const [id, g] of Object.entries(config.graphics ?? {})) s.gfx[id] = on(g.obs);
    for (const [id, l] of Object.entries(config.layers ?? {})) s.layer[id] = on(l.obs);
    (config.cg ?? []).forEach((c, i) => {
      const map = config.graphics?.[c.graphic]?.obs?.fields ?? {};
      const entries = Object.entries(c.fields ?? {}).filter(([k]) => map[k]);
      s.cg[i] = entries.length > 0 && entries.every(([k, v]) => this.texts.get(map[k]) === v);
    });
    return s;
  }
}
