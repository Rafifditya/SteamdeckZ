// End-to-end: run the bundled plugin exactly like the Stream Deck app does and talk the plugin protocol.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocketServer } from 'ws';
import { createMockVmix } from '../../test/mock-vmix.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await wait(25); } throw new Error('timeout'); };
const ID = 'id.co.scm.steamdeckz';
let wss, sock, proc, mock, msgs = [], logs = '';
const send = (m) => sock.send(JSON.stringify(m));
const keyPayload = (settings, column = 0) => ({ settings, coordinates: { column, row: 0 }, controller: 'Keypad', isInMultiAction: false });

before(async () => {
  mock = createMockVmix();
  await new Promise((r) => mock.server.listen(0, r));
  wss = new WebSocketServer({ port: 0 });
  await new Promise((r) => wss.once('listening', r));
  const info = {
    application: { font: 'Outfit', language: 'en', platform: 'mac', platformVersion: '14.0', version: '6.9.0.21000' },
    plugin: { uuid: ID, version: '1.0.0.0' }, devicePixelRatio: 2,
    colors: { buttonPressedBackgroundColor: '#303030FF', buttonPressedBorderColor: '#646464FF', buttonPressedTextColor: '#969696FF', disabledColor: '#F7821B59', highlightColor: '#F7821BFF', mouseDownColor: '#CF6304FF' },
    devices: [{ id: 'DEV1', name: 'Stream Deck XL', size: { columns: 8, rows: 4 }, type: 2 }],
  };
  const connected = new Promise((resolve) => wss.on('connection', (ws) => {
    sock = ws;
    ws.on('message', (b) => {
      const m = JSON.parse(b);
      msgs.push(m);
      if (m.event === 'registerPlugin') resolve();
      if (m.event === 'getGlobalSettings') send({ event: 'didReceiveGlobalSettings', payload: { settings: { backend: 'vmix', vmixHost: '127.0.0.1', vmixPort: mock.server.address().port } } });
    });
  }));
  proc = spawn(process.execPath, ['id.co.scm.steamdeckz.sdPlugin/bin/plugin.js', '-port', String(wss.address().port), '-pluginUUID', ID, '-registerEvent', 'registerPlugin', '-info', JSON.stringify(info)],
    { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout.on('data', (d) => (logs += d)); proc.stderr.on('data', (d) => (logs += d));
  await connected;
});
after(() => { proc?.kill(); wss?.close(); mock?.server.close(); });

const images = (ctx) => msgs.filter((m) => m.event === 'setImage' && m.context === ctx);

test('plugin registers and asks for global settings', async () => {
  await until(() => msgs.some((m) => m.event === 'getGlobalSettings'));
});

test('keys appear and receive tally images', async () => {
  send({ event: 'willAppear', action: `${ID}.program`, context: 'K1', device: 'DEV1', payload: keyPayload({ source: '1' }, 0) });
  send({ event: 'willAppear', action: `${ID}.preview`, context: 'K2', device: 'DEV1', payload: keyPayload({ source: '3' }, 1) });
  send({ event: 'willAppear', action: `${ID}.cut`, context: 'K3', device: 'DEV1', payload: keyPayload({}, 2) });
  await until(() => images('K1').length && images('K2').length && images('K3').length);
  assert.match(images('K1').at(-1).payload.image, /^data:image\/png;base64,/);
});

test('key press drives vMix and tally updates', async () => {
  const before = images('K2').length;
  send({ event: 'keyDown', action: `${ID}.preview`, context: 'K2', device: 'DEV1', payload: keyPayload({ source: '3' }, 1) });
  await until(() => mock.st.preview === 3);
  await until(() => images('K2').length > before);
  send({ event: 'keyDown', action: `${ID}.cut`, context: 'K3', device: 'DEV1', payload: keyPayload({}, 2) });
  await until(() => mock.st.active === 3);
});

test('property inspector discovery round-trip', async () => {
  send({ event: 'propertyInspectorDidAppear', action: `${ID}.program`, context: 'K1', device: 'DEV1' });
  send({ event: 'sendToPlugin', action: `${ID}.program`, context: 'K1', payload: { cmd: 'discover' } });
  await until(() => msgs.some((m) => m.event === 'sendToPropertyInspector'));
  const m = msgs.find((x) => x.event === 'sendToPropertyInspector');
  assert.equal(m.payload.data.connected, true);
  assert.ok(m.payload.data.inputs.some((i) => i.title === 'LowerThird'));
});

test('settings from the property inspector apply live', async () => {
  const before = images('K1').length;
  send({ event: 'didReceiveSettings', action: `${ID}.program`, context: 'K1', device: 'DEV1', payload: keyPayload({ source: '1', label: 'HOST' }, 0) });
  await until(() => images('K1').length > before);
});

test('no errors in plugin log', () => {
  assert.doesNotMatch(logs, /Error|ERR_|Unhandled/i, logs);
});
