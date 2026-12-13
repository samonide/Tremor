<div align="center">

<img src="public/favicon.svg" alt="Tremor icon" width="72" height="72" />

# TREMOR

**Real-time 3D tectonic globe, 2D archival map, and continuous 3-channel ink seismograph powered by live USGS telemetry.**

[**Live Demo on GitHub Pages →**](https://samonide.github.io/Tremor/)

[![CI](https://github.com/samonide/Tremor/actions/workflows/ci.yml/badge.svg)](https://github.com/samonide/Tremor/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/samonide/Tremor/actions/workflows/pages.yml/badge.svg)](https://github.com/samonide/Tremor/actions/workflows/pages.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![USGS](https://img.shields.io/badge/Telemetry-USGS%20Live%20GeoJSON-FF4B3A?style=flat-square)

<br />

<img src="docs/screenshots/globe-obsidian.png" alt="Tremor 3D Tectonic Globe in Obsidian Observatory mode with continuous 3-channel ink seismograph" width="100%" />

</div>

---

## Overview

**Tremor** is a live seismic observatory built around an interactive 3D orthographic tectonic globe, a 2D Miller Cylindrical archival plate map, and a real-time 3-channel (`P-WAVE`, `S-WAVE`, `SURFACE`) continuous ink seismograph drum. Every event is streamed from the [USGS Earthquake Hazards Program](https://earthquake.usgs.gov/) GeoJSON & FDSN Event APIs.

### Key Features

- **Dual Cartographic Stage (`G`):** Smoothly switch between a 3D orthographic **Tectonic Globe** (with real-time solar day/night terminator, great-circle shockwaves, and tectonic plate boundaries) and a 2D **Miller Cylindrical Archival Map**.
- **Continuous 3-Channel Seismograph Drum:** Real-time scrolling ink ribbon (`P-WAVE Z-AXIS`, `S-WAVE N-S`, `SURFACE E-W`) with articulated stylus needles and magnitude/depth-scaled wave packets.
- **5-Year Country Seismic Archive (`⌘K` / `Ctrl+K` or click any country):** Focus any nation to query a 5-year USGS FDSN archive, view annual activity sparklines, depth distribution, and export a country-specific seismic poster PNG.
- **Tactile Web Audio Synthesizer:** Sub-bass seismic thump pitched inversely to magnitude with a subtle mechanical drum hum (auto-unlocks on first gesture, toggleable anytime).
- **Two Archival Surfaces (`1` / `2`):** **Obsidian** dark observatory (`#0B0C0F`) and **Cotton** light archival paper (`#F3F5F8`).
- **4K Exhibition Poster Export:** Render and download a `3840×2160` archival specimen sheet of the current seismic feed.
- **Chronological Replay & Seismic Ledger (`L`):** Step through recent quakes as the globe tracks each epicenter, or inspect the sortable live ledger.

---

## Gallery

| 2D Archival Map (Obsidian) | 3D Tectonic Globe (Cotton) |
| :---: | :---: |
| <img src="docs/screenshots/map-2d-obsidian.png" alt="2D Archival Map in Obsidian theme" width="100%" /> | <img src="docs/screenshots/globe-cotton.png" alt="3D Tectonic Globe in Cotton light theme" width="100%" /> |

<div align="center">
  <img src="docs/screenshots/mobile.png" alt="Tremor responsive mobile view" width="320" />
</div>

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘K` / `Ctrl+K` | Open Spotlight Command & Country Search |
| `G` | Toggle 3D Tectonic Globe / 2D Flat Map |
| `1` / `2` | Switch surface (`1` Cotton · `2` Obsidian) |
| `L` | Toggle Seismic Ledger drawer |
| `H` | Toggle Zen Mode (hide all chrome) |
| `R` | Reset camera / exit country focus |
| `Esc` | Close active panel or exit Zen Mode |

---

## Getting Started

**Prerequisites:** [Bun](https://bun.sh/) (or Node.js 20+)

```bash
git clone https://github.com/samonide/Tremor.git
cd Tremor
bun install
bun run dev
```

Open `http://localhost:3000`.

### Scripts

| Command | Description |
| :--- | :--- |
| `bun run dev` | Start Vite dev server on port `3000` |
| `bun run lint` | Run TypeScript typecheck (`tsc --noEmit`) |
| `bun test` | Run unit test suite |
| `bun run build` | Build production bundle into `dist/` |
| `bun run preview` | Preview the production build locally |

---

## Project Structure

```text
src/
├── api/            # USGS GeoJSON feed & 5-year FDSN country archive clients
├── audio/          # Web Audio API sub-bass seismic synthesizer
├── canvas/         # 3D TectonicGlobe, 2D TectonicMap, and SeismographDrum renderers
├── components/     # TopHud, FloatingToolDock, CommandPalette, EpicenterCard, Ledger
├── data/           # Tectonic plate arcs & world-atlas country geometry lookup
├── export/         # 4K exhibition sheet & country 5-year PNG poster exporters
├── types/          # Shared TypeScript domain types
└── utils/          # Spherical/Miller projections, waveform physics, and unit tests
```
