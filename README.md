<div align="center">

<img src="build/icon.png" width="112" alt="SteamdeckZ">

# SteamdeckZ

**Turn Elgato Stream Decks, or any tablet, into a broadcast video switcher for vMix and OBS Studio.**

Program / Preview tally · CUT · AUTO · T-bar · FTB · Lower thirds · CG · Layers

[![Build](https://github.com/Rafifditya/SteamdeckZ/actions/workflows/build.yml/badge.svg)](https://github.com/Rafifditya/SteamdeckZ/actions/workflows/build.yml)
[![Release](https://img.shields.io/github/v/release/Rafifditya/SteamdeckZ?label=release&color=2563eb)](https://github.com/Rafifditya/SteamdeckZ/releases/latest)
![macOS](https://img.shields.io/badge/macOS-12%2B-111?logo=apple)
![Windows](https://img.shields.io/badge/Windows-10%2B-111?logo=windows)
![vMix](https://img.shields.io/badge/vMix-supported-e5202a)
![OBS](https://img.shields.io/badge/OBS%2028%2B-supported-302e31?logo=obsstudio)

[**Download**](#-download) · [Quick start](#-quick-start) · [Stream Deck plugin](#-stream-deck-plugin) · [Desktop app](#-desktop-app) · [FAQ](#-faq)

<br>

<img src="docs/panel-dark.png" width="900" alt="SteamdeckZ switcher panel">

</div>

---

## ✨ Highlights

| | |
|---|---|
| 🔴🟢 **Real tally** | The Program bus lights red and the Preview bus lights green. A red dot shows when a preview source is also on air. Every key follows live state from vMix or OBS. |
| 🎚️ **Switcher controls** | CUT, AUTO, a T-bar (touch fader or Stream Deck + dial), Fade to Black, REC and STREAM. |
| 🅰️ **Lower thirds & CG** | One-press CG presets load names into a title, then **TAKE** puts them on air from any key or deck. DSK keys toggle bugs, tickers and full-screen graphics. |
| 🧩 **Layers** | Toggle picture-in-picture boxes and split frames (vMix MultiView layers / OBS scene items). |
| 🎛️ **Many surfaces** | Several Stream Decks at once (XL, MK.2, +, Mini, Neo), each on its own page, plus a touch panel in the app window and on any tablet on the LAN. |
| 🎨 **Themes** | Broadcast Dark, BA Light, Studio Graphite, Midnight and High Contrast. The theme applies to the hardware keys too. |
| 🔤 **Outfit typeface** | Clean, legible key labels that match the Broadcast Activity web app. |

## 📦 Download

Get the files from the [**latest release**](https://github.com/Rafifditya/SteamdeckZ/releases/latest).

| File | What it is | Use it when |
|---|---|---|
| **`steamdeckz-plugin-for-streamdeck.streamDeckPlugin`** | Native **Elgato Stream Deck plugin**. You configure each key directly in the Stream Deck app. | You already use the Elgato Stream Deck app and want switcher keys next to your other keys. |
| **`steamdeckz-Mac.dmg`** | **Desktop app** for macOS 12+, universal (Apple Silicon + Intel). | You want the full switcher: touch panel, tablets, layout editor, multi-deck pages. |
| **`steamdeckz-win.exe`** | **Desktop app** installer for Windows 10/11 (x64). | Same as above, on Windows. |
| `steamdeckz-win-portable.exe` | Windows desktop app with no install. Settings live next to the `.exe`. | Running from a USB stick or a locked-down PC. |

> **Plugin or app?** Pick one per computer. The **plugin** runs inside the Elgato software. The **desktop app** drives Stream Decks directly, so quit the Elgato app while it runs. The app adds the touch panel, tablet control and a visual layout editor.

## 🚀 Quick start

1. **Enable remote control in your software**
   - **vMix:** *Settings → Web Controller → Enable* (port `8088`).
   - **OBS 28+:** *Tools → WebSocket Server Settings → Enable WebSocket server* (port `4455`, note the password).
2. **Install** the plugin *or* the desktop app (see below).
3. **Connect:** enter the IP of the vMix/OBS computer, or `127.0.0.1` if it's the same machine.
4. **Switch.** 🎬

## 🎛️ Stream Deck plugin

Double-click **`steamdeckz-plugin-for-streamdeck.streamDeckPlugin`**. The Stream Deck app installs it and a **SteamdeckZ** category appears in the actions list. It needs Stream Deck software 6.5+ on macOS 12+ or Windows 10+. It talks **directly** to vMix or OBS, so the desktop app isn't needed.

<p align="center">
  <img src="docs/plugin-cg.png" width="300" alt="CG preset settings in the Stream Deck app">
  &nbsp;&nbsp;
  <img src="docs/plugin-dsk-obs.png" width="300" alt="Graphic key and OBS connection settings">
</p>

| Action | Key does | Configure |
|---|---|---|
| **Program** | Cuts a source to air. Red tally. | vMix input # / title, or OBS scene |
| **Preview** | Puts a source on preview. Green tally. | vMix input # / title, or OBS scene |
| **CUT / AUTO** | Hard cut / transition | — |
| **Fade to Black** | FTB. Red while black. | OBS: black scene name |
| **Graphic / DSK** | Lower third, bug or ticker on/off air. Orange tally. | vMix title + overlay 1–4, or OBS scene + source |
| **Layer** | PIP / split on or off | vMix input + layer 1–10, or OBS scene + source |
| **CG Preset** | Loads text into a title and arms it (blue). Optional *take on press*. | Title, text fields (e.g. `Name.Text`) and values |
| **TAKE** | Puts the armed CG on/off air | — |
| **Record / Stream** | Toggle with live tally | — |
| **T-Bar (dial)** | Stream Deck +: turn = T-bar, push = AUTO, tap = CUT | — |

**Connection & theme** settings sit at the bottom of every key's settings panel and are shared by all SteamdeckZ keys. Inputs, scenes and text fields autocomplete from your live vMix/OBS project.

## 🖥️ Desktop app

<p align="center">
  <img src="docs/layout-editor.png" width="440" alt="Key layout editor">
  &nbsp;
  <img src="docs/panel-ba-light.png" width="440" alt="BA Light theme">
</p>

### Install

- **macOS:** open `steamdeckz-Mac.dmg` and drag **SteamdeckZ** to *Applications*.
  > First launch: builds without an Apple Developer certificate aren't notarized. Right-click the app → **Open** → **Open**, or run `xattr -cr /Applications/SteamdeckZ.app` once.
- **Windows:** run `steamdeckz-win.exe`. If SmartScreen shows *"Windows protected your PC"*, click **More info → Run anyway**.

### Set up

Everything is in **Settings**:

| Page | What you set |
|---|---|
| **Connection** | vMix or OBS, host and port. You can switch software live without a restart. |
| **Sources** | Switcher inputs. **Import all** pulls them from your vMix project or OBS scenes. |
| **Graphics / DSK** | Lower thirds, bugs and tickers: vMix title + overlay channel, or OBS scene item. |
| **Layers** | PIP and split layers |
| **CG presets** | Names and titles ready to air |
| **Key layouts** | Visual editor for 32, 15, 8 and 6-key decks. Click to assign keys and drag to swap them. |
| **Stream Decks** | Which deck shows which page, brightness, and the Stream Deck + dials |
| **Themes** | Five themes, applied to the app, tablets and the hardware keys |
| **Panel & network** | Tablet URL, LAN access, and locking settings during shows |
| **Backup & JSON** | Export or import a show setup, or edit the raw config |

### Tablet panel

Open the URL shown in *Settings → Panel & network* (e.g. `http://192.168.1.20:8930`) on any tablet or phone on the same network, then add it to the home screen. Settings stay locked to the SteamdeckZ computer unless you allow them from the LAN.

**Keyboard:** `1–9` preview · `Shift+1–9` program · `Space` cut · `Enter` auto

### OBS tips

- SteamdeckZ turns on **Studio Mode**, so each **scene** is a switcher source.
- Put graphics in one scene (e.g. `GFX`) and **nest it in every camera scene**. DSK keys then toggle items inside it.
- CG text maps to OBS **Text (GDI+/FreeType)** sources.
- **CUT** uses the `Cut` transition and **AUTO** uses the transition selected in OBS. **FTB** switches to a `BLACK` scene and back.

## ❓ FAQ

<details>
<summary><b>The desktop app doesn't see my Stream Deck</b></summary>

Quit the **Elgato Stream Deck** app. Only one program can own the USB device at a time. SteamdeckZ picks up the deck automatically within 2 seconds. The Activity log (Settings) shows connect and disconnect events.
</details>

<details>
<summary><b>Keys are dim / show "SET UP"</b></summary>

Dim keys mean vMix or OBS isn't reachable: check the host and port, and that Web Controller / WebSocket is enabled. "SET UP" means the key has no source or graphic assigned yet. Open it in the Stream Deck app and fill in the fields.
</details>

<details>
<summary><b>Can I use the plugin and the desktop app together?</b></summary>

Not on the same deck. Both can control the same vMix/OBS, though: for example, the plugin on the director's Stream Deck and the desktop app's tablet panel for the CG operator.
</details>

<details>
<summary><b>Does it work over the network?</b></summary>

Yes. vMix and OBS can be on another machine. Use its IP address and allow ports `8088` (vMix) or `4455` (OBS) through its firewall.
</details>

## 🛠️ Development

```bash
npm install
npm test                     # engine · OBS · Stream Deck driver (mock vMix/OBS/devices)
npm run mock                 # fake vMix on :8088 for UI work
npm start                    # desktop app

cd plugin && npm install
npm run build && npm test    # plugin engine + end-to-end Stream Deck protocol test
npm run pack                 # → dist/*.streamDeckPlugin
```

<details>
<summary>Project layout</summary>

```
electron/            desktop shell (main process, preload)
src/core.js          config, backend lifecycle, state fan-out
src/backends/        vmix.js (HTTP API + XML tally) · obs.js (obs-websocket v5)
src/decks.js         Stream Deck hot-plug, multi-device, dials, LCD strip
src/keys.js          key model: definition + state → view, press → command
src/render.js        key renderer (Outfit, theme palettes)
src/server.js        touch panel + settings API + WebSocket
panel/               UI (vanilla JS, no build step)
plugin/              Elgato plugin: engine, resvg key renderer, property inspector
test/                mocks + tests
```
</details>

### Releasing

```bash
git tag v1.0.0 && git push origin v1.0.0
```

GitHub Actions runs every test, builds **steamdeckz-Mac.dmg**, **steamdeckz-win.exe**, the portable Windows build and the **Stream Deck plugin**, and publishes those four files to a GitHub Release.

Optional signing secrets: `MAC_CERT_P12_BASE64`, `MAC_CERT_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` (macOS sign + notarize) and `WIN_CERT_PFX_BASE64`, `WIN_CERT_PASSWORD` (Windows).

---

<div align="center">
<sub>Built by SCM Broadcast Support · Outfit font © The Outfit Project Authors (SIL OFL 1.1)<br>
Stream Deck is a trademark of Corsair / Elgato. vMix is a trademark of StudioCoast. OBS Studio is a project of the OBS Project. SteamdeckZ is not affiliated with them.</sub>
</div>
