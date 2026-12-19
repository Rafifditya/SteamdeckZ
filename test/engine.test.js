import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createMockVmix } from './mock-vmix.js';
import { Core } from '../src/core.js';
import { validateConfig } from '../src/validate.js';

let mock, core, dir;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await wait(20); } throw new Error('timeout'); };
// switcher page, 32 keys: row0 PGM, row1 PVW, row2 gfx/layers/cut, row3 cg/page/rec/stream/take
const press = (r, c) => core.pressAt('switcher', 32, r, c);

before(async () => {
  mock = createMockVmix();
  await new Promise((r) => mock.server.listen(0, r));
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-'));
  const cfg = JSON.parse(fs.readFileSync('config.default.json', 'utf8'));
  cfg.vmix.port = mock.server.address().port;
  cfg.vmix.pollMs = 30;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  core = new Core({ configPath: path.join(dir, 'config.json'), hardware: false });
  core.start();
  await until(() => core.snapshot().connected);
});
after(async () => { await core.stop(); mock.server.close(); });

test('default config is valid', () => {
  assert.deepEqual(validateConfig(JSON.parse(fs.readFileSync('config.default.json', 'utf8'))), []);
});

test('tally reflects vMix program/preview', () => {
  const s = core.snapshot();
  assert.ok(s.pgm.has('CAM1'));
  assert.ok(s.pvw.has('CAM2'));
  const g = core.gridViews('switcher', 32);
  assert.equal(g[0][0].on, true);   // PGM CAM1 lit
  assert.equal(g[1][1].on, true);   // PVW CAM2 lit
  assert.equal(g[0][1].on, false);
});

test('PVW bus, CUT and AUTO', async () => {
  await press(1, 2); // PVW CAM3
  await until(() => core.snapshot().pvw.has('CAM3'));
  await press(2, 7); // CUT
  await until(() => core.snapshot().pgm.has('CAM3'));
  assert.ok(core.snapshot().pvw.has('CAM1'));
  await press(1, 7); // AUTO
  await until(() => core.snapshot().pgm.has('CAM1'));
  assert.ok(mock.calls.some((c) => c.f === 'Transition1'));
});

test('PGM bus cuts direct', async () => {
  await press(0, 4); // PGM VT1
  await until(() => core.snapshot().pgm.has('VT1'));
});

test('lower third: CG load, TAKE on air, TAKE off', async () => {
  await press(3, 2); // CG NARSUM
  await until(() => core.snapshot().cg[2]);
  assert.equal(mock.st.inputs[7].texts['Name.Text'], 'Dr. Andi Wijaya');
  assert.equal(core.gridViews('switcher', 32)[3][2].label, 'NARSUM');
  await press(3, 7); // TAKE
  await until(() => core.snapshot().gfx.LT);
  assert.equal(core.gridViews('switcher', 32)[3][2].sub, 'ON AIR');
  await press(3, 7);
  await until(() => !core.snapshot().gfx.LT);
});

test('DSK toggles and layers', async () => {
  await press(2, 1); // BUG
  await until(() => core.snapshot().gfx.BUG);
  assert.equal(mock.st.overlays[2], 9);
  await press(2, 4); // PIP layer
  await until(() => core.snapshot().layer.PIP);
  assert.deepEqual([...mock.st.inputs[0].layers], [1]);
});

test('FTB, REC, STREAM tally', async () => {
  await press(0, 7);
  await until(() => core.snapshot().ftb);
  await press(3, 5);
  await press(3, 6);
  await until(() => core.snapshot().rec && core.snapshot().stream);
  const g = core.gridViews('switcher', 32);
  assert.equal(g[3][5].sub, '● REC');
  assert.equal(g[3][6].sub, '● LIVE');
});

test('page key returns navigation', async () => {
  assert.deepEqual(await press(3, 4), { page: 'cg' });
});

test('smaller decks get their own layout', () => {
  assert.equal(core.gridViews('switcher', 15).length, 3);
  assert.equal(core.gridViews('switcher', 15)[0].length, 5);
  assert.equal(core.gridViews('switcher', 8)[0].length, 4);
});

test('invalid config is rejected and not saved', () => {
  const bad = structuredClone(core.config);
  bad.pages.switcher['32'][0][0] = { pgm: 'NOPE' };
  const problems = core.saveConfig(bad);
  assert.ok(problems.some((p) => p.includes('NOPE')));
  assert.equal(core.config.pages.switcher['32'][0][0].pgm, 'CAM1');
});

test('theme change applies to key palette', () => {
  const before = core.gridViews('switcher', 32)[0][1].bg;
  const next = structuredClone(core.config);
  next.appearance.theme = 'ba-light';
  assert.deepEqual(core.saveConfig(next), []);
  assert.notEqual(core.gridViews('switcher', 32)[0][1].bg, before);
});

test('offline shows dimmed keys', async () => {
  mock.server.close();
  mock.server.closeAllConnections();
  await until(() => !core.snapshot().connected, 4000);
  assert.equal(core.gridViews('switcher', 32)[0][0].on, false);
});

test('vMix T-bar alternates direction like the real fader', async () => {
  // runs after "offline" — start a fresh mock
  const m2 = createMockVmix();
  await new Promise((r) => m2.server.listen(0, r));
  const { VmixBackend } = await import('../src/backends/vmix.js');
  const b = new VmixBackend({ port: m2.server.address().port });
  const pgm0 = m2.st.active;
  await b.tbar(0.5); await b.tbar(1);
  assert.notEqual(m2.st.active, pgm0);
  await b.tbar(0.3); await b.tbar(1);
  assert.equal(m2.st.active, pgm0);
  assert.deepEqual(m2.calls.map((c) => Number(c.val)), [128, 255, 179, 0]);
  b.stop(); m2.server.close();
});
