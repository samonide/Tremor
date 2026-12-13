import { getWorldCartography, TECTONIC_PLATE_ARCS } from '../data/plates';
import type {
  EarthquakeEvent,
  MagFilter,
  MapProjectionMode,
  SeismicChannel,
  SurfaceTheme,
  TimeWindow,
} from '../types/seismic';
import {
  computeGreatCircleRing,
  computeSubsolarPoint,
  projectSphere,
} from '../utils/globeMath';
import {
  computeShockwaveParams,
  computeWaveformSample,
  formatCoordinates,
  formatUtcTimestamp,
  getDepthColor,
  MIN_MILLER_LAT,
  projectNormalized,
} from '../utils/seismicMath';

export interface PosterExportOptions {
  events: EarthquakeEvent[];
  surface: SurfaceTheme;
  projectionMode: MapProjectionMode;
  timeWindow: TimeWindow;
  magFilter: MagFilter;
  selectedEvent: EarthquakeEvent | null;
}

const WIDTH = 3840;
const HEIGHT = 2160;

export async function exportArchivalPoster4K(options: PosterExportOptions): Promise<string> {
  const { events, surface, projectionMode, timeWindow, magFilter, selectedEvent } = options;
  const isLight = surface === 'cotton';

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 4K offscreen canvas');
  }

  // Crisp optical white on obsidian dark (or crisp slate on cool archival white)
  const bg = isLight ? '#F3F5F8' : '#06080D';
  const ink = isLight ? '#0B0F17' : '#F7F9FC';
  const inkSub = isLight ? '#526074' : '#9AA6B8';
  const hairline = isLight ? 'rgba(11, 15, 23, 0.14)' : 'rgba(230, 238, 250, 0.13)';
  const hairlineStrong = isLight ? 'rgba(11, 15, 23, 0.30)' : 'rgba(230, 238, 250, 0.28)';
  const vermilion = isLight ? '#D93829' : '#FF4B3A';

  // 1. Background plate
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Precision double neatlines
  const pad = 84;
  ctx.strokeStyle = hairlineStrong;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(pad, pad, WIDTH - pad * 2, HEIGHT - pad * 2);

  ctx.strokeStyle = hairline;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(pad + 14, pad + 14, WIDTH - (pad + 14) * 2, HEIGHT - (pad + 14) * 2);

  const innerX = pad + 44;
  const innerW = WIDTH - innerX * 2;

  // 2. Top Masthead Band
  const strongest =
    selectedEvent ??
    (events.length > 0 ? [...events].sort((a, b) => b.mag - a.mag)[0] : null);
  const nowMs = Date.now();
  const oldestMs =
    events.length > 0 ? Math.min(...events.map((e) => e.time)) : nowMs - 86_400_000;

  ctx.fillStyle = ink;
  ctx.font = '700 94px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TREMOR', innerX, pad + 112);

  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = inkSub;
  const viewTag = projectionMode === 'globe' ? '3D ORBITAL TECTONIC GLOBE' : '2D MILLER CARTOGRAPHIC PLATE';
  ctx.fillText(
    `${viewTag} · USGS LIVE SEISMIC TELEMETRY`,
    innerX + 430,
    pad + 100
  );

  // Right-side archival data stamp
  ctx.textAlign = 'right';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillStyle = ink;
  const maxMagLabel = strongest ? `MAX M${strongest.mag.toFixed(1)}` : 'NO EVENTS';
  ctx.fillText(
    `${events.length} EVENTS · ${maxMagLabel} · WINDOW ${timeWindow} · FILTER ${magFilter}`,
    WIDTH - innerX,
    pad + 76
  );

  ctx.font = '400 20px "JetBrains Mono", monospace';
  ctx.fillStyle = inkSub;
  ctx.fillText(
    `${formatUtcTimestamp(oldestMs)}  —  ${formatUtcTimestamp(nowMs)}`,
    WIDTH - innerX,
    pad + 112
  );

  // Masthead divider
  const mapTop = pad + 146;
  ctx.beginPath();
  ctx.strokeStyle = hairlineStrong;
  ctx.lineWidth = 1.5;
  ctx.moveTo(innerX, mapTop);
  ctx.lineTo(WIDTH - innerX, mapTop);
  ctx.stroke();

  // 3. Cartographic World Plate (3D Globe or 2D Flat Map)
  const mapX = innerX;
  const mapY = mapTop + 26;
  const mapW = innerW;
  const mapH = 1260;

  const carto = getWorldCartography();

  ctx.save();
  ctx.beginPath();
  ctx.rect(mapX, mapY, mapW, mapH);
  ctx.clip();

  if (projectionMode === 'globe') {
    const cx = mapX + mapW * 0.5;
    const cy = mapY + mapH * 0.5;
    const radius = Math.min(mapW, mapH) * 0.43;
    const camLon = strongest ? strongest.lon : -140;
    const camLat = strongest ? Math.max(-50, Math.min(50, strongest.lat)) : 18;

    // Subtle cosmic backdrop radial halo
    if (!isLight) {
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.85, cx, cy, radius * 1.48);
      halo.addColorStop(0, 'rgba(88, 180, 255, 0.16)');
      halo.addColorStop(0.5, 'rgba(56, 130, 220, 0.05)');
      halo.addColorStop(1, 'rgba(6, 8, 13, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(mapX, mapY, mapW, mapH);
    }

    // Outer orbital azimuth ring
    const ringR = radius * 1.075;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = hairline;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const major = deg % 30 === 0;
      const innerTick = ringR - (major ? 14 : 6);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * innerTick, cy + Math.sin(rad) * innerTick);
      ctx.lineTo(cx + Math.cos(rad) * ringR, cy + Math.sin(rad) * ringR);
      ctx.strokeStyle = major ? hairlineStrong : hairline;
      ctx.lineWidth = major ? 2 : 1;
      ctx.stroke();
    }

    // Sphere ocean fill with real-time subsolar shading
    const sun = computeSubsolarPoint(nowMs);
    const sunProj = projectSphere(sun.lon, sun.lat, camLon, camLat);
    const lx = cx + sunProj.x * radius * 0.55;
    const ly = cy - sunProj.y * radius * 0.55;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    const oceanGrad = ctx.createRadialGradient(lx, ly, radius * 0.08, cx, cy, radius * 1.15);
    if (isLight) {
      oceanGrad.addColorStop(0, '#FFFFFF');
      oceanGrad.addColorStop(0.6, '#E8EEF5');
      oceanGrad.addColorStop(1, '#CFD9E6');
    } else {
      oceanGrad.addColorStop(0, '#121B2E');
      oceanGrad.addColorStop(0.55, '#0B101B');
      oceanGrad.addColorStop(1, '#05070C');
    }
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

    // 30° spherical graticules
    ctx.strokeStyle = isLight ? 'rgba(11, 15, 23, 0.11)' : 'rgba(220, 234, 255, 0.10)';
    ctx.lineWidth = 1.2;
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath();
      let started = false;
      for (let lon = -180; lon <= 180; lon += 4) {
        const p = projectSphere(lon, lat, camLon, camLat);
        if (p.z >= 0) {
          const sx = cx + p.x * radius;
          const sy = cy - p.y * radius;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }
    for (let lon = -180; lon < 180; lon += 30) {
      ctx.beginPath();
      let started = false;
      for (let lat = -84; lat <= 84; lat += 4) {
        const p = projectSphere(lon, lat, camLon, camLat);
        if (p.z >= 0) {
          const sx = cx + p.x * radius;
          const sy = cy - p.y * radius;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }

    // Landmass fills & coastlines
    ctx.beginPath();
    for (const poly of carto.landPolygons) {
      for (const ring of poly) {
        if (ring.length < 3) continue;
        let visCount = 0;
        let started = false;
        for (let i = 0; i < ring.length; i++) {
          const p = projectSphere(ring[i][0], ring[i][1], camLon, camLat);
          if (p.z >= -0.02) {
            visCount++;
            const sx = cx + p.x * radius;
            const sy = cy - p.y * radius;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            started = false;
          }
        }
        if (visCount > 2) ctx.closePath();
      }
    }
    ctx.fillStyle = isLight ? 'rgba(11, 15, 23, 0.085)' : 'rgba(218, 232, 252, 0.105)';
    ctx.fill();
    ctx.strokeStyle = isLight ? 'rgba(11, 15, 23, 0.56)' : 'rgba(232, 240, 255, 0.54)';
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // Country interior borders
    ctx.beginPath();
    for (const line of carto.countryBorders) {
      if (line.length < 2) continue;
      let started = false;
      for (let i = 0; i < line.length; i++) {
        const p = projectSphere(line[i][0], line[i][1], camLon, camLat);
        if (p.z >= 0) {
          const sx = cx + p.x * radius;
          const sy = cy - p.y * radius;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        } else {
          started = false;
        }
      }
    }
    ctx.strokeStyle = isLight ? 'rgba(11, 15, 23, 0.28)' : 'rgba(220, 234, 255, 0.27)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Tectonic plate arcs
    ctx.beginPath();
    for (const arc of TECTONIC_PLATE_ARCS) {
      let started = false;
      for (let i = 0; i < arc.points.length; i++) {
        const p = projectSphere(arc.points[i][0], arc.points[i][1], camLon, camLat);
        if (p.z >= 0) {
          const sx = cx + p.x * radius;
          const sy = cy - p.y * radius;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        } else {
          started = false;
        }
      }
    }
    ctx.strokeStyle = isLight ? 'rgba(217, 56, 41, 0.28)' : 'rgba(255, 118, 84, 0.34)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([10, 10]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Geodesic great-circle shockwaves & epicenter cores
    for (const ev of events) {
      const p = projectSphere(ev.lon, ev.lat, camLon, camLat);
      if (p.z < 0.01) continue;
      const params = computeShockwaveParams(ev.mag);
      const color = getDepthColor(ev.depthBand, surface);

      for (let r = 1; r <= params.ringCount; r++) {
        const frac = r / params.ringCount;
        const angRad = (0.014 + (params.maxRadius / 620) * frac) * 1.4;
        const ringPts = computeGreatCircleRing(ev.lon, ev.lat, angRad, 28);
        ctx.beginPath();
        let started = false;
        for (const [rlon, rlat] of ringPts) {
          const rp = projectSphere(rlon, rlat, camLon, camLat);
          if (rp.z >= -0.01) {
            const sx = cx + rp.x * radius;
            const sy = cy - rp.y * radius;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = color;
        ctx.globalAlpha = (1 - frac * 0.65) * 0.72;
        ctx.lineWidth = params.strokeWidth * 2.0;
        ctx.stroke();
      }

      const sx = cx + p.x * radius;
      const sy = cy - p.y * radius;
      ctx.globalAlpha = 0.96;
      ctx.beginPath();
      ctx.arc(sx, sy, params.coreRadius * 2.1, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Fresnel atmospheric limb & 3D radial normal spikes extending outside limb
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = isLight ? 'rgba(11, 15, 23, 0.34)' : 'rgba(130, 198, 255, 0.45)';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    for (const ev of events) {
      if (ev.mag < 3.5) continue;
      const p = projectSphere(ev.lon, ev.lat, camLon, camLat);
      if (p.z < 0.05) continue;
      const color = getDepthColor(ev.depthBand, surface);
      const spikeScale = 1 + Math.min(0.24, Math.max(0.03, (ev.mag - 2.5) * 0.042));
      const sx = cx + p.x * radius;
      const sy = cy - p.y * radius;
      const ex = cx + p.x * radius * spikeScale;
      const ey = cy - p.y * radius * spikeScale;

      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = ev.mag >= 5 ? 3.2 : 2.0;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, ey, ev.mag >= 5 ? 5.5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = isLight ? color : '#FFFFFF';
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
    // 2D Flat Cartographic Plate
    ctx.lineWidth = 1.2;
    for (let lon = -180; lon <= 180; lon += 30) {
      const { nx } = projectNormalized(lon, 0);
      const sx = mapX + nx * mapW;
      ctx.beginPath();
      ctx.strokeStyle = lon === 0 ? hairlineStrong : hairline;
      ctx.moveTo(sx, mapY);
      ctx.lineTo(sx, mapY + mapH);
      ctx.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const { ny } = projectNormalized(0, lat);
      const sy = mapY + ny * mapH;
      ctx.beginPath();
      ctx.strokeStyle = lat === 0 ? hairlineStrong : hairline;
      ctx.moveTo(mapX, sy);
      ctx.lineTo(mapX + mapW, sy);
      ctx.stroke();
    }

    // World Atlas landmasses
    ctx.beginPath();
    for (const poly of carto.landPolygons) {
      for (const ring of poly) {
        if (ring.length < 2) continue;
        let maxLat = -90;
        for (const pt of ring) if (pt[1] > maxLat) maxLat = pt[1];
        if (maxLat < MIN_MILLER_LAT + 1) continue;

        let prevLon = ring[0][0];
        const p0 = projectNormalized(ring[0][0], ring[0][1]);
        ctx.moveTo(mapX + p0.nx * mapW, mapY + p0.ny * mapH);
        for (let i = 1; i < ring.length; i++) {
          const lon = ring[i][0];
          const lat = ring[i][1];
          const p = projectNormalized(lon, lat);
          if (Math.abs(lon - prevLon) > 180) {
            ctx.moveTo(mapX + p.nx * mapW, mapY + p.ny * mapH);
          } else {
            ctx.lineTo(mapX + p.nx * mapW, mapY + p.ny * mapH);
          }
          prevLon = lon;
        }
        ctx.closePath();
      }
    }
    ctx.fillStyle = isLight ? 'rgba(11, 15, 23, 0.065)' : 'rgba(218, 232, 252, 0.095)';
    ctx.fill();
    ctx.strokeStyle = isLight ? 'rgba(11, 15, 23, 0.50)' : 'rgba(232, 240, 255, 0.50)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Country interior borders
    ctx.beginPath();
    for (const line of carto.countryBorders) {
      if (line.length < 2) continue;
      let prevLon = line[0][0];
      const p0 = projectNormalized(line[0][0], line[0][1]);
      ctx.moveTo(mapX + p0.nx * mapW, mapY + p0.ny * mapH);
      for (let i = 1; i < line.length; i++) {
        const lon = line[i][0];
        const lat = line[i][1];
        const p = projectNormalized(lon, lat);
        if (Math.abs(lon - prevLon) > 180) {
          ctx.moveTo(mapX + p.nx * mapW, mapY + p.ny * mapH);
        } else {
          ctx.lineTo(mapX + p.nx * mapW, mapY + p.ny * mapH);
        }
        prevLon = lon;
      }
    }
    ctx.strokeStyle = isLight ? 'rgba(11, 15, 23, 0.25)' : 'rgba(220, 234, 255, 0.25)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Tectonic plate arcs
    ctx.beginPath();
    for (const arc of TECTONIC_PLATE_ARCS) {
      if (arc.points.length < 2) continue;
      let prevLon = arc.points[0][0];
      const p0 = projectNormalized(arc.points[0][0], arc.points[0][1]);
      ctx.moveTo(mapX + p0.nx * mapW, mapY + p0.ny * mapH);
      for (let i = 1; i < arc.points.length; i++) {
        const [lon, lat] = arc.points[i];
        const p = projectNormalized(lon, lat);
        if (Math.abs(lon - prevLon) > 180) {
          ctx.moveTo(mapX + p.nx * mapW, mapY + p.ny * mapH);
        } else {
          ctx.lineTo(mapX + p.nx * mapW, mapY + p.ny * mapH);
        }
        prevLon = lon;
      }
    }
    ctx.strokeStyle = isLight ? 'rgba(217, 56, 41, 0.28)' : 'rgba(255, 118, 84, 0.30)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([10, 10]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Shockwaves for all visible events
    for (const ev of events) {
      const { nx, ny } = projectNormalized(ev.lon, ev.lat);
      const sx = mapX + nx * mapW;
      const sy = mapY + ny * mapH;
      const params = computeShockwaveParams(ev.mag);
      const color = getDepthColor(ev.depthBand, surface);
      const scaleFactor = 2.4;

      for (let r = 1; r <= params.ringCount; r++) {
        const frac = r / params.ringCount;
        const rad = (params.coreRadius + params.maxRadius * frac) * scaleFactor;
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = (1 - frac * 0.65) * 0.65;
        ctx.lineWidth = params.strokeWidth * 1.9;
        ctx.stroke();
      }

      ctx.globalAlpha = 0.94;
      ctx.beginPath();
      ctx.arc(sx, sy, params.coreRadius * 2.1, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Highlight strongest/selected epicenter on 2D print
    if (strongest) {
      const { nx, ny } = projectNormalized(strongest.lon, strongest.lat);
      const sx = mapX + nx * mapW;
      const sy = mapY + ny * mapH;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(sx - 34, sy - 34, 68, 68);
    }
  }

  ctx.restore();

  // Map plate border
  ctx.strokeStyle = hairlineStrong;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(mapX, mapY, mapW, mapH);

  // 4. Lower 3-Channel Seismograph Trace Strip
  const drumTop = mapY + mapH + 34;
  const drumH = 380;
  ctx.fillStyle = isLight ? '#E9EDF3' : '#080B12';
  ctx.fillRect(innerX, drumTop, innerW, drumH);
  ctx.strokeStyle = hairlineStrong;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(innerX, drumTop, innerW, drumH);

  // Centimeter chart gridlines
  ctx.beginPath();
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 1;
  for (let gx = innerX + 60; gx < innerX + innerW; gx += 60) {
    ctx.moveTo(gx, drumTop);
    ctx.lineTo(gx, drumTop + drumH);
  }
  ctx.stroke();

  const channels: Array<{ key: SeismicChannel; label: string }> = [
    { key: 'P', label: 'P-WAVE' },
    { key: 'S', label: 'S-WAVE' },
    { key: 'SURFACE', label: 'SURFACE' },
  ];

  const topEvents = [...events].sort((a, b) => b.mag - a.mag).slice(0, 6);
  const traceStartX = innerX + 190;
  const traceEndX = innerX + innerW - 36;
  const traceW = traceEndX - traceStartX;
  const laneH = drumH / 3;

  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c];
    const cy = drumTop + laneH * (c + 0.5);

    if (c > 0) {
      ctx.beginPath();
      ctx.strokeStyle = hairline;
      ctx.lineWidth = 1.2;
      ctx.moveTo(innerX, drumTop + laneH * c);
      ctx.lineTo(innerX + innerW, drumTop + laneH * c);
      ctx.stroke();
    }

    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.fillText(ch.label, innerX + 26, cy + 8);

    const steps = 1600;
    const totalSec = 22;
    const ampPx = laneH * 0.42;

    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const t = frac * totalSec;
      let val =
        Math.sin(t * 9 + c * 1.7) * 0.025 + Math.cos(t * 23 - c) * 0.015;
      topEvents.forEach((ev, idx) => {
        const onset = 1.4 + idx * 3.2;
        const dt = t - onset;
        if (dt >= 0 && dt <= 9.5) {
          val += computeWaveformSample(dt, Math.max(3.0, ev.mag), ev.depthKm, ch.key);
        }
      });
      const x = traceStartX + frac * traceW;
      const y = cy - Math.max(-1, Math.min(1, val)) * ampPx;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Vermilion peak highlight pass
    ctx.beginPath();
    let inPeak = false;
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const t = frac * totalSec;
      let val =
        Math.sin(t * 9 + c * 1.7) * 0.025 + Math.cos(t * 23 - c) * 0.015;
      topEvents.forEach((ev, idx) => {
        const onset = 1.4 + idx * 3.2;
        const dt = t - onset;
        if (dt >= 0 && dt <= 9.5) {
          val += computeWaveformSample(dt, Math.max(3.0, ev.mag), ev.depthKm, ch.key);
        }
      });
      const x = traceStartX + frac * traceW;
      const y = cy - Math.max(-1, Math.min(1, val)) * ampPx;
      if (Math.abs(val) >= 0.34) {
        if (!inPeak) {
          ctx.moveTo(x, y);
          inPeak = true;
        } else {
          ctx.lineTo(x, y);
        }
      } else {
        inPeak = false;
      }
    }
    ctx.strokeStyle = vermilion;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }

  // 5. Footer Colophon & Depth Key
  const footerY = HEIGHT - pad - 42;
  const legendItems: Array<{ label: string; color: string }> = [
    { label: 'SHALLOW (<70 KM)', color: getDepthColor('shallow', surface) },
    { label: 'INTERMEDIATE (70–300 KM)', color: getDepthColor('intermediate', surface) },
    { label: 'DEEP (>300 KM)', color: getDepthColor('deep', surface) },
  ];

  let lx = innerX;
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  for (const item of legendItems) {
    ctx.beginPath();
    ctx.arc(lx + 10, footerY - 7, 9, 0, Math.PI * 2);
    ctx.fillStyle = item.color;
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.fillText(item.label, lx + 28, footerY);
    lx += ctx.measureText(item.label).width + 78;
  }

  // Featured epicenter coordinates on right footer
  ctx.textAlign = 'right';
  ctx.fillStyle = inkSub;
  const focusStamp = strongest
    ? `FEATURED EPICENTER: M${strongest.mag.toFixed(1)} ${strongest.place.toUpperCase()} (${formatCoordinates(strongest.lat, strongest.lon)} · ${strongest.depthKm.toFixed(1)} KM)`
    : 'EDITION 3840×2160 · SEISMIC SPECIMEN PLATE';
  ctx.fillText(focusStamp, WIDTH - innerX, footerY);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to encode 4K PNG blob'));
    }, 'image/png');
  });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `tremor-4k-${projectionMode}-${surface}-${timeWindow.toLowerCase()}-${stamp}.png`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);

  return filename;
}
