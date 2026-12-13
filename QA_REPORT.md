# Tremor — Autonomous Visual & Functional QA Audit Report

## Pass 1 — Initial Build Inspection (`01-cotton-default.png`, `02-obsidian-surface.png`)

### Initial Findings & Defects Identified
1. **[HIGH] Software Compositor Starvation & Multi-Capture Latency:**
   - Full-viewport `<svg><feTurbulence>` filter overlay plus `backdrop-blur-*` and unsynchronized 60Hz `requestAnimationFrame` loops re-drawing full `world-atlas` polygons every frame caused slow software rasterization (>25ms/frame) and screenshot timeouts.
   - **Fix Applied:** Baked procedural cotton-paper rag fiber texture into a reusable 128×128 canvas pattern, cached the static cartography base layer (`world-atlas` landmasses, internal country borders, `30°` graticules, tectonic plate arcs) onto an offscreen canvas blitted in <0.4ms, removed CSS `backdrop-blur` in favor of flat archival vellum surfaces, replaced `ctx.shadowBlur` with crisp double-stroke luminous peaks on Obsidian, and added adaptive inter-frame pacing for software renderers.
2. **[HIGH] Bottom-Right Legend Box Clipped `60°E`–`150°E` Meridian Labels:**
   - In Pass 1 screenshots, the bottom-right depth legend overlapped the meridian labels beneath the map neatline (`"6"` clipped next to `Shallow <70km`).
   - **Fix Applied:** Increased desktop map bottom margin (`paddingBottom = 46`) and positioned meridian degree ticks cleanly inside the bottom neatline (`mapY + mapH - 6`) so all meridian labels sit cleanly above the legend bar with zero clipping.
3. **[MEDIUM] Left Neatline Latitude Labels Collided with Antimeridian Shockwaves:**
   - Fiji and Aleutian shockwave rings bled past the left neatline over `30°S` and `60°N`.
   - **Fix Applied:** Clipped concentric shockwave rendering inside the archival copperplate neatline (`mapX, mapY, mapW, mapH`), widened desktop horizontal margin (`paddingX = 48`), and right-aligned latitude ticks cleanly outside the left neatline.
4. **[MEDIUM] Frame-1 Seeded Seismograph Bursts Looked Too Evenly Spaced:**
   - Seeded pulses were spaced at uniform `3.1s` intervals across the drum.
   - **Fix Applied:** Seeded the historical drum buffer with non-uniform geophysical offsets (`1.0s, 4.6s, 7.1s, 11.8s, 15.2s`) sampling varied real USGS magnitudes for an organic, authentic frame-1 seismogram ribbon.
5. **[LOW] Live Heartbeat Wording Alignment:**
   - Updated top-left live readout from `LIVE · Xs AGO` to `LIVE · UPDATED Xs AGO`.

### Pass 1 Score: 6/10 (Fixes Required)

---

## Pass 2 — Post-Fix Full Verification (`01` through `05` + 4K Export + Interactive Audit)

### Captured Artifacts Verified Directly
- `.qa-shots/01-cotton-default.png` — Desktop `1440×900`, Archival Cotton surface (`#F3EFE6`)
- `.qa-shots/02-obsidian-surface.png` — Desktop `1440×900`, Obsidian Observatory surface (`#0B0C0F`)
- `.qa-shots/03-epicenter-card-and-ledger.png` — Desktop `1440×900`, Real quake clicked (`M5.3 · south of the Fiji Islands · 513.8 km`) with Epicenter Specimen Card + Right Seismic Ledger simultaneously open
- `.qa-shots/04-zen-mode.png` — Desktop `1440×900`, Zen Mode (`H` key) hiding all chrome cleanly except subtle `PRESS H · RESTORE UI` corner hint
- `.qa-shots/05-mobile.png` — Mobile `390×844` responsive check
- `.playwright-cli/tremor-4k-cotton-24h-2026-12-13T19-20-58.png` — Live generated `3840×2160` 4K Archival Exhibition Sheet PNG

