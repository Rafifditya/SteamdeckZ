<p align="center"><img src="build/icon.png" width="96" alt=""></p>

<h1 align="center">SwitchDeck</h1>
<p align="center">Turn Elgato Stream Decks — or any tablet — into a broadcast video switcher for <b>vMix</b> and <b>OBS Studio</b>.</p>

---

SwitchDeck gives you a real switcher layout: a **Program bus** with red tally, a **Preview bus** with green tally, **CUT / AUTO / T-bar / FTB**, **downstream keys** for lower thirds, bugs and tickers, **layer** toggles, and **CG presets** that load names into a lower third and **TAKE** them to air. Every key shows live state from the production software.

- **vMix and OBS** with the same layouts. Switch between them in Settings without restarting.
- **Multiple Stream Decks** (XL, MK.2, +, Mini, Neo), each on its own page and hot-pluggable.
- **Stream Deck +** dials work as a T-bar and a preview scroller, and the touch strip shows PGM/PVW.
- **No deck? Use the touch panel.** The same switcher runs in the app window and on any tablet or phone on the LAN.
- **Full settings UI**: sources, graphics, layers, CG presets, a drag-and-drop key layout editor, deck assignment, themes, backup/restore.
- **Themes**: Broadcast Dark, BA Light, Studio Graphite, Midnight and High Contrast. They apply to both the app and the hardware keys.
- Typeface: **Outfit**, matching the Broadcast Activity web app.

<p align="center"><img src="docs/panel-ba-light.png" width="860" alt="Touch panel, BA Light theme"></p>
<p align="center"><img src="docs/stream-deck-keys.png" width="420" alt="Stream Deck XL key images in three themes"> &nbsp; <img src="docs/layout-editor.png" width="420" alt="Key layout editor"></p>

## Install

Download the latest build from **[Releases](../../releases)**.

| Platform | File | Notes |
|---|---|---|
| Windows | `SwitchDeck-Setup-x.y.z-x64.exe` | Installer with Start-menu and desktop shortcuts, per-user. |
| Windows | `SwitchDeck-Portable-x.y.z-x64.exe` | No install. Settings are stored next to the .exe in `SwitchDeck-data/`. |
| macOS (Apple Silicon) | `SwitchDeck-x.y.z-mac-arm64.dmg` | M1/M2/M3/M4 |
| macOS (Intel) | `SwitchDeck-x.y.z-mac-x64.dmg` | |

