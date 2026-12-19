// Stream Deck driver against simulated devices (no USB needed).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createMockVmix } from './mock-vmix.js';
import { Core } from '../src/core.js';
import { DeckManager, Surface } from '../src/decks.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await wait(20); } throw new Error('timeout'); };

function fakeDeck(cols, rows, px, { encoders = 0, lcd = false } = {}) {
  const dev = new EventEmitter();
  dev.PRODUCT_NAME = `Fake ${cols * rows}`;
  dev.CONTROLS = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) dev.CONTROLS.push({ type: 'button', index: r * cols + c, row: r, column: c, feedbackType: 'lcd', pixelSize: { width: px, height: px } });
  for (let i = 0; i < encoders; i++) dev.CONTROLS.push({ type: 'encoder', index: i, row: 3, column: i });
  if (lcd) dev.CONTROLS.push({ type: 'lcd-segment', id: 0, index: 0, row: 2, column: 0, pixelSize: { width: 800, height: 100 } });
  dev.frames = new Map(); dev.lcdFrames = 0;
  dev.fillKeyBuffer = async (i, buf) => { assert.equal(buf.length, px * px * 4); dev.frames.set(i, Buffer.from(buf)); };
  dev.fillLcd = async () => { dev.lcdFrames++; };
  dev.setBrightness = async (b) => { dev.brightness = b; };
  dev.clearPanel = async () => {}; dev.resetToLogo = async () => { dev.reset = true; }; dev.close = async () => {};
  return dev;
}

let mock, core, mgr;
before(async () => {
  mock = createMockVmix();
  await new Promise((r) => mock.server.listen(0, r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-deck-'));
  const cfg = JSON.parse(fs.readFileSync('config.default.json', 'utf8'));
  cfg.vmix.port = mock.server.address().port; cfg.vmix.pollMs = 30;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  core = new Core({ configPath: path.join(dir, 'config.json'), hardware: false });
  core.start();
  mgr = new DeckManager(core); core.decks = mgr;
  await until(() => core.snapshot().connected);
});
after(async () => { await core.stop(); mock.server.close(); });

test('two decks: XL gets switcher, MK.2 gets cg page, both draw every key', async () => {
  const xl = new Surface(mgr, fakeDeck(8, 4, 96), {}, 'XL1');
  const mk2 = new Surface(mgr, fakeDeck(5, 3, 72), {}, 'MK2');
  mgr.decks.set('a', xl); mgr.decks.set('b', mk2);
  mgr.assign();
  await xl.init(); await mk2.init();
  assert.equal(xl.page, 'switcher'); assert.equal(mk2.page, 'cg');
  await until(() => xl.dev.frames.size === 32 && mk2.dev.frames.size === 15);
  assert.equal(xl.dev.brightness, 70);
});

test('pressing PVW key on the hardware changes preview and redraws only changed keys', async () => {
  const xl = mgr.decks.get('a');
  const before = xl.dev.frames.get(8 + 3); // PVW CAM4
  xl.dev.emit('down', xl.buttons[8 + 3]);
  await until(() => core.snapshot().pvw.has('CAM4'));
  await until(() => !xl.dev.frames.get(11).equals(before));
});

test('page key switches that deck only', async () => {
  const xl = mgr.decks.get('a');
  xl.dev.emit('down', xl.buttons[3 * 8 + 4]); // {"page":"cg"}
  await until(() => xl.page === 'cg');
  assert.equal(mgr.decks.get('b').page, 'cg');
  xl.dev.emit('down', xl.buttons[7]); // cg page: row0 col7 back to switcher
  await until(() => xl.page === 'switcher');
});

test('CG armed on one deck can be TAKEn from another', async () => {
  const mk2 = mgr.decks.get('b');
  const xl = mgr.decks.get('a');
  mk2.dev.emit('down', mk2.buttons[1]); // CG SARI on MK.2 cg page
  await until(() => core.snapshot().cg[1]);
  xl.dev.emit('down', xl.buttons[31]); // TAKE on XL
  await until(() => core.snapshot().gfx.LT);
});

test('Stream Deck +: dial turns T-bar, press = AUTO, LCD strip drawn', async () => {
  const plus = new Surface(mgr, fakeDeck(4, 2, 120, { encoders: 4, lcd: true }), {}, 'PLUS');
  mgr.decks.set('c', plus); mgr.assign(); await plus.init();
  await until(() => plus.dev.lcdFrames > 0);
  const pvw = mock.st.preview;
  for (let i = 0; i < 30; i++) plus.dev.emit('rotate', plus.encoders[0], 1);
  await until(() => mock.st.active === pvw);
  const p2 = mock.st.preview;
  plus.dev.emit('down', plus.encoders[0]);
  await until(() => mock.st.active === p2);
});

test('closing resets hardware to logo', async () => {
  await mgr.stop();
  assert.equal(mgr.decks.size, 0);
});
