import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createMockVmix } from '../../test/mock-vmix.js';
import { createMockObs } from '../../test/mock-obs.js';
import { Engine, PREFIX } from '../src/engine.js';
import { initRenderer, keyImage, keySvg } from '../src/keyimage.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await wait(20); } throw new Error('timeout'); };
const fakeAction = (id, kind) => ({ id, manifestId: PREFIX + kind, images: [], feedback: [], alerts: 0,
  setImage(i) { this.images.push(i); return Promise.resolve(); }, setFeedback(f) { this.feedback.push(f); return Promise.resolve(); },
  showAlert() { this.alerts++; return Promise.resolve(); } });

let mock, engine, views;
before(async () => {
  await initRenderer(path.resolve('id.co.scm.steamdeckz.sdPlugin/assets'));
  mock = createMockVmix();
  await new Promise((r) => mock.server.listen(0, r));
  views = new Map();
  engine = new Engine({ render: (v) => { const img = keyImage(v); views.set(img, v); return img; } });
  engine.setGlobal({ backend: 'vmix', vmixHost: '127.0.0.1', vmixPort: mock.server.address().port });
  await until(() => engine.backend.connected && engine.backend.raw);
});
after(() => { engine.stop(); mock.server.close(); });
const lastView = (a) => views.get(a.images.at(-1));

test('renders PNG key images with Outfit', () => {
  const img = keyImage({ kind: 'pgm', label: 'CAM 1', sub: 'PGM', bg: '#e01b24', fg: '#fff', edge: '#f55', on: true, base: '#000' });
  assert.match(img, /^data:image\/png;base64,/);
  assert.ok(Buffer.from(img.split(',')[1], 'base64').length > 1500);
  const svg = keySvg({ kind: 'cg', label: 'A & B <x>', sub: 's', bg: '#000000', fg: '#fff', edge: '#111' }); assert.match(svg, /&amp;/); assert.match(svg, /&lt;x&gt;/); assert.doesNotMatch(svg, /<x>/);
});

test('unconfigured key shows SET UP and alerts on press', async () => {
  const a = fakeAction('u1', 'program');
  engine.appear(a, {});
  await until(() => a.images.length);
  assert.equal(lastView(a).label, 'SET UP');
  await engine.press('u1');
  assert.equal(a.alerts, 1);
  engine.disappear('u1');
});

test('program/preview tally with vMix input titles as default labels', async () => {
  const pgm = fakeAction('p1', 'program'), pvw = fakeAction('v2', 'preview'), pvw3 = fakeAction('v3', 'preview');
  engine.appear(pgm, { source: '1' }); engine.appear(pvw, { source: '2' }); engine.appear(pvw3, { source: 'Camera 3', label: 'WIDE' });
  await until(() => lastView(pgm)?.on && lastView(pvw)?.on);
  assert.equal(lastView(pgm).label, 'CAMERA 1');
  assert.equal(lastView(pvw3).label, 'WIDE');
  await engine.press('v3');
  await until(() => lastView(pvw3)?.on && !lastView(pvw)?.on);
});

test('CUT / AUTO keys', async () => {
  const cut = fakeAction('c', 'cut'), auto = fakeAction('a', 'auto');
  engine.appear(cut, {}); engine.appear(auto, {});
  await engine.press('c');
  await until(() => mock.st.active === 3);
  await engine.press('a');
  await until(() => mock.st.active === 1);
});

test('CG load + TAKE across keys, DSK tally', async () => {
  const cg = fakeAction('cg1', 'cg'), take = fakeAction('t', 'take'), dsk = fakeAction('d', 'dsk');
  engine.appear(cg, { label: 'BUDI', sub: 'Reporter', vmixInput: 'LowerThird', overlay: '1', fields: [{ name: 'Name.Text', value: 'Budi Santoso' }, { name: 'Title.Text', value: 'Reporter' }] });
  engine.appear(take, {});
  engine.appear(dsk, { label: 'LOWER 3RD', vmixInput: 'LowerThird', overlay: '1' });
  await engine.press('cg1');
  await until(() => lastView(cg)?.on);
  assert.equal(mock.st.inputs[7].texts['Name.Text'], 'Budi Santoso');
  assert.equal(lastView(take).sub, 'BUDI');
  await engine.press('t');
  await until(() => lastView(dsk)?.on && lastView(cg)?.sub === 'ON AIR');
});

test('take-on-press puts CG straight to air', async () => {
  mock.st.overlays[2] = null;
  const cg = fakeAction('cg2', 'cg');
  engine.appear(cg, { label: 'TICK', vmixInput: 'Ticker', overlay: '2', takeOnPress: true, fields: [{ name: 'Message.Text', value: 'Hello' }] });
  await engine.press('cg2');
  await until(() => mock.st.overlays[2] === 10);
});

test('settings change updates the key immediately', async () => {
  const k = fakeAction('s1', 'program');
  engine.appear(k, { source: '4' });
  await until(() => lastView(k)?.label === 'CAMERA 4');
  engine.updateSettings(k, { source: '4', label: 'JIB' });
  await until(() => lastView(k)?.label === 'JIB');
});

test('dial: T-bar feedback, completes transition, push = AUTO', async () => {
  const d = fakeAction('dial', 'tbar');
  engine.appear(d, {});
  const pvw = mock.st.preview;
  for (let i = 0; i < 30; i++) engine.rotate('dial', 1);
  await until(() => mock.st.active === pvw);
  await until(() => d.feedback.length > 0);
  assert.equal(d.feedback.at(-1).title, 'T-BAR');
});

test('theme switch redraws keys', async () => {
  const k = fakeAction('th', 'cut');
  engine.appear(k, {});
  await until(() => k.images.length);
  const before = lastView(k).bg;
  engine.setGlobal({ ...engine.global, theme: 'ba-light' });
  await until(() => lastView(k).bg !== before);
});

test('switch to OBS at runtime', async () => {
  const obs = createMockObs();
  await new Promise((r) => obs.wss.once('listening', r));
  const pgm = fakeAction('op', 'program'), dsk = fakeAction('od', 'dsk');
  engine.appear(pgm, { source: 'CAM 1' });
  engine.appear(dsk, { label: 'BUG', obsScene: 'GFX', obsSource: 'Bug' });
  engine.setGlobal({ ...engine.global, backend: 'obs', obsPort: obs.port() });
  await until(() => engine.backend.connected && lastView(pgm)?.on, 4000);
  await engine.press('od');
  await until(() => lastView(dsk)?.on);
  assert.equal(obs.st.items.GFX.Bug[1], true);
  const d = await engine.discover();
  assert.ok(d.connected && d.scenes.length);
  engine.stop(); obs.wss.close();
});
