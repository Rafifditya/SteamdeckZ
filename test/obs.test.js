import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createMockObs } from './mock-obs.js';
import { Core } from '../src/core.js';

let mock, core;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await wait(20); } throw new Error('timeout'); };
const press = (r, c) => core.pressAt('switcher', 32, r, c);

before(async () => {
  mock = createMockObs();
  await new Promise((r) => mock.wss.once('listening', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-obs-'));
  const cfg = JSON.parse(fs.readFileSync('config.default.json', 'utf8'));
  cfg.backend = 'obs';
  cfg.obs.port = mock.port();
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  core = new Core({ configPath: path.join(dir, 'config.json'), hardware: false });
  core.start();
  await until(() => core.snapshot().connected);
});
after(async () => { await core.stop(); mock.wss.close(); });

test('enables Studio Mode and reports tally', () => {
  assert.equal(mock.st.studio, true);
  const s = core.snapshot();
  assert.ok(s.pgm.has('CAM1') && s.pvw.has('CAM2'));
});

test('preview + CUT uses the Cut transition, AUTO uses current', async () => {
  await press(1, 2);
  await until(() => core.snapshot().pvw.has('CAM3'));
  await press(2, 7);
  await until(() => core.snapshot().pgm.has('CAM3'));
  const cut = mock.calls.filter((c) => c.type === 'TriggerStudioModeTransition').at(-1);
  assert.equal(cut.transition, 'Cut');
  await wait(120);
  assert.equal(mock.st.transition, 'Fade'); // restored
  await press(1, 7);
  await until(() => core.snapshot().pgm.has('CAM1'));
  assert.equal(mock.calls.filter((c) => c.type === 'TriggerStudioModeTransition').at(-1).transition, 'Fade');
});

test('CG load + TAKE toggles the lower third scene item', async () => {
  await press(3, 0);
  await until(() => core.snapshot().cg[0]);
  assert.equal(mock.st.texts['LT Name'], 'Budi Santoso');
  await press(3, 7);
  await until(() => core.snapshot().gfx.LT);
  assert.equal(mock.st.items.GFX.LowerThird[1], true);
});

test('layer toggle, FTB to black scene and back', async () => {
  await press(2, 4);
  await until(() => core.snapshot().layer.PIP);
  const before = mock.st.program;
  await press(0, 7);
  await until(() => core.snapshot().ftb);
  assert.equal(mock.st.program, 'BLACK');
  await press(0, 7);
  await until(() => !core.snapshot().ftb);
  assert.equal(mock.st.program, before);
});

test('REC / STREAM and T-bar', async () => {
  await press(3, 5); await press(3, 6);
  await until(() => core.snapshot().rec && core.snapshot().stream);
  const pvw = mock.st.preview;
  await core.backend.tbar(0.5); await core.backend.tbar(1);
  await until(() => mock.st.program === pvw);
});

test('discover lists scenes, sources and text inputs', async () => {
  const d = await core.backend.discover();
  assert.ok(d.scenes.some((s) => s.name === 'GFX' && s.sources.includes('LowerThird')));
  assert.ok(d.textInputs.includes('LT Name'));
});