> **macOS, first launch:** builds without an Apple Developer certificate aren't notarized, so Gatekeeper will block the first launch. Right-click the app → **Open** → **Open**, or run once:
> `xattr -cr /Applications/SwitchDeck.app`
> Signed and notarized builds are produced automatically once the Apple secrets are added (see [Signing](#signing)).

> **Stream Deck:** quit the Elgato Stream Deck app while SwitchDeck runs, because only one program can own the USB device. When SwitchDeck quits, the decks go back to the Elgato logo.

## Set up your production software

### vMix
1. **Settings → Web Controller → Enable** (port 8088).
2. In SwitchDeck **Settings → Connection**, choose vMix and enter the vMix PC's IP.
3. **Sources**: map each switcher button to a vMix input number or title. Use **Import all from vMix** to fill them in from your project.
4. **Graphics / DSK**: pick the title input and its overlay channel (1–4) for each lower third, bug or ticker. The CG field names come from the title, e.g. `Name.Text` and `Title.Text`.

### OBS Studio (28+)
1. **Tools → WebSocket Server Settings → Enable**. Note the port (4455) and password.
2. SwitchDeck turns on **Studio Mode** so you get a real Preview/Program pair. Each **scene** is a source.
3. Graphics: put the graphics in a scene (e.g. `GFX`) and **nest that scene in every camera scene**. Each DSK key switches one scene item inside it on or off.
4. CG text: map each field (e.g. `Name.Text`) to an OBS **text source** on the Graphics page.
5. FTB switches to a black scene (default `BLACK`) and back. **CUT** uses the `Cut` transition, and **AUTO** uses the transition currently selected in OBS.

## Using it

| Key | Does |
|---|---|
| **PGM** row | Cuts the source straight to air. Red = on air. |
| **PVW** row | Puts the source on preview. Green = preview. A red dot means that source is also on air. |
| **CUT / AUTO** | Hard cut / the vMix Transition 1 or OBS's current transition. |
| **T-BAR** | Touch fader on the panel, or dial 1 on a Stream Deck +. |
| **FTB** | Fade to black. Flashes red while black. |
| **DSK** | Puts a graphic on or off air. Orange = on air. |
| **LAYER** | Toggles a PIP or split layer. |
| **CG** | Loads a preset into its graphic and arms it (blue). |
| **TAKE** | Puts the armed CG on or off air. Works from any deck. |
| **PAGE** | Switches that deck to another page. |
| **REC / STREAM** | Toggles recording or streaming, with live tally. |

**Keyboard** (app window and desktop browsers): `1–9` preview, `Shift+1–9` program, `Space` cut, `Enter` auto.

**Tablet panel:** **Settings → Panel & network** shows the URL, e.g. `http://192.168.1.20:8930`. Open it on a tablet and add it to the home screen. Settings stay locked to the SwitchDeck computer unless you enable *Allow settings from LAN*.

## Configuration

Everything is editable in **Settings**. For reference, the config is a single JSON file:

- Windows: `%APPDATA%\SwitchDeck\config.json` (portable: next to the .exe)
- macOS: `~/Library/Application Support/SwitchDeck/config.json`

Keys in `pages.<page>.<keyCount>` are rows of key objects:

```jsonc
{"pgm": "CAM1"}       // program bus
{"pvw": "CAM1"}       // preview bus
{"do": "cut"}         // cut | auto | ftb | take | rec | stream
{"gfx": "LT"}         // graphic / DSK toggle
{"layer": "PIP"}      // layer toggle
{"cg": 0}             // CG preset index
{"page": "cg"}        // go to page
null                  // blank
```

Each deck uses the layout that matches its key count (32, 15, 8 or 6). The config is validated before saving, so a typo can't break a live show. Use **Backup & JSON** to export a setup per program.

## Development

```bash
npm install
npm test               # engine, OBS and Stream Deck driver tests (mock vMix / OBS / devices)
npm run mock           # fake vMix on :8088 for UI work
npm start              # desktop app
npm run headless       # engine + panel without a window (rack PC / server)
```

```
electron/        desktop shell (main process, preload)
src/core.js      config, backend lifecycle, state fan-out
src/backends/    vmix.js (HTTP API + XML tally), obs.js (obs-websocket v5)
src/decks.js     Stream Deck hot-plug, multi-device, dials, LCD strip
src/keys.js      key model: definition + state → view, press → command
src/render.js    key image renderer (Outfit, theme palettes)
src/server.js    touch panel + settings API + WebSocket
panel/           UI (vanilla JS, no build step)
test/            mocks + tests
```

## Releasing

Push a version tag. GitHub Actions tests, builds Windows (installer + portable) and macOS (arm64 + x64 dmg/zip), and publishes a release:

```bash
git tag v1.0.0 && git push origin v1.0.0
```

Every push to `main` also builds downloadable artifacts (Actions → run → Artifacts).

### Signing

Optional repository secrets:

| Secret | Purpose |
|---|---|
| `MAC_CERT_P12_BASE64`, `MAC_CERT_PASSWORD` | Developer ID Application certificate (base64 .p12) |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Notarization |
| `WIN_CERT_PFX_BASE64`, `WIN_CERT_PASSWORD` | Windows code signing |

Without these secrets, Mac builds are ad-hoc signed and Windows builds are unsigned (SmartScreen will show "More info → Run anyway").

---

Fonts: Outfit © The Outfit Project Authors, SIL Open Font License 1.1 (`assets/fonts/OFL-Outfit.txt`).
Stream Deck is a trademark of Elgato / Corsair. vMix is a trademark of StudioCoast. SwitchDeck is not affiliated with either.
