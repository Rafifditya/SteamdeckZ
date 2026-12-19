// SteamdeckZ UI shell: live touch panel + settings host.
import { Settings } from './settings.js';

const $ = (s, el = document) => el.querySelector(s);
const params = new URLSearchParams(location.search);
if (params.get('mac')) { document.body.classList.add('mac'); document.documentElement.style.setProperty('--top-pad', '6px'); }

export const app = {
  config: null, themes: [], status: {}, logs: [], canConfigure: false, lan: [],
  page: localStorage.getItem('sd.page'), size: localStorage.getItem('sd.size'),
  ws: null, settings: null,
};

// ---------- theme ----------
export function applyTheme(id) {
  const t = app.themes.find((x) => x.id === id) ?? app.themes[0];
  if (!t) return;
  const r = document.documentElement.style;
  const ui = t.ui;
  r.setProperty('--bg', ui.bg); r.setProperty('--panel', ui.panel); r.setProperty('--card', ui.card);
  r.setProperty('--line', ui.line); r.setProperty('--text', ui.text); r.setProperty('--muted', ui.muted);
  r.setProperty('--primary', ui.primary); r.setProperty('--primary-text', ui.primaryText);
  r.setProperty('--red', t.key.red); r.setProperty('--green', t.key.green); r.setProperty('--amber', t.key.amber); r.setProperty('--orange', t.key.orange);
  document.documentElement.toggleAttribute('data-light', !!t.key.light);
}

