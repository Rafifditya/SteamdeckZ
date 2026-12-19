/* SteamdeckZ property inspector — Stream Deck PI WebSocket protocol, no dependencies. */
const DEFAULT_GLOBAL = { backend: 'vmix', vmixHost: '127.0.0.1', vmixPort: 8088, obsHost: '127.0.0.1', obsPort: 4455, obsPassword: '', cutTransition: 'Cut', blackScene: 'BLACK', theme: 'broadcast-dark' };
const PREFIX = 'id.co.scm.steamdeckz.';
let ws, uuid, action, kind, settings = {}, global = { ...DEFAULT_GLOBAL };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

function send(event, extra = {}) { ws?.readyState === 1 && ws.send(JSON.stringify({ event, context: uuid, ...extra })); }
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const saveSettings = debounce(() => send('setSettings', { payload: settings }), 150);
const saveGlobal = debounce(() => send('setGlobalSettings', { payload: global }), 250);

// Entry point called by the Stream Deck app.
// eslint-disable-next-line no-unused-vars
function connectElgatoStreamDeckSocket(port, inUUID, registerEvent, info, actionInfo) {
  uuid = inUUID;
  const a = JSON.parse(actionInfo);
  action = a.action; kind = action.replace(PREFIX, ''); settings = a.payload?.settings ?? {};
  ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.onopen = () => {
    ws.send(JSON.stringify({ event: registerEvent, uuid }));
    send('getGlobalSettings');
    discover();
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.event === 'didReceiveGlobalSettings') { global = { ...DEFAULT_GLOBAL, ...(m.payload?.settings ?? {}) }; render(); }
    else if (m.event === 'didReceiveSettings') { settings = m.payload?.settings ?? {}; render(); }
    else if (m.event === 'sendToPropertyInspector' && m.payload?.cmd === 'discover') onDiscover(m.payload.data);
  };
  render();
}

function discover() { send('sendToPlugin', { action, payload: { cmd: 'discover' } }); }
const rediscover = debounce(discover, 1200);

function fill(id, items) { $(id).innerHTML = items.map(([v, l]) => `<option value="${String(v).replace(/"/g, '&quot;')}">${l ?? ''}</option>`).join(''); }
function onDiscover(d = {}) {
  $('#dot').className = `dot${d.connected ? ' ok' : ''}`;
  $('#statusText').textContent = d.connected
    ? `Connected to ${d.backend === 'obs' ? 'OBS' : 'vMix'}`
    : `${global.backend === 'obs' ? 'OBS' : 'vMix'} not reachable${d.error ? ' — ' + d.error : ''} · check Connection below`;
  if (!d.connected) { $('#conn').open = true; return; }
  if (d.kind === 'vmix') {
    const ins = (d.inputs ?? []).map((i) => [i.value, `#${i.value} ${i.title}`]);
    fill('#dlSources', ins); fill('#dlVmixInputs', ins);
    fill('#dlVmixFields', [...new Set((d.inputs ?? []).flatMap((i) => i.fields))].map((f) => [f]));
  } else if (d.kind === 'obs') {
    const sc = (d.scenes ?? []).map((s) => [s.name]);
    fill('#dlSources', sc); fill('#dlObsScenes', sc);
    const scene = settings.obsScene;
    const srcs = (d.scenes ?? []).filter((s) => !scene || s.name === scene).flatMap((s) => s.sources);
    fill('#dlObsSources', [...new Set(srcs)].map((x) => [x]));
    fill('#dlObsText', (d.textInputs ?? []).map((x) => [x]));
    fill('#dlObsTransitions', (d.transitions ?? []).map((x) => [x]));
  }
}

function render() {
  // show only what belongs to this action and the active software
  $$('[data-for]').forEach((el) => (el.hidden = !el.dataset.for.split(' ').includes(kind)));
  $$('[data-backend]').forEach((el) => (el.hidden = el.dataset.backend !== global.backend));
  $$('[data-gbackend]').forEach((el) => (el.hidden = el.dataset.gbackend !== global.backend));
  $('#srcLabel').textContent = global.backend === 'obs' ? 'Scene' : 'vMix input';
  $$('#backendSeg button').forEach((b) => b.classList.toggle('on', b.dataset.b === global.backend));

  $$('[data-s]').forEach((el) => {
    const k = el.dataset.s;
    if (document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = !!settings[k];
    else el.value = settings[k] ?? (k === 'overlay' || k === 'layer' ? '1' : '');
  });
  $$('[data-g]').forEach((el) => { if (document.activeElement !== el) el.value = global[el.dataset.g] ?? ''; });
  renderFields();
}

function renderFields() {
  const box = $('#fields');
  if (kind !== 'cg') return;
  const fields = settings.fields ?? [];
  const obs = global.backend === 'obs';
  box.innerHTML = '';
  fields.forEach((f, i) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<label>${i === 0 ? 'Fields' : ''}</label><div class="ctl frow">
      <input type="text" class="fn" list="${obs ? 'dlObsText' : 'dlVmixFields'}" placeholder="${obs ? 'OBS text source' : 'Name.Text'}" style="flex:0 0 42%">
      <input type="text" class="fv" placeholder="text">
      <button class="x" title="Remove">✕</button></div>`;
    const fn = row.querySelector('.fn'), fv = row.querySelector('.fv');
    fn.value = obs ? (f.obs || f.name || '') : (f.name || '');
    fv.value = f.value ?? '';
    fn.oninput = () => { if (obs) { f.obs = fn.value; f.name = fn.value; } else f.name = fn.value; saveSettings(); };
    fv.oninput = () => { f.value = fv.value; saveSettings(); };
    row.querySelector('.x').onclick = () => { fields.splice(i, 1); settings.fields = fields; saveSettings(); renderFields(); };
    box.append(row);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  $('[data-s="layer"]').innerHTML = Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}">Layer ${i + 1}</option>`).join('');
  $$('[data-s]').forEach((el) => {
    const ev = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      const k = el.dataset.s;
      settings[k] = el.type === 'checkbox' ? el.checked : el.value;
      saveSettings();
      if (k === 'obsScene') rediscover();
    });
  });
  $$('[data-g]').forEach((el) => {
    const ev = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      global[el.dataset.g] = el.type === 'number' ? Number(el.value) : el.value;
      saveGlobal(); rediscover();
    });
  });
  $$('#backendSeg button').forEach((b) => (b.onclick = () => { global.backend = b.dataset.b; saveGlobal(); render(); rediscover(); }));
  $('#addField').onclick = () => {
    settings.fields = settings.fields ?? [];
    settings.fields.push(global.backend === 'obs' ? { name: '', obs: '', value: '' } : { name: settings.fields.length ? 'Title.Text' : 'Name.Text', value: '' });
    saveSettings(); renderFields();
  };
  $('#refresh').onclick = discover;
});
