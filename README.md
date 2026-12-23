# GOTHAM VJ — V3.0

100% local, offline, autopilot VJ console built for GOTHAM nights. Connect an audio source, send the fullscreen live output to your projector or second screen, and let the autopilot drive audio-reactive visuals automatically.

## Quick Start

1. Double-click **`START-GOTHAM.bat`** to launch the console in your browser (or open **`index.html`** directly).
2. Click the pop-out button in the top-right corner of **Live Preview** to open the fullscreen output window (`live.html`), move it to your second screen (`Win + Shift + →`), and press **`F11`**.
3. In **Audio & BPM** (right column), pick your audio source (**`MP3`**, **`SOUND CARD`**, **`PC MIC`**, or **`PC AUDIO`**) and press **`START`** (or **`PLAY`**).
4. Choose a preset (**`CHILL`**, **`MEDIUM`**, **`NRV`**, **`SUBWAY`**) or enable **`AUTO PRESET`** and **`AUTO`** energy, and let the autopilot run the show.

> For a complete button-by-button reference (EN / FR), open **`DOCUMENTATION.html`**.

## Interface Overview

The console is organized into 4 columns:

- **Column 1 — Layers:** The 6 visual layers stacked from top to bottom (**`FILTERS`**, **`TEXTURES`**, **`TEXT`**, **`SYMBOLS`**, **`CYBER`**, **`BG`**). Click a layer to edit its pool, toggle it on/off, or drag and drop layers to change their order.
- **Column 2 — Layer Options:** Configure the selected layer's autopilot rhythm, colors, animations, layouts, and selectable media pools (plus saved DJ/event names in **`TEXT`**).
- **Column 3 — Autopilot, Presets & Live FX:** Load or save full autopilot presets, toggle **`AUTO PRESET`**, adjust **`MASTER ENERGY`** (or let **`AUTO`** track the track intensity), enable **`PULSE CORRECTION`** so pulses trigger only on real kicks, hit **`SKIP NOW`** to refresh all layers immediately, or hold **`LIVE FX`** buttons for instant accents.
- **Column 4 — Live Preview, Audio & BPM:** Real-time preview and pop-out trigger for `live.html`, 4 audio inputs (`MP3`, `SOUND CARD`, `PC MIC`, `PC AUDIO`), automatic gain control (**`AGC`**), live level meters, and automatic/tap **`BPM`** with beat counter.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `A Z E R T Y` | Open layer tab in Column 2 (`FILTERS` / `TEXTURES` / `TEXT` / `SYMBOLS` / `CYBER` / `BG`) |
| `1 2 3 4 5` | Toggle `FILTERS` / `TEXTURES` / `TEXT` / `SYMBOLS` / `CYBER` on or off |
| `6` | Instant background cut (next background in pool) |
| `Space` | `SKIP NOW` (refresh all active layers immediately) |
| `Numpad 1–3` | Load `CHILL` / `MEDIUM` / `NRV` |
| `Numpad 4–9` | Load custom presets (`SUBWAY` and saved presets) |
| `Numpad 0` | Toggle `AUTO PRESET` |
| `◀ ▶ ▲ ▼` (hold) | Hold `LIVE FX`: `PINK FLASH` / `WHITE FLASH` / `GLITCH` / `INVERT` |
| `Esc` | Close color picker or exit text input |

## Adding Media Assets

1. Drop your files into the matching folders inside `assets/` (`symboles`, `cyber`, `graff`, `overlay`, `textures`, `videos`, `polices`).
2. Right-click **`tools/fetch-assets.ps1`** → **Run with PowerShell** to optimize and index your library automatically.
