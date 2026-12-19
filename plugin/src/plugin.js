// SteamdeckZ — Elgato Stream Deck plugin entry. Runs inside the Stream Deck app (Node 20),
// talks straight to vMix / OBS; no SteamdeckZ desktop app required.
import streamDeck from '@elgato/streamdeck';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine, PREFIX } from './engine.js';
import { initRenderer, keyImage } from './keyimage.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ours = (ev) => String(ev.action?.manifestId ?? '').startsWith(PREFIX);

streamDeck.logger.setLevel('info');
// Works on Stream Deck 6.5+: settings events fire for property-inspector changes and explicit gets.
streamDeck.settings.useLegacySettingsBehavior = true;
process.on('unhandledRejection', (e) => streamDeck.logger.error(`Unhandled: ${e?.stack ?? e}`));
const log = (m) => streamDeck.logger.info(m);

await initRenderer(path.join(here, '..', 'assets'));
const engine = new Engine({ render: (view) => keyImage(view), log });

streamDeck.actions.onWillAppear((ev) => ours(ev) && engine.appear(ev.action, ev.payload.settings));
streamDeck.actions.onWillDisappear((ev) => ours(ev) && engine.disappear(ev.action.id));
streamDeck.settings.onDidReceiveSettings((ev) => ours(ev) && engine.updateSettings(ev.action, ev.payload.settings));
streamDeck.settings.onDidReceiveGlobalSettings((ev) => engine.setGlobal(ev.settings));

streamDeck.actions.onKeyDown((ev) => ours(ev) && engine.press(ev.action.id));
streamDeck.actions.onDialRotate((ev) => ours(ev) && engine.rotate(ev.action.id, ev.payload.ticks));
streamDeck.actions.onDialDown((ev) => ours(ev) && engine.dialPress());
streamDeck.actions.onTouchTap((ev) => ours(ev) && engine.touchTap());

// Property inspector asks for the live input / scene list to fill its dropdowns.
streamDeck.ui.onSendToPlugin(async (ev) => {
  if (ev.payload?.cmd !== 'discover') return;
  let data;
  try { data = await engine.discover(); } catch (e) { data = { connected: false, error: e.message }; }
  await streamDeck.ui.sendToPropertyInspector({ cmd: 'discover', data });
});

await streamDeck.connect();
engine.setGlobal(await streamDeck.settings.getGlobalSettings());
