// SteamdeckZ settings editor. Edits a draft copy of the config; nothing touches the
// running show until "Save & apply" passes server-side validation.
import { applyTheme, toast } from './app.js';

const ICONS = {
  connection: '<path d="M4 12a8 8 0 0 1 16 0M7 12a5 5 0 0 1 10 0M12 12v8"/><circle cx="12" cy="12" r="1.5"/>',
  sources: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
  graphics: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15h18M7 18h6"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  cg: '<path d="M4 7V5h16v2M9 19h6M12 5v14"/>',
  layouts: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  decks: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h2M11 9h2M16 9h2M6 14h2M11 14h2M16 14h2"/>',
  appearance: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>',
  network: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  backup: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  logs: '<path d="M5 5h14M5 10h14M5 15h9M5 20h6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', plus: '<path d="M12 5v14M5 12h14"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;

const SECTIONS = [
  ['Show', [['connection', 'Connection'], ['sources', 'Sources'], ['graphics', 'Graphics / DSK'], ['layers', 'Layers'], ['cg', 'CG presets']]],
  ['Surface', [['layouts', 'Key layouts'], ['decks', 'Stream Decks'], ['appearance', 'Themes']]],
  ['System', [['network', 'Panel & network'], ['backup', 'Backup & JSON'], ['logs', 'Activity log']]],
];
const GRID_DIMS = { 32: [4, 8], 15: [3, 5], 8: [2, 4], 6: [2, 3] };
const ACTIONS = { cut: 'CUT', auto: 'AUTO', ftb: 'FTB (fade to black)', take: 'TAKE (armed CG)', rec: 'Record', stream: 'Stream' };

// ---------- tiny DOM helper ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const vmixVal = (v) => (/^\d+$/.test(String(v).trim()) ? Number(v) : String(v));

export class Settings {
  constructor(app, nav, content) {
    this.app = app; this.nav = nav; this.content = content;
    this.section = localStorage.getItem('sd.section') ?? 'connection';
    this.draft = null; this.problems = [];
    this.disc = { vmix: null, obs: null };
    this.lay = { page: null, size: null, sel: null };
    document.getElementById('btnSave').onclick = () => this.save();
    document.getElementById('btnDiscard').onclick = () => { this.draft = clone(this.app.config); this.problems = []; applyTheme(this.app.config.appearance?.theme); this.render(); };
  }

  // ---------- lifecycle ----------
  show() {
    if (!this.app.canConfigure) {
      this.nav.replaceChildren();
      this.content.replaceChildren(h('div', { class: 'locked' }, h('div', {}, h('b', { text: 'Settings are locked on this device' }),
        'Open settings on the SteamdeckZ computer, or enable “Allow settings from LAN” there.')));
      return;
    }
    if (!this.draft) this.draft = clone(this.app.config);
    this.render();
    this.discover(false);
  }

  get dirty() { return this.draft && JSON.stringify(this.draft) !== JSON.stringify(this.app.config); }
  touch() {
    const bar = document.getElementById('savebar');
    bar.classList.toggle('show', !!this.dirty);
    document.getElementById('saveMsg').textContent = this.problems.length ? `${this.problems.length} problem(s) to fix` : 'You have unsaved changes';
  }

  onRemoteConfig(cfg) {
    if (!this.draft) return;
    if (!this.dirty) { this.draft = clone(cfg); if (this.visible) this.render(); }
  }
  onLog(entry) {
    const box = this.content.querySelector('.log');
    if (box) { box.append(this.logLine(entry)); box.scrollTop = box.scrollHeight; }
  }
  get visible() { return document.getElementById('settingsView').classList.contains('active'); }

  async save() {
    const res = await fetch('/api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.draft) });
    const body = await res.json().catch(() => ({}));
    if (res.status === 422) { this.problems = body.problems ?? []; this.render(); toast('Not saved — fix the highlighted problems', 'error'); return; }
    if (!res.ok) { toast(body.error ?? `Save failed (${res.status})`, 'error'); return; }
    this.problems = [];
    this.app.config = body.config;
    this.draft = clone(body.config);
    applyTheme(this.app.config.appearance?.theme);
    this.render();
    toast('Saved and applied', 'ok');
  }

  async discover(force) {
    const kind = this.draft.backend;
    if (this.disc[kind] && !force) return;
    try {
      const r = await fetch('/api/discover');
      if (!r.ok) throw new Error((await r.json()).error);
      const data = await r.json();
      this.disc[data.kind ?? kind] = data;
      this.buildDatalists();
      if (force) { toast(`Loaded ${kind === 'obs' ? 'scenes' : 'inputs'} from ${kind === 'obs' ? 'OBS' : 'vMix'}`, 'ok'); this.render(); }
    } catch (e) { if (force) toast(`Could not read from ${kind === 'obs' ? 'OBS' : 'vMix'}: ${e.message}`, 'error'); }
  }

  buildDatalists() {
    document.querySelectorAll('datalist.sd').forEach((d) => d.remove());
    const dl = (id, items) => document.body.append(h('datalist', { id, class: 'sd' }, ...items.map(([v, l]) => h('option', { value: v, label: l ?? '' }))));
    const v = this.disc.vmix, o = this.disc.obs;
    dl('dl-vmix-inputs', (v?.inputs ?? []).flatMap((i) => [[i.title, `#${i.number ?? i.value}`]]));
    dl('dl-vmix-fields', [...new Set((v?.inputs ?? []).flatMap((i) => i.fields))].map((f) => [f]));
    dl('dl-obs-scenes', (o?.scenes ?? []).map((s) => [s.name]));
    dl('dl-obs-sources', [...new Set((o?.scenes ?? []).flatMap((s) => s.sources))].map((x) => [x]));
    dl('dl-obs-text', (o?.textInputs ?? []).map((x) => [x]));
    dl('dl-obs-transitions', (o?.transitions ?? []).map((x) => [x]));
  }

  // ---------- form primitives ----------
  input(obj, key, opts = {}) {
    const el = h('input', {
      type: opts.type ?? 'text', value: obj[key] ?? '', placeholder: opts.placeholder, list: opts.list,
      min: opts.min, max: opts.max, step: opts.step,
      oninput: (e) => {
        let v = e.target.value;
        if (opts.type === 'number') v = v === '' ? '' : Number(v);
        if (opts.parse) v = opts.parse(v);
        const old = obj[key];
        obj[key] = v;
        opts.onChange?.(v, old);
        this.touch();
      },
    });
    if (opts.width) el.style.width = opts.width;
    return el;
  }
  select(obj, key, options, opts = {}) {
    const el = h('select', { onchange: (e) => { const raw = e.target.value; const v = opts.number ? Number(raw) : raw === '' && opts.nullable ? null : raw; obj[key] = v; opts.onChange?.(v); this.touch(); } },
      ...options.map(([v, l]) => h('option', { value: v ?? '', text: l ?? v, selected: String(obj[key] ?? '') === String(v ?? '') })));
    return el;
  }
  toggle(obj, key, onChange) {
    return h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: !!obj[key], onchange: (e) => { obj[key] = e.target.checked; onChange?.(); this.touch(); } }), h('i'));
  }
  field(label, control, help) { return h('label', { class: 'field' }, h('span', { text: label }), control, help ? h('small', { text: help }) : null); }
  iconBtn(name, title, fn, cls = '') { return h('button', { class: `icon-btn ${cls}`, title, html: icon(name), onclick: fn }); }
  header(title, lead, ...actions) {
    return h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '6px' } },
      h('div', { style: { flex: '1' } }, h('h2', { text: title }), h('p', { class: 'lead', text: lead })), ...actions);
  }
  refreshBtn() {
    const name = this.draft.backend === 'obs' ? 'OBS scenes' : 'vMix inputs';
    return h('button', { class: 'btn sm', onclick: () => this.discover(true), text: `↻ Load ${name}` });
  }

  /** Rename an id everywhere it is referenced. */
  rename(kind, from, to) {
    if (!from || from === to) return;
    for (const page of Object.values(this.draft.pages)) for (const rows of Object.values(page)) for (const row of rows) for (const k of row) {
      if (!k) continue;
      if (kind === 'source') { if (k.pgm === from) k.pgm = to; if (k.pvw === from) k.pvw = to; }
      if (kind === 'graphic' && k.gfx === from) k.gfx = to;
      if (kind === 'layer' && k.layer === from) k.layer = to;
      if (kind === 'page' && k.page === from) k.page = to;
    }
    if (kind === 'graphic') for (const c of this.draft.cg) if (c.graphic === from) c.graphic = to;
    if (kind === 'page') for (const d of this.draft.decks ?? []) if (d.page === from) d.page = to;
    if (kind === 'page' && this.draft.panel.page === from) this.draft.panel.page = to;
  }
  renameKey(obj, from, to) {
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k === from ? to : k] = v;
    return out;
  }

  // ---------- render ----------
  render() {
    if (!this.draft) return;
    this.nav.replaceChildren(...SECTIONS.flatMap(([group, items]) => [
      h('h6', { text: group.toUpperCase() }),
      ...items.map(([id, label]) => h('button', { class: id === this.section ? 'active' : '', html: `${icon(id)}<span>${label}</span>`,
        onclick: () => { this.section = id; localStorage.setItem('sd.section', id); this.render(); } })),
    ]));
    const body = (this[`s_${this.section}`] ?? this.s_connection).call(this);
    const problems = this.problems.length ? h('ul', { class: 'problems' }, ...this.problems.map((p) => h('li', { text: p }))) : null;
    this.content.replaceChildren(...[problems, body].flat().filter(Boolean));
    this.touch();
  }

  // ---------- sections ----------
  s_connection() {
    const d = this.draft;
    const pick = (kind, title, sub) => h('button', { class: d.backend === kind ? 'active' : '', onclick: () => { d.backend = kind; this.render(); this.discover(false); } },
      h('b', { text: title }), h('small', { text: sub }));
    const st = this.app.status;
    const live = st.backend === d.backend;
    return [
      this.header('Connection', 'Choose the production software SteamdeckZ controls. The connection is live-switchable: saving reconnects immediately without restarting the app.'),
      h('div', { class: 'backend-pick' },
        pick('vmix', 'vMix', 'Web Controller API (HTTP 8088) · tally via XML'),
        pick('obs', 'OBS Studio', 'obs-websocket v5 (OBS 28+) · Studio Mode')),
      h('div', { class: 'card' },
        h('h3', {}, h('span', { class: 'grow', text: d.backend === 'obs' ? 'OBS WebSocket' : 'vMix Web Controller' }),
          h('span', { class: 'pill' }, h('i', { class: `dot ${live && st.connected ? 'ok' : 'bad'}` }), live ? (st.connected ? 'Connected' : 'Not connected') : 'Not active — save to switch')),
        d.backend === 'vmix'
          ? h('div', { class: 'grid2' },
            this.field('Host / IP', this.input(d.vmix, 'host', { placeholder: '127.0.0.1' }), 'The vMix PC. Enable Settings → Web Controller in vMix.'),
            this.field('Port', this.input(d.vmix, 'port', { type: 'number', min: 1, max: 65535 })),
            this.field('Tally refresh (ms)', this.input(d.vmix, 'pollMs', { type: 'number', min: 50, max: 2000, step: 10 }), '100–200 ms feels instant on a LAN.'))
          : h('div', { class: 'grid2' },
            this.field('Host / IP', this.input(d.obs, 'host', { placeholder: '127.0.0.1' }), 'Tools → WebSocket Server Settings in OBS.'),
            this.field('Port', this.input(d.obs, 'port', { type: 'number', min: 1, max: 65535 })),
            this.field('Password', h('input', { type: 'password', placeholder: d.obs.hasPassword ? '•••••••• (saved — type to replace)' : 'No password', autocomplete: 'off',
              oninput: (e) => { d.obs.password = e.target.value; this.touch(); } })),
            this.field('CUT transition', this.input(d.obs, 'cutTransition', { list: 'dl-obs-transitions' }), 'Used for CUT and PGM-bus keys.'),
            this.field('Black scene (FTB)', this.input(d.obs, 'blackScene', { list: 'dl-obs-scenes' }), 'An empty black scene that FTB toggles to.'),
            h('div', { class: 'field' }, h('span', { text: 'Force Studio Mode' }), this.toggle(d.obs, 'forceStudioMode'), h('small', { text: 'Gives you a true Preview/Program pair.' })))),
      h('div', { class: 'card' }, h('h3', {}, h('span', { class: 'grow', text: 'Discovery' }), this.refreshBtn()),
        h('p', { class: 'hint', style: { margin: 0 } }, 'Loads the live input / scene list so every name field below offers suggestions. Works for the active connection.')),
    ];
  }

  s_sources() {
    const d = this.draft;
    const rows = d.sources.map((s, i) => h('tr', {},
      h('td', {}, this.input(s, 'id', { width: '110px', parse: (v) => v.toUpperCase().replace(/\s+/g, ''), onChange: (v, old) => this.rename('source', old, v) })),
      h('td', {}, this.input(s, 'label', { width: '130px' })),
      h('td', {}, this.input(s, 'vmix', { list: 'dl-vmix-inputs', parse: vmixVal, placeholder: 'number or title' })),
      h('td', {}, this.input(s, 'obs', { list: 'dl-obs-scenes', placeholder: 'scene name' })),
      h('td', {},
        this.iconBtn('up', 'Move up', () => { if (i) { [d.sources[i - 1], d.sources[i]] = [d.sources[i], d.sources[i - 1]]; this.render(); } }),
        this.iconBtn('down', 'Move down', () => { if (i < d.sources.length - 1) { [d.sources[i + 1], d.sources[i]] = [d.sources[i], d.sources[i + 1]]; this.render(); } }),
        this.iconBtn('trash', 'Remove', () => { d.sources.splice(i, 1); this.render(); }))));
    return [
      this.header('Sources', 'The inputs on your switcher buses. Each source maps to a vMix input (number or title) and an OBS scene, so one layout works with both.', this.refreshBtn()),
      h('div', { class: 'card' },
        h('table', { class: 'list' }, h('thead', {}, h('tr', {}, ...['ID', 'Label', 'vMix input', 'OBS scene', ''].map((t) => h('th', { text: t })))), h('tbody', {}, ...rows)),
        h('div', { style: { marginTop: '12px', display: 'flex', gap: '8px' } },
          h('button', { class: 'btn sm', html: `${icon('plus')} Add source`, onclick: () => { const n = d.sources.length + 1; d.sources.push({ id: `SRC${n}`, label: `SRC ${n}`, vmix: n, obs: '' }); this.render(); } }),
          h('button', { class: 'btn sm ghost', text: 'Import all from vMix/OBS', onclick: () => this.importSources() }))),
    ];
  }

  importSources() {
    const d = this.draft;
    const v = this.disc.vmix, o = this.disc.obs;
    let added = 0;
    if (d.backend === 'vmix' && v) for (const i of v.inputs) {
      if (d.sources.some((s) => String(s.vmix) === String(i.value) || s.vmix === i.title)) continue;
      const id = i.title.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 10) || `IN${i.value}`;
      d.sources.push({ id: d.sources.some((s) => s.id === id) ? `${id}${i.value}` : id, label: i.title.slice(0, 12).toUpperCase(), vmix: i.value, obs: '' }); added++;
    }
    if (d.backend === 'obs' && o) for (const sc of o.scenes) {
      if (d.sources.some((s) => s.obs === sc.name)) continue;
      const id = sc.name.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 10);
      d.sources.push({ id: d.sources.some((s) => s.id === id) ? `${id}${added}` : id, label: sc.name.slice(0, 12).toUpperCase(), vmix: '', obs: sc.name }); added++;
    }
    toast(added ? `Added ${added} source(s)` : 'Nothing new to import — load inputs on the Connection page first');
    this.render();
  }

  s_graphics() {
    const d = this.draft;
    const cards = Object.entries(d.graphics).map(([id, g]) => {
      g.vmix ??= {}; g.obs ??= {}; g.obs.fields ??= {};
      const fieldRows = Object.entries(g.obs.fields).map(([vf, obsInput]) => {
        const holder = { vf, obsInput };
        return h('tr', {},
          h('td', {}, this.input(holder, 'vf', { list: 'dl-vmix-fields', onChange: (v, old) => { g.obs.fields = this.renameKey(g.obs.fields, old, v); } })),
          h('td', {}, this.input(holder, 'obsInput', { list: 'dl-obs-text', onChange: (v) => { g.obs.fields[holder.vf] = v; } })),
          h('td', {}, this.iconBtn('trash', 'Remove field', () => { delete g.obs.fields[vf]; this.render(); })));
      });
      const idHolder = { id };
      return h('div', { class: 'card' },
        h('h3', {}, h('span', { class: 'chip', text: 'DSK' }), h('span', { class: 'grow', text: g.label || id }),
          this.iconBtn('trash', 'Delete graphic', () => { delete d.graphics[id]; this.render(); })),
        h('div', { class: 'grid2' },
          this.field('ID', this.input(idHolder, 'id', { parse: (v) => v.toUpperCase().replace(/\s+/g, ''), onChange: (v) => {
            if (!v || d.graphics[v]) return;
            d.graphics = this.renameKey(d.graphics, id, v); this.rename('graphic', id, v); idHolder.id = v; id = v;
          } })),
          this.field('Label', this.input(g, 'label')),
          this.field('vMix title input', this.input(g.vmix, 'input', { list: 'dl-vmix-inputs', parse: vmixVal })),
          this.field('vMix overlay channel', this.select(g.vmix, 'overlay', [[1, 'Overlay 1'], [2, 'Overlay 2'], [3, 'Overlay 3'], [4, 'Overlay 4']], { number: true })),
          this.field('OBS scene', this.input(g.obs, 'scene', { list: 'dl-obs-scenes' }), 'Scene that holds the graphic (e.g. a GFX scene nested in every camera scene).'),
          this.field('OBS source', this.input(g.obs, 'source', { list: 'dl-obs-sources' }), 'Scene item toggled on/off.')),
        h('div', { style: { marginTop: '14px' } },
          h('div', { class: 'hint', style: { marginBottom: '6px' }, text: 'Text fields — vMix title field → OBS text source (used by CG presets)' }),
          fieldRows.length ? h('table', { class: 'list' }, h('thead', {}, h('tr', {}, h('th', { text: 'vMix field (e.g. Name.Text)' }), h('th', { text: 'OBS text source' }), h('th'))), h('tbody', {}, ...fieldRows)) : null,
          h('button', { class: 'btn sm', style: { marginTop: '6px' }, html: `${icon('plus')} Add text field`, onclick: () => { let n = 'Field.Text', i = 1; while (n in g.obs.fields) n = `Field${++i}.Text`; g.obs.fields[n] = ''; this.render(); } })));
    });
    return [
      this.header('Graphics / DSK', 'Downstream keys: lower thirds, bugs, tickers, full-screen graphics. In vMix they ride an overlay channel; in OBS they are a scene item that is switched on and off.', this.refreshBtn()),
      ...cards,
      h('button', { class: 'btn', html: `${icon('plus')} Add graphic`, onclick: () => { let n = 1; while (d.graphics[`GFX${n}`]) n++; d.graphics[`GFX${n}`] = { label: `GFX ${n}`, vmix: { input: '', overlay: 1 }, obs: { scene: '', source: '', fields: {} } }; this.render(); } }),
    ];
  }

  s_layers() {
    const d = this.draft;
    d.layers ??= {};
    const rows = Object.entries(d.layers).map(([id, l]) => {
      l.vmix ??= {}; l.obs ??= {};
      const idHolder = { id };
      return h('tr', {},
        h('td', {}, this.input(idHolder, 'id', { width: '100px', parse: (v) => v.toUpperCase().replace(/\s+/g, ''), onChange: (v) => {
          if (!v || d.layers[v]) return; d.layers = this.renameKey(d.layers, id, v); this.rename('layer', id, v); id = v; } })),
        h('td', {}, this.input(l, 'label', { width: '120px' })),
        h('td', {}, this.input(l.vmix, 'input', { list: 'dl-vmix-inputs', parse: vmixVal, placeholder: 'input' })),
        h('td', {}, this.select(l.vmix, 'layer', Array.from({ length: 10 }, (_, i) => [i + 1, `Layer ${i + 1}`]), { number: true })),
        h('td', {}, this.input(l.obs, 'scene', { list: 'dl-obs-scenes', placeholder: 'scene' })),
        h('td', {}, this.input(l.obs, 'source', { list: 'dl-obs-sources', placeholder: 'source' })),
        h('td', {}, this.iconBtn('trash', 'Remove', () => { delete d.layers[id]; this.render(); })));
    });
    return [
      this.header('Layers', 'Toggle layers inside a source — PIP boxes, split frames, frames. vMix: MultiView layer of an input. OBS: a scene item inside a scene.', this.refreshBtn()),
      h('div', { class: 'card' },
        rows.length ? h('table', { class: 'list' }, h('thead', {}, h('tr', {}, ...['ID', 'Label', 'vMix input', 'vMix layer', 'OBS scene', 'OBS source', ''].map((t) => h('th', { text: t })))), h('tbody', {}, ...rows))
          : h('div', { class: 'empty-state', text: 'No layers yet.' }),
        h('button', { class: 'btn sm', style: { marginTop: '12px' }, html: `${icon('plus')} Add layer`, onclick: () => { let n = 1; while (d.layers[`LAYER${n}`]) n++; d.layers[`LAYER${n}`] = { label: `LAYER ${n}`, vmix: { input: 1, layer: 1 }, obs: { scene: '', source: '' } }; this.render(); } })),
    ];
  }

  s_cg() {
    const d = this.draft;
    const gOpts = Object.entries(d.graphics).map(([id, g]) => [id, `${g.label} (${id})`]);
    const cards = d.cg.map((c, i) => {
      c.fields ??= {};
      const g = d.graphics[c.graphic];
      const known = Object.keys(g?.obs?.fields ?? {});
      for (const f of known) if (!(f in c.fields)) c.fields[f] = '';
      return h('div', { class: 'card' },
        h('h3', {}, h('span', { class: 'chip', text: `CG ${i + 1}` }), h('span', { class: 'grow', text: c.label }),
          this.iconBtn('up', 'Move up', () => { if (i) { [d.cg[i - 1], d.cg[i]] = [d.cg[i], d.cg[i - 1]]; this.render(); } }),
          this.iconBtn('down', 'Move down', () => { if (i < d.cg.length - 1) { [d.cg[i + 1], d.cg[i]] = [d.cg[i], d.cg[i + 1]]; this.render(); } }),
          this.iconBtn('trash', 'Delete preset', () => { d.cg.splice(i, 1); this.render(); })),
        h('div', { class: 'grid2' },
          this.field('Key label', this.input(c, 'label'), 'Short — it is printed on the key.'),
          this.field('Key sub-label', this.input(c, 'sub')),
          this.field('Graphic', this.select(c, 'graphic', gOpts, { onChange: () => this.render() }))),
        h('div', { class: 'grid2', style: { marginTop: '12px' } },
          ...Object.keys(c.fields).map((f) => this.field(f, this.input(c.fields, f))),
          h('div', { class: 'field' }, h('span', { text: ' ' }), h('button', { class: 'btn sm ghost', text: '+ custom field', onclick: () => { let n = 'Custom.Text', k = 1; while (n in c.fields) n = `Custom${++k}.Text`; c.fields[n] = ''; this.render(); } }))));
    });
    return [
      this.header('CG presets', 'Ready-to-air lower thirds and tickers. Pressing a CG key loads its text into the graphic and arms it; TAKE puts it on/off air. Index numbers are used in key layouts.'),
      ...cards,
      h('button', { class: 'btn', html: `${icon('plus')} Add CG preset`, onclick: () => { d.cg.push({ label: 'NEW', sub: '', graphic: Object.keys(d.graphics)[0] ?? '', fields: {} }); this.render(); } }),
    ];
  }

  // ----- layout editor -----
  keyInfo(k) {
    const d = this.draft;
    const t = this.app.themes.find((x) => x.id === d.appearance?.theme)?.key ?? this.app.themes[0].key;
    if (!k) return { label: 'empty', sub: '', color: null };
    if (k.pgm) return { label: d.sources.find((s) => s.id === k.pgm)?.label ?? k.pgm, sub: 'PGM', color: t.red };
    if (k.pvw) return { label: d.sources.find((s) => s.id === k.pvw)?.label ?? k.pvw, sub: 'PVW', color: t.green };
    if (k.do) return { label: (ACTIONS[k.do] ?? k.do).split(' ')[0], sub: 'ACTION', color: t.amber };
    if (k.gfx) return { label: d.graphics[k.gfx]?.label ?? k.gfx, sub: 'DSK', color: t.orange };
    if (k.layer) return { label: d.layers?.[k.layer]?.label ?? k.layer, sub: 'LAYER', color: t.orange };
    if (k.cg !== undefined) return { label: d.cg[k.cg]?.label ?? `CG ${k.cg + 1}`, sub: 'CG', color: t.blue };
    if (k.page) return { label: k.page.toUpperCase(), sub: 'PAGE', color: t.text };
    return { label: '?', sub: '', color: null };
  }

  grid(pageId, size) {
    const page = this.draft.pages[pageId];
    const [R, C] = GRID_DIMS[size] ?? [4, 8];
    page[size] ??= [];
    const g = page[size];
    for (let r = 0; r < R; r++) { g[r] ??= []; for (let c = 0; c < C; c++) if (g[r][c] === undefined) g[r][c] = null; g[r].length = C; }
    g.length = R;
    return g;
  }

  s_layouts() {
    const d = this.draft;
    const pages = Object.keys(d.pages);
    if (!d.pages[this.lay.page]) this.lay.page = pages[0];
    const page = d.pages[this.lay.page];
    const sizes = Object.keys(page).sort((a, b) => b - a);
    if (!page[this.lay.size]) this.lay.size = sizes[0] ?? '32';
    const size = this.lay.size;
    const g = this.grid(this.lay.page, size);
    const [R, C] = GRID_DIMS[size] ?? [4, 8];

    const cells = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const k = g[r][c];
      const info = this.keyInfo(k);
      const sel = this.lay.sel && this.lay.sel[0] === r && this.lay.sel[1] === c;
      const el = h('div', { class: `lay-key${k ? '' : ' empty'}${sel ? ' sel' : ''}`, draggable: 'true',
        onclick: () => { this.lay.sel = [r, c]; this.render(); },
        ondragstart: (e) => e.dataTransfer.setData('text/plain', `${r},${c}`),
        ondragover: (e) => { e.preventDefault(); el.classList.add('drop'); },
        ondragleave: () => el.classList.remove('drop'),
        ondrop: (e) => { e.preventDefault(); const [r2, c2] = e.dataTransfer.getData('text/plain').split(',').map(Number); [g[r][c], g[r2][c2]] = [g[r2][c2], g[r][c]]; this.lay.sel = [r, c]; this.render(); },
      }, info.label, info.sub ? h('small', { text: info.sub }) : null);
      if (info.color) { el.style.borderColor = info.color; el.style.background = `color-mix(in srgb, ${info.color} 16%, var(--card))`; }
      cells.push(el);
    }

    const newPage = { name: '' };
    const pageBar = h('div', { class: 'card' },
      h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' } },
        h('div', { class: 'seg' }, ...pages.map((p) => h('button', { class: p === this.lay.page ? 'active' : '', text: p, onclick: () => { this.lay.page = p; this.lay.sel = null; this.render(); } }))),
        h('div', { class: 'seg' }, ...['32', '15', '8', '6'].map((s) => h('button', { class: s === size ? 'active' : '', text: `${s} keys${page[s] ? '' : ' +'}`, onclick: () => { this.lay.size = s; this.lay.sel = null; this.grid(this.lay.page, s); this.render(); } }))),
        h('span', { style: { flex: '1' } }),
        h('input', { type: 'text', placeholder: 'new page name', style: { width: '150px' }, oninput: (e) => (newPage.name = e.target.value.trim().toLowerCase().replace(/\s+/g, '-')) }),
        h('button', { class: 'btn sm', text: 'Add page', onclick: () => { if (!newPage.name || d.pages[newPage.name]) return toast('Enter a unique page name', 'error'); d.pages[newPage.name] = { 32: [] }; this.lay.page = newPage.name; this.lay.size = '32'; this.render(); } }),
        pages.length > 1 ? h('button', { class: 'btn sm danger', text: 'Delete page', onclick: () => { delete d.pages[this.lay.page]; this.lay.page = null; this.render(); } }) : null,
        sizes.length > 1 ? h('button', { class: 'btn sm ghost', text: `Remove ${size}-key layout`, onclick: () => { delete page[size]; this.lay.size = null; this.render(); } }) : null));

    return [
      this.header('Key layouts', 'Design each page for every Stream Deck size. Click a key to assign it, drag keys to swap. Decks automatically use the layout matching their key count; the touch panel lets you pick.'),
      pageBar,
      h('div', { class: 'lay-wrap' },
        h('div', { class: 'lay-grid', style: { gridTemplateColumns: `repeat(${C}, minmax(0, 1fr))` } }, ...cells),
        h('div', { class: 'inspector' }, this.inspector(g, R, C))),
    ];
  }

  inspector(g, R, C) {
    const d = this.draft;
    if (!this.lay.sel) return h('div', { class: 'card' }, h('h3', { text: 'Key' }), h('p', { class: 'hint', text: 'Select a key on the left to edit it.' }));
    const [r, c] = this.lay.sel;
    const k = g[r][c];
    const type = !k ? '' : k.pgm ? 'pgm' : k.pvw ? 'pvw' : k.do ? 'do' : k.gfx ? 'gfx' : k.layer ? 'layer' : k.cg !== undefined ? 'cg' : k.page ? 'page' : '';
    const setType = (t) => {
      const first = { pgm: d.sources[0]?.id, pvw: d.sources[0]?.id, do: 'cut', gfx: Object.keys(d.graphics)[0], layer: Object.keys(d.layers ?? {})[0], cg: 0, page: Object.keys(d.pages)[0] }[t];
      g[r][c] = t ? { [t]: first } : null;
      this.touch(); this.render();
    };
    const targets = {
      pgm: d.sources.map((s) => [s.id, s.label]), pvw: d.sources.map((s) => [s.id, s.label]),
      do: Object.entries(ACTIONS), gfx: Object.entries(d.graphics).map(([id, x]) => [id, x.label]),
      layer: Object.entries(d.layers ?? {}).map(([id, x]) => [id, x.label]), cg: d.cg.map((x, i) => [i, `${i + 1}. ${x.label}`]),
      page: Object.keys(d.pages).map((p) => [p, p]),
    }[type];
    const holder = k ? { v: k[type] } : null;
    const fillRow = (bus) => { d.sources.slice(0, C).forEach((s, i) => (g[r][i] = { [bus]: s.id })); this.render(); };
    return h('div', { class: 'card' },
      h('h3', { text: `Key · row ${r + 1}, col ${c + 1}` }),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        this.field('Function', this.select({ t: type }, 't', [['', '— Empty —'], ['pgm', 'Program bus (cut to air)'], ['pvw', 'Preview bus'], ['do', 'Transition / action'], ['gfx', 'Graphic / DSK toggle'], ['layer', 'Layer toggle'], ['cg', 'CG preset'], ['page', 'Go to page']], { onChange: setType })),
        targets ? this.field('Target', this.select(holder, 'v', targets, { number: type === 'cg', onChange: (v) => { g[r][c] = { [type]: v }; this.render(); } })) : null,
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          h('button', { class: 'btn sm', text: 'Clear key', onclick: () => { g[r][c] = null; this.render(); } }),
          h('button', { class: 'btn sm ghost', text: 'Fill row: PGM bus', onclick: () => fillRow('pgm') }),
          h('button', { class: 'btn sm ghost', text: 'Fill row: PVW bus', onclick: () => fillRow('pvw') }))));
  }

  s_decks() {
    const d = this.draft;
    d.decks ??= [];
    d.dials ??= [null, null, null, null];
    const connected = this.app.status.decks ?? [];
    const pages = Object.keys(d.pages).map((p) => [p, p]);
    const serials = [['*', 'Any deck (in plug-in order)'], ...connected.map((x) => [x.serial, `${x.model} · ${x.serial}`])];
    for (const e of d.decks) if (!serials.some(([v]) => v === e.serial)) serials.push([e.serial, `${e.serial} (not connected)`]);
    const rows = d.decks.map((e, i) => h('tr', {},
      h('td', { style: { fontWeight: 700, color: 'var(--muted)' }, text: `#${i + 1}` }),
      h('td', {}, this.select(e, 'serial', serials)),
      h('td', {}, this.select(e, 'page', pages)),
      h('td', {}, h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } },
        h('input', { type: 'range', min: 10, max: 100, value: e.brightness ?? 70, oninput: (ev) => { e.brightness = Number(ev.target.value); ev.target.nextSibling.textContent = `${e.brightness}%`; this.touch(); } }),
        h('span', { style: { width: '40px' }, text: `${e.brightness ?? 70}%` }))),
      h('td', {}, this.iconBtn('trash', 'Remove', () => { d.decks.splice(i, 1); this.render(); }))));
    const dialRoles = [['', '— none —'], ['tbar', 'T-bar (turn) · AUTO (press)'], ['pvwScroll', 'Scroll preview (turn) · CUT (press)']];
    return [
      this.header('Stream Decks', 'Plug in as many Stream Decks as you like — XL, MK.2, +, Mini, Neo. Each one gets a page. Pin a page to a specific deck by serial, or use “Any deck” to fill in plug-in order. Quit the Elgato Stream Deck app while SteamdeckZ runs; it holds the USB device.'),
      h('div', { class: 'card' }, h('h3', { text: 'Connected now' }),
        connected.length ? h('table', { class: 'list' }, h('thead', {}, h('tr', {}, ...['Model', 'Serial', 'Keys', 'Showing page'].map((t) => h('th', { text: t })))),
          h('tbody', {}, ...connected.map((x) => h('tr', {}, h('td', { text: x.model }), h('td', {}, h('code', { text: x.serial })), h('td', { text: x.keys }), h('td', {}, h('span', { class: 'chip', text: x.page }))))))
          : h('div', { class: 'empty-state', text: 'No Stream Deck detected — the touch panel works on its own. Plug one in at any time; it is picked up automatically.' })),
      h('div', { class: 'card' }, h('h3', { text: 'Assignments' }),
        h('table', { class: 'list' }, h('thead', {}, h('tr', {}, ...['', 'Device', 'Page', 'Brightness', ''].map((t) => h('th', { text: t })))), h('tbody', {}, ...rows)),
        h('button', { class: 'btn sm', style: { marginTop: '12px' }, html: `${icon('plus')} Add assignment`, onclick: () => { d.decks.push({ serial: '*', page: Object.keys(d.pages)[0], brightness: 70 }); this.render(); } })),
      h('div', { class: 'card' }, h('h3', { text: 'Stream Deck + dials' }),
        h('div', { class: 'grid2' }, ...[0, 1, 2, 3].map((i) => this.field(`Dial ${i + 1}`, this.select(d.dials, i, dialRoles, { nullable: true }))))),
    ];
  }

  s_appearance() {
    const d = this.draft;
    d.appearance ??= {};
    const cur = d.appearance.theme ?? 'broadcast-dark';
    return [
      this.header('Themes', 'Applies to this app, every touch panel and the keys on your Stream Decks. Tally colors stay red for Program and green for Preview in every theme.'),
      h('div', { class: 'themes' }, ...this.app.themes.map((t) => h('button', { class: `theme${t.id === cur ? ' active' : ''}`,
        onclick: () => { d.appearance.theme = t.id; applyTheme(t.id); this.render(); } },
        h('div', { class: 'mini', style: { background: t.key.base } },
          ...[t.key.red, t.key.green, t.key.amber, t.key.orange, t.key.idle, t.key.blue, t.key.idle, t.key.amber].map((col) => h('i', { style: { background: col } }))),
        h('b', { text: t.name })))),
      h('p', { class: 'hint', style: { marginTop: '16px' } }, 'Typeface: Outfit (SIL Open Font License), matching the Broadcast Activity web app.'),
    ];
  }

  s_network() {
    const d = this.draft;
    const pages = Object.keys(d.pages).map((p) => [p, p]);
    return [
      this.header('Panel & network', 'The touch panel is served by SteamdeckZ itself, so any tablet or phone on the same network can be a control surface.'),
      h('div', { class: 'card' }, h('h3', { text: 'Open on a tablet' }),
        d.panel.lan && this.app.lan.length ? h('div', { class: 'urls' }, ...this.app.lan.map((u) => h('code', { text: u })))
          : h('div', { class: 'empty-state', text: 'LAN access is off — enable it below.' })),
      h('div', { class: 'card' },
        h('div', { class: 'toggle-row' }, h('div', {}, h('b', { text: 'Allow LAN panels' }), h('small', { text: 'Tablets and other computers can use the touch panel. Requires restart.' })), this.toggle(d.panel, 'lan')),
        h('div', { class: 'toggle-row' }, h('div', {}, h('b', { text: 'Allow settings from LAN' }), h('small', { text: 'Off = settings can only be changed on this computer. Recommended off during shows.' })), this.toggle(d.panel, 'allowRemoteConfig'))),
      h('div', { class: 'card' }, h('div', { class: 'grid2' },
        this.field('Panel port', this.input(d.panel, 'port', { type: 'number', min: 1024, max: 65535 }), 'Requires restart.'),
        this.field('Default page', this.select(d.panel, 'page', pages)),
        this.field('Default layout size', this.select(d.panel, 'size', [['32', 'XL · 32 keys'], ['15', 'MK.2 · 15 keys'], ['8', '+ · 8 keys'], ['6', 'Mini · 6 keys']])))),
    ];
  }

  s_backup() {
    let confirmReset = false;
    const ta = h('textarea', { spellcheck: false, value: JSON.stringify(this.draft, null, 2) });
    return [
      this.header('Backup & JSON', 'Export your show setup to move it to another machine, keep versions per program, or edit everything as JSON.'),
      h('div', { class: 'card' }, h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } },
        h('a', { class: 'btn', href: '/api/config/export', download: 'steamdeckz-config.json', text: '⬇ Export config' }),
        h('label', { class: 'btn', text: '⬆ Import config…' }, h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
          try { const cfg = JSON.parse(await e.target.files[0].text()); this.draft = { ...cfg, obs: { ...cfg.obs, hasPassword: this.app.config.obs.hasPassword } }; this.render(); toast('Imported — review and Save & apply', 'ok'); }
          catch (err) { toast(`Not a valid config file: ${err.message}`, 'error'); }
        } })),
        h('button', { class: 'btn danger', text: 'Reset to defaults', onclick: async (e) => {
          if (!confirmReset) { confirmReset = true; e.target.textContent = 'Click again to reset everything'; return; }
          const r = await (await fetch('/api/config/reset', { method: 'POST' })).json();
          this.app.config = r.config; this.draft = clone(r.config); applyTheme(r.config.appearance?.theme); this.render(); toast('Defaults restored', 'ok');
        } }))),
      h('div', { class: 'card' }, h('h3', {}, h('span', { class: 'grow', text: 'Raw config (draft)' }),
        h('button', { class: 'btn sm', text: 'Apply JSON to draft', onclick: () => {
          try { this.draft = JSON.parse(ta.value); this.render(); toast('Applied to draft — Save & apply to go live', 'ok'); }
          catch (err) { toast(`JSON error: ${err.message}`, 'error'); }
        } })), ta),
    ];
  }

  logLine(e) { return h('div', { class: e.level }, h('time', { text: new Date(e.t).toLocaleTimeString([], { hour12: false }) }), e.msg); }
  s_logs() {
    const box = h('div', { class: 'log' }, ...this.app.logs.map((e) => this.logLine(e)));
    setTimeout(() => (box.scrollTop = box.scrollHeight));
    return [this.header('Activity log', `Connections, devices and errors. SteamdeckZ ${this.app.version ?? ''}`), box];
  }
}