// ---------- toasts ----------
export function toast(msg, level = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${level}`;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), level === 'error' ? 6000 : 3000);
}

// ---------- websocket ----------
function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  app.ws = ws;
  ws.onopen = () => subscribe();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === 'state') { app.status = m.status; app.page = m.page; renderStatus(); renderDeck(m.grid); renderTabs(); }
    else if (m.type === 'log') { app.logs.push(m.entry); if (app.logs.length > 300) app.logs.shift(); app.settings?.onLog(m.entry); if (m.entry.level === 'error') toast(m.entry.msg, 'error'); }
    else if (m.type === 'config') { app.config = m.config; applyTheme(app.config.appearance?.theme); app.settings?.onRemoteConfig(m.config); renderTabs(); }
    else if (m.type === 'toast') toast(m.msg, m.level);
  };
  ws.onclose = () => { app.status = { ...app.status, connected: false, engineDown: true }; renderStatus(); setTimeout(connect, 1500); };
}
export const send = (m) => app.ws?.readyState === 1 && app.ws.send(JSON.stringify(m));
function subscribe() { send({ type: 'subscribe', page: app.page, size: app.size }); }

// ---------- status bar ----------
function renderStatus() {
  const s = app.status;
  $('#backendName').textContent = s.backend === 'obs' ? 'OBS Studio' : 'vMix';
  $('#roPgm').textContent = s.program || '—';
  $('#roPvw').textContent = s.preview || '—';
  const conn = $('#pillConn');
  conn.querySelector('.dot').className = `dot ${s.connected ? 'ok' : 'bad'}`;
  conn.querySelector('span').textContent = s.engineDown ? 'Engine offline' : s.connected ? 'Connected' : 'Offline';
  $('#pillDecks span').textContent = s.decks?.length ?? 0;
  $('#pillDecks').title = (s.decks ?? []).map((d) => `${d.model} · ${d.serial} → ${d.page}`).join('\n') || 'No Stream Deck connected — using touch panel';
  $('#pillRec').hidden = !s.rec;
  $('#pillLive').hidden = !s.stream;
}

// ---------- panel ----------
function renderTabs() {
  if (!app.config) return;
  const pages = Object.keys(app.config.pages);
  $('#pageTabs').replaceChildren(...pages.map((p) => {
    const b = document.createElement('button');
    b.textContent = p; b.className = p === app.page ? 'active' : '';
    b.onclick = () => { app.page = p; localStorage.setItem('sd.page', p); subscribe(); };
    return b;
  }));
  const sizes = [...new Set(pages.flatMap((p) => Object.keys(app.config.pages[p])))].sort((a, b) => b - a);
  const names = { 32: 'XL · 32', 15: 'MK.2 · 15', 8: '+ · 8', 6: 'Mini · 6' };
  $('#sizeTabs').replaceChildren(...sizes.map((s) => {
    const b = document.createElement('button');
    b.textContent = names[s] ?? `${s} keys`; b.className = String(s) === String(app.size) ? 'active' : '';
    b.onclick = () => { app.size = s; localStorage.setItem('sd.size', s); subscribe(); renderTabs(); };
    return b;
  }));
}

let lastGrid = '';
function renderDeck(grid) {
  const sig = JSON.stringify(grid);
  if (sig === lastGrid) return;
  lastGrid = sig;
  const deck = $('#deck');
  const cols = Math.max(1, ...grid.map((r) => r.length));
  deck.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  // keep keys square while fitting the available height
  const fit = () => {
    const rows = grid.length || 1;
    const h = deck.clientHeight - 36, w = deck.clientWidth - 36;
    const size = Math.min(w / cols, h / rows);
    deck.style.gridTemplateColumns = `repeat(${cols}, ${Math.max(40, size - 12)}px)`;
    deck.style.justifyContent = 'center';
  };
  const els = [];
  grid.forEach((row, r) => {
    for (let c = 0; c < cols; c++) {
      const v = row[c] ?? { kind: 'blank' };
      const el = document.createElement('button');
      el.className = `key ${v.kind}${v.on ? ' on' : ''}${v.air && v.kind === 'pvw' ? ' air' : ''}`;
      if (v.kind !== 'blank') {
        el.style.setProperty('--kbg', v.bg); el.style.setProperty('--kfg', v.fg); el.style.setProperty('--edge', v.edge);
        el.innerHTML = `<span class="l"></span><span class="s"></span>`;
        el.querySelector('.l').textContent = v.label;
        el.querySelector('.s').textContent = v.sub ?? '';
        el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('pressed'); send({ type: 'press', row: r, col: c }); navigator.vibrate?.(8); });
        const up = () => el.classList.remove('pressed');
        el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up);
      } else el.disabled = true;
      els.push(el);
    }
  });
  deck.replaceChildren(...els);
  fit();
  deck._fit = fit;
}
window.addEventListener('resize', () => $('#deck')._fit?.());

// T-bar: drag down→up to transition; springs back like a hardware fader when released at the top.
function setupTbar() {
  const track = $('#tbar .track'), fill = $('#tbar .fill'), handle = $('#tbar .handle'), val = $('#tbar .val');
  let dragging = false, pos = 0, lastSent = 0;
  const draw = () => { fill.style.height = `calc(${pos * 100}% - 6px)`; handle.style.bottom = `calc(${pos} * (100% - 26px))`; val.textContent = `${Math.round(pos * 100)}%`; };
  const at = (e) => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)); };
  track.addEventListener('pointerdown', (e) => { dragging = true; track.setPointerCapture(e.pointerId); pos = at(e); draw(); });
  track.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    pos = at(e); draw();
    const now = performance.now();
    if (now - lastSent > 33) { lastSent = now; send({ type: 'tbar', value: pos }); }
  });
  track.addEventListener('pointerup', () => {
    dragging = false;
    send({ type: 'tbar', value: pos >= 0.97 ? 1 : pos });
    if (pos >= 0.97) { pos = 0; draw(); }
  });
  draw();
}

// Keyboard: 1–9 preview, Shift+1–9 program, Space cut, Enter auto.
function setupKeyboard() {
  window.addEventListener('keydown', (e) => {
    if (!$('#panelView').classList.contains('active') || e.target.closest('input,textarea,select')) return;
    const srcs = app.config?.sources ?? [];
    const digit = e.code.match(/^Digit([1-9])$/)?.[1];
    if (digit && srcs[digit - 1]) { send({ type: 'key', key: e.shiftKey ? { pgm: srcs[digit - 1].id } : { pvw: srcs[digit - 1].id } }); e.preventDefault(); }
    else if (e.code === 'Space') { send({ type: 'key', key: { do: 'cut' } }); e.preventDefault(); }
    else if (e.code === 'Enter') { send({ type: 'key', key: { do: 'auto' } }); e.preventDefault(); }
  });
}

// ---------- tabs ----------
function showView(name) {
  document.querySelectorAll('#mainTabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $('#panelView').classList.toggle('active', name === 'panel');
  $('#settingsView').classList.toggle('active', name === 'settings');
  if (name === 'settings') app.settings.show();
  if (name === 'panel') setTimeout(() => $('#deck')._fit?.(), 0);
}

function tick() {
  const d = new Date();
  $('#clock').textContent = d.toLocaleTimeString([], { hour12: false });
}

async function boot() {
  const b = await (await fetch('/api/bootstrap')).json();
  Object.assign(app, { config: b.config, themes: b.themes, status: b.status, logs: b.logs, canConfigure: b.canConfigure, lan: b.lan, version: b.version });
  app.page = app.config.pages[app.page] ? app.page : app.config.panel.page;
  app.size = app.size ?? app.config.panel.size;
  applyTheme(app.config.appearance?.theme);
  renderStatus(); renderTabs();
  app.settings = new Settings(app, $('#snav'), $('#scontent'));
  document.querySelectorAll('#mainTabs button').forEach((b) => (b.onclick = () => showView(b.dataset.view)));
  if (matchMedia('(pointer: coarse)').matches) $('#kbdHint').hidden = true;
  setupTbar(); setupKeyboard();
  connect();
  tick(); setInterval(tick, 1000);
}
boot().catch((e) => { document.body.innerHTML = `<div class="locked"><div><b>SteamdeckZ engine not reachable</b>${e.message}</div></div>`; });