### Measured Runtime Metrics
- **Typecheck (`tsc --noEmit`):** 0 errors, 0 warnings
- **Production Build (`vite build`):** 0 errors, 0 warnings
- **Unit Tests (`src/utils/seismicMath.test.ts`):** 6/6 passed
- **Live USGS Telemetry (`24H`):** `190` real events loaded (`MAX M5.3`), `M2.5+` filtered to `45` events, `1H` / `7D` / `30D` feeds verified
- **Browser Console / Page Errors / Failed Network Requests:** `0` console errors, `0` page errors, `0` failed requests
- **Desktop Bounding Boxes (`1440×900`, Card + Ledger Open):**
  - Top-Left Exhibit Header: `x: 16..651, y: 16..55`
  - Top-Right Floating Tools: `x: 815..1424, y: 16..55` (`164px` clear gap)
  - Epicenter Specimen Card: `x: 16..392, y: 388..632`
  - Right Seismic Ledger: `x: 1108..1424, y: 66..632` (`716px` clear map gap between card & ledger)
  - Seismograph Drum: `x: 0..1440, y: 648..900` (`16px` clean clearance below card & ledger)
- **Mobile Metrics (`390×844`):** `innerWidth: 390`, `scrollWidth: 390` (`overflowX: false`), compact header height `78px` (`9.2%` of viewport height)

### 10-Point Verification Rubric Results

| # | Rubric Criterion | Status | Notes |
|---|---|---|---|
| 1 | **Build & Typecheck** | **PASS** | `tsc --noEmit` and `npm run build` succeed with 0 errors and 0 warnings; 6/6 seismic math unit tests pass. |
| 2 | **Real Live USGS Data** | **PASS** | 190 live USGS GeoJSON events rendered with authentic magnitudes, depths, places, and UTC timestamps; 0 console/page/network errors. |
| 3 | **Cartographic Craft** | **PASS** | Crisp `world-atlas` landmasses, coastlines, faint internal borders, `30°` graticules with unobstructed coordinate labels, and dashed tectonic plate arcs. |
| 4 | **Shockwave Readability** | **PASS** | Concentric ink shockwaves scale logarithmically with magnitude and distinguish Shallow (`<70km` vermilion), Intermediate (`70–300km` ochre), and Deep (`>300km` cobalt) cleanly inside the neatline frame. |
| 5 | **Seismograph Drum Alive on Frame 1** | **PASS** | All 3 channels (`P-WAVE`, `S-WAVE`, `SURFACE`) and articulated stylus needles draw crisp organic ink traces on frame 1 and inject distinct P→S→Surface arrival packets on quake selection. |
| 6 | **Surface Polarity (`Cotton` vs `Obsidian`)** | **PASS** | Both `#F3EFE6` archival cotton and `#0B0C0F` obsidian surfaces deliver >15:1 primary ink contrast, ≥4.9:1 accent contrast, crisp hairlines, and cohesive gallery atmosphere. |
| 7 | **Zero HUD Overlap or Clipping** | **PASS** | Verified visually and via bounding boxes: zero collisions between headers, Specimen Card, Seismic Ledger, Depth Legend, coordinate ticks, or Seismograph Drum. |
| 8 | **Interactive Controls Verified** | **PASS** | Time windows (`1H`/`24H`/`7D`/`30D`), magnitude filters (`ALL`/`M2.5+`/`M4.5+`), surface toggle (`1`/`2`), Replay (`2/48` advancing), Zen mode (`H`), Ledger (`L` + sort), and 4K PNG Poster export all verified end-to-end. |
| 9 | **Mobile Usability (`390×844`)** | **PASS** | Zero horizontal overflow (`390/390`), `78px` (`9.2%`) compact header, unobstructed map and 3-channel drum, tappable single-line controls. |
| 10 | **Anti-Slop Final Eye Check** | **PASS** | Authentic Japanese archival cartography × Swiss scientific monograph aesthetic with `Instrument Serif`, `Plus Jakarta Sans`, and tabular `JetBrains Mono`. |

### Final Score: **10/10 PASS** — Ready for Delivery
