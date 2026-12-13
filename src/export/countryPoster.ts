import type { CountryGeometry } from '../data/plates';
import type { EarthquakeEvent, SurfaceTheme } from '../types/seismic';
import {
  computeCountryFiveYearStats,
  computeCountryFocusCamera,
  formatQuakeHistoryTime,
} from '../utils/countryQuakeMath';
import {
  computeShockwaveParams,
  formatCoordinates,
  getDepthColor,
} from '../utils/seismicMath';

export interface CountryPosterOptions {
  country: CountryGeometry;
  events: EarthquakeEvent[];
  surface: SurfaceTheme;
}

function slugifyCountry(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'country';
}

function formatUtcDateShort(ms: number): string {
  const d = new Date(ms);
  const months = [
    'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
    'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
  ];
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${months[d.getUTCMonth()]} ${day}, ${d.getUTCFullYear()}`;
}

/**
 * Generates and downloads a crisp 2400x1600 archival PNG specimen poster
 * isolating ONLY the focused country's silhouette and its last 5 years of USGS earthquakes.
 */
export async function exportCountryPosterPNG(
  options: CountryPosterOptions
): Promise<void> {
  const { country, events, surface } = options;
  const W = 2400;
  const H = 1600;
  const isDark = surface === 'obsidian';

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const palette = isDark
    ? {
        bg: '#06080D',
        bgInner: '#0C1220',
        panel: '#0B0F18',
        ink: '#F7F9FC',
        secondary: '#A6B5C9',
        muted: '#6E7F97',
        hairline: 'rgba(218, 232, 255, 0.14)',
        hairlineStrong: 'rgba(218, 232, 255, 0.28)',
        landFill: 'rgba(124, 196, 250, 0.14)',
        landStroke: '#93D5FF',
        grid: 'rgba(180, 206, 244, 0.08)',
        accent: '#FF4F38',
        ice: '#7CC4FA',
      }
    : {
        bg: '#F3F5F8',
        bgInner: '#FFFFFF',
        panel: '#FFFFFF',
        ink: '#0B0F17',
        secondary: '#3B485B',
        muted: '#66758A',
        hairline: 'rgba(15, 23, 42, 0.12)',
        hairlineStrong: 'rgba(15, 23, 42, 0.26)',
        landFill: 'rgba(29, 78, 216, 0.09)',
        landStroke: '#1D4ED8',
        grid: 'rgba(15, 23, 42, 0.075)',
        accent: '#D93420',
        ice: '#1D4ED8',
      };

  // 1. Archival Canvas Background
  const bgGrad = ctx.createRadialGradient(W * 0.38, H * 0.48, 120, W * 0.45, H * 0.5, W * 0.85);
  bgGrad.addColorStop(0, palette.bgInner);
  bgGrad.addColorStop(1, palette.bg);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle registration border
  const margin = 64;
  ctx.strokeStyle = palette.hairlineStrong;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(margin, margin, W - margin * 2, H - margin * 2);

  // Compute layout: Left Specimen Plate (isolated country), Right Telemetry Column
  const headerH = 148;
  const plateX = margin + 40;
  const plateY = margin + headerH;
  const plateW = 1510;
  const plateH = H - margin * 2 - headerH - 44;

  const sideX = plateX + plateW + 38;
  const sideY = plateY;
  const sideW = W - margin - 40 - sideX;
  const sideH = plateH;

  // 2. Top Archival Masthead
  const now = new Date();
  const curYear = now.getUTCFullYear();
  const startYear = curYear - 5;
  const stats = computeCountryFiveYearStats(events, now.getTime());
  const camera = computeCountryFocusCamera(country);

  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.arc(plateX + 8, margin + 52, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.muted;
  ctx.textAlign = 'left';
  ctx.fillText(
    `TREMOR · COUNTRY SEISMIC SPECIMEN · ${startYear}–${curYear} USGS 5-YEAR ARCHIVE`,
    plateX + 26,
    margin + 58
  );

  ctx.font = '700 62px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText(country.name.toUpperCase(), plateX, margin + 120);

  // Right masthead coordinates & date
  ctx.textAlign = 'right';
  ctx.font = '500 17px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.secondary;
  ctx.fillText(
    `CENTER ${formatCoordinates(camera.lat, camera.lon)}`,
    W - margin - 40,
    margin + 66
  );
  ctx.fillStyle = palette.muted;
  ctx.fillText(
    `GENERATED ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    W - margin - 40,
    margin + 98
  );

  // Divider under masthead
  ctx.beginPath();
  ctx.moveTo(plateX, plateY - 18);
  ctx.lineTo(W - margin - 40, plateY - 18);
  ctx.strokeStyle = palette.hairline;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 3. Isolated Country Cartographic Plate
  ctx.fillStyle = isDark ? 'rgba(6, 10, 18, 0.72)' : 'rgba(248, 250, 252, 0.9)';
  ctx.fillRect(plateX, plateY, plateW, plateH);
  ctx.strokeStyle = palette.hairlineStrong;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(plateX, plateY, plateW, plateH);

  // Project ONLY this country using local aspect-corrected equirectangular coordinates
  const bbox = camera.mainBBox;
  const centerLon = (bbox.minLon + bbox.maxLon) * 0.5;
  const centerLat = (bbox.minLat + bbox.maxLat) * 0.5;
  const cosLat = Math.max(0.32, Math.cos((centerLat * Math.PI) / 180));

  const rawLonSpan = Math.max(2.2, bbox.maxLon - bbox.minLon);
  const rawLatSpan = Math.max(2.2, bbox.maxLat - bbox.minLat);

  // Generous 18% breathing room around the country silhouette so coastal quakes & shockwaves fit cleanly
  const padLon = Math.max(1.2, rawLonSpan * 0.18);
  const padLat = Math.max(1.2, rawLatSpan * 0.18);

  const viewLonSpan = rawLonSpan + padLon * 2;
  const viewLatSpan = rawLatSpan + padLat * 2;

  const geoAspect = (viewLonSpan * cosLat) / viewLatSpan;
  const innerPad = 62;
  const drawW = plateW - innerPad * 2;
  const drawH = plateH - innerPad * 2;
  const plateAspect = drawW / drawH;

  let scalePxPerDegLat: number;
  if (geoAspect > plateAspect) {
    scalePxPerDegLat = drawW / (viewLonSpan * cosLat);
  } else {
    scalePxPerDegLat = drawH / viewLatSpan;
  }
  const scalePxPerDegLon = scalePxPerDegLat * cosLat;

  const plateCx = plateX + plateW * 0.5;
  const plateCy = plateY + plateH * 0.5;

  const projectLocal = (lon: number, lat: number): { x: number; y: number } => {
    let dLon = lon - centerLon;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    return {
      x: plateCx + dLon * scalePxPerDegLon,
      y: plateCy - (lat - centerLat) * scalePxPerDegLat,
    };
  };

  // Clip inside plate
  ctx.save();
  ctx.beginPath();
  ctx.rect(plateX + 1, plateY + 1, plateW - 2, plateH - 2);
  ctx.clip();

  // Adaptive local lat/lon graticule
  const maxSpan = Math.max(viewLonSpan, viewLatSpan);
  const gridStep =
    maxSpan > 40 ? 10 : maxSpan > 18 ? 5 : maxSpan > 8 ? 2 : 1;

  const minGridLon = Math.floor((centerLon - plateW / (2 * scalePxPerDegLon)) / gridStep) * gridStep;
  const maxGridLon = Math.ceil((centerLon + plateW / (2 * scalePxPerDegLon)) / gridStep) * gridStep;
  const minGridLat = Math.floor((centerLat - plateH / (2 * scalePxPerDegLat)) / gridStep) * gridStep;
  const maxGridLat = Math.ceil((centerLat + plateH / (2 * scalePxPerDegLat)) / gridStep) * gridStep;

  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  ctx.font = '400 13px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.muted;

  for (let lon = minGridLon; lon <= maxGridLon; lon += gridStep) {
    const p = projectLocal(lon, centerLat);
    if (p.x < plateX + 20 || p.x > plateX + plateW - 20) continue;
    ctx.beginPath();
    ctx.moveTo(p.x, plateY);
    ctx.lineTo(p.x, plateY + plateH);
    ctx.stroke();

    const normLon = ((lon + 180) % 360 + 360) % 360 - 180;
    const tag =
      Math.abs(normLon) < 0.01
        ? '0°'
        : normLon > 0
          ? `${Math.round(normLon)}°E`
          : `${Math.round(Math.abs(normLon))}°W`;
    ctx.textAlign = 'center';
    ctx.fillText(tag, p.x, plateY + plateH - 14);
  }

  for (let lat = minGridLat; lat <= maxGridLat; lat += gridStep) {
    if (lat < -85 || lat > 85) continue;
    const p = projectLocal(centerLon, lat);
    if (p.y < plateY + 24 || p.y > plateY + plateH - 30) continue;
    ctx.beginPath();
    ctx.moveTo(plateX, p.y);
    ctx.lineTo(plateX + plateW, p.y);
    ctx.stroke();

    const tag =
      Math.abs(lat) < 0.01
        ? 'EQ'
        : lat > 0
          ? `${Math.round(lat)}°N`
          : `${Math.round(Math.abs(lat))}°S`;
    ctx.textAlign = 'left';
    ctx.fillText(tag, plateX + 14, p.y - 5);
  }

  // Draw ONLY the selected country's silhouette polygons
  ctx.beginPath();
  for (const poly of country.polygons) {
    for (const ring of poly) {
      if (ring.length < 3) continue;
      // Skip distant overseas territories outside the framed view
      let insideFrame = false;
      for (const pt of ring) {
        const p = projectLocal(pt[0], pt[1]);
        if (
          p.x >= plateX - 240 &&
          p.x <= plateX + plateW + 240 &&
          p.y >= plateY - 240 &&
          p.y <= plateY + plateH + 240
        ) {
          insideFrame = true;
          break;
        }
      }
      if (!insideFrame) continue;

      const first = projectLocal(ring[0][0], ring[0][1]);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < ring.length; i++) {
        const p = projectLocal(ring[i][0], ring[i][1]);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
    }
  }

  // Luminous subtle halo around the isolated nation
  if (isDark) {
    ctx.save();
    ctx.shadowColor = 'rgba(124, 196, 250, 0.35)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = palette.landFill;
    ctx.fill();
    ctx.restore();
  } else {
    ctx.fillStyle = palette.landFill;
    ctx.fill();
  }
  ctx.strokeStyle = palette.landStroke;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Plot all 5-year earthquakes inside/around the country (weakest first, strongest on top)
  const byMagAsc = [...events].sort((a, b) => a.mag - b.mag);
  const topThreshold =
    byMagAsc.length > 22
      ? byMagAsc[byMagAsc.length - 18].mag
      : 0;

  for (const ev of byMagAsc) {
    const p = projectLocal(ev.lon, ev.lat);
    if (
      p.x < plateX - 80 ||
      p.x > plateX + plateW + 80 ||
      p.y < plateY - 80 ||
      p.y > plateY + plateH + 80
    ) {
      continue;
    }

    const params = computeShockwaveParams(ev.mag);
    const color = getDepthColor(ev.depthBand, surface);
    const isPeak = stats.strongest?.id === ev.id;
    const isNotable = isPeak || ev.mag >= topThreshold;
    const rings = isPeak ? 4 : isNotable ? (ev.mag >= 5.5 ? 3 : 2) : 0;

    for (let r = 1; r <= rings; r++) {
      const frac = r / rings;
      const rad = (params.coreRadius + frac * params.maxRadius * 1.15) * (isPeak ? 1.55 : 1.05);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.globalAlpha = (1 - frac * 0.65) * (isPeak ? 0.88 : ev.mag >= 5.0 ? 0.56 : 0.36);
      ctx.lineWidth = isPeak ? 2.2 : ev.mag >= 5.0 ? 1.45 : 1.0;
      ctx.stroke();
    }

    ctx.globalAlpha = isPeak ? 1 : isNotable ? 0.94 : 0.72;
    ctx.beginPath();
    ctx.arc(
      p.x,
      p.y,
      Math.max(2.6, params.coreRadius * (isPeak ? 1.65 : isNotable ? 1.15 : 0.78)),
      0,
      Math.PI * 2
    );
    ctx.fillStyle = color;
    ctx.fill();

    if (isPeak) {
      ctx.globalAlpha = 1;
      const ret = 22;
      const tick = 8;
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - ret, p.y - ret + tick);
      ctx.lineTo(p.x - ret, p.y - ret);
      ctx.lineTo(p.x - ret + tick, p.y - ret);
      ctx.moveTo(p.x + ret - tick, p.y - ret);
      ctx.lineTo(p.x + ret, p.y - ret);
      ctx.lineTo(p.x + ret, p.y - ret + tick);
      ctx.moveTo(p.x + ret, p.y + ret - tick);
      ctx.lineTo(p.x + ret, p.y + ret);
      ctx.lineTo(p.x + ret - tick, p.y + ret);
      ctx.moveTo(p.x - ret + tick, p.y + ret);
      ctx.lineTo(p.x - ret, p.y + ret);
      ctx.lineTo(p.x - ret, p.y + ret - tick);
      ctx.stroke();

      const tag = `PEAK M${ev.mag.toFixed(1)} · ${formatUtcDateShort(ev.time)}`;
      ctx.font = '600 15px "JetBrains Mono", monospace';
      const tw = ctx.measureText(tag).width;
      const bx = p.x + ret + 12 + tw + 24 > plateX + plateW ? p.x - ret - tw - 34 : p.x + ret + 12;
      const by = Math.max(plateY + 18, Math.min(plateY + plateH - 44, p.y - 16));
      ctx.fillStyle = isDark ? 'rgba(8, 12, 20, 0.94)' : 'rgba(255, 255, 255, 0.96)';
      ctx.fillRect(bx, by, tw + 22, 32);
      ctx.strokeStyle = palette.hairlineStrong;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx, by, tw + 22, 32);
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.fillText(tag, bx + 11, by + 21);
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore(); // end plate clip

  // Bottom-left Depth Legend inside plate
  const legendY = plateY + 34;
  let legendX = plateX + 26;
  ctx.font = '500 14px "JetBrains Mono", monospace';
  const legendItems: Array<{ label: string; band: 'shallow' | 'intermediate' | 'deep' }> = [
    { label: 'SHALLOW <70KM', band: 'shallow' },
    { label: 'INTERMEDIATE 70-300KM', band: 'intermediate' },
    { label: 'DEEP >300KM', band: 'deep' },
  ];
  for (const item of legendItems) {
    ctx.fillStyle = getDepthColor(item.band, surface);
    ctx.beginPath();
    ctx.arc(legendX, legendY - 4, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.secondary;
    ctx.textAlign = 'left';
    ctx.fillText(item.label, legendX + 13, legendY);
    legendX += ctx.measureText(item.label).width + 42;
  }

  // 4. Right Telemetry Specimen Column
  ctx.fillStyle = palette.panel;
  ctx.fillRect(sideX, sideY, sideW, sideH);
  ctx.strokeStyle = palette.hairlineStrong;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(sideX, sideY, sideW, sideH);

  let curY = sideY + 46;
  const colPad = 32;
  const innerW = sideW - colPad * 2;

  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.muted;
  ctx.textAlign = 'left';
  ctx.fillText('5-YEAR SEISMIC SUMMARY', sideX + colPad, curY);
  curY += 26;

  // 3 KPI Boxes
  const kpiW = (innerW - 24) / 3;
  const kpis = [
    { label: 'EVENTS', value: String(stats.total) },
    { label: 'PEAK MAG', value: stats.maxMag !== null ? `M${stats.maxMag.toFixed(1)}` : '—' },
    { label: 'AVG DEPTH', value: `${Math.round(stats.avgDepthKm)} KM` },
  ];
  kpis.forEach((k, idx) => {
    const kx = sideX + colPad + idx * (kpiW + 12);
    ctx.strokeStyle = palette.hairline;
    ctx.lineWidth = 1;
    ctx.strokeRect(kx, curY, kpiW, 86);
    ctx.font = '500 12px "JetBrains Mono", monospace';
    ctx.fillStyle = palette.muted;
    ctx.fillText(k.label, kx + 14, curY + 26);
    ctx.font = '700 30px "JetBrains Mono", monospace';
    ctx.fillStyle = idx === 1 && stats.maxMag !== null ? palette.accent : palette.ink;
    ctx.fillText(k.value, kx + 14, curY + 66);
  });
  curY += 126;

  // 5-Year Annual Bar Chart
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.muted;
  ctx.fillText('ANNUAL ACTIVITY (5 YEARS)', sideX + colPad, curY);
  curY += 20;

  const chartH = 150;
  const maxYearCount = Math.max(1, ...stats.yearlyCounts.map((y) => y.count));
  const barGap = 16;
  const barW = (innerW - barGap * (stats.yearlyCounts.length - 1)) / stats.yearlyCounts.length;

  stats.yearlyCounts.forEach((item, idx) => {
    const bx = sideX + colPad + idx * (barW + barGap);
    const bh = Math.max(6, (item.count / maxYearCount) * (chartH - 36));
    const by = curY + (chartH - 26) - bh;

    ctx.fillStyle = isDark ? 'rgba(218, 232, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)';
    ctx.fillRect(bx, curY + 8, barW, chartH - 34);

    ctx.fillStyle = idx === stats.yearlyCounts.length - 1 ? palette.accent : palette.ice;
    ctx.fillRect(bx, by, barW, bh);

    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'center';
    ctx.fillText(String(item.count), bx + barW * 0.5, by - 7);

    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillStyle = palette.muted;
    ctx.fillText(String(item.year), bx + barW * 0.5, curY + chartH);
  });
  curY += chartH + 44;

  // Depth Split Bar
  ctx.textAlign = 'left';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.muted;
  ctx.fillText('FOCAL DEPTH DISTRIBUTION', sideX + colPad, curY);
  curY += 18;

  const totalDepth = Math.max(1, stats.total);
  const sW = (stats.shallowCount / totalDepth) * innerW;
  const iW = (stats.intermediateCount / totalDepth) * innerW;
  const dW = innerW - sW - iW;

  ctx.fillStyle = getDepthColor('shallow', surface);
  ctx.fillRect(sideX + colPad, curY, sW, 12);
  ctx.fillStyle = getDepthColor('intermediate', surface);
  ctx.fillRect(sideX + colPad + sW, curY, iW, 12);
  ctx.fillStyle = getDepthColor('deep', surface);
  ctx.fillRect(sideX + colPad + sW + iW, curY, dW, 12);

  curY += 32;
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.secondary;
  ctx.fillText(
    `SHALLOW ${stats.shallowCount}   ·   MID ${stats.intermediateCount}   ·   DEEP ${stats.deepCount}`,
    sideX + colPad,
    curY
  );
  curY += 46;

  // Divider
  ctx.beginPath();
  ctx.moveTo(sideX + colPad, curY - 18);
  ctx.lineTo(sideX + sideW - colPad, curY - 18);
  ctx.strokeStyle = palette.hairline;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Top 5 Strongest 5-Year Earthquakes
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.muted;
  ctx.fillText('STRONGEST RECORDED (LAST 5 YEARS)', sideX + colPad, curY + 8);
  curY += 34;

  const topFive = [...events].sort((a, b) => b.mag - a.mag).slice(0, 6);
  if (topFive.length === 0) {
    ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = palette.muted;
    ctx.fillText('No USGS events recorded inside this boundary.', sideX + colPad, curY + 24);
  } else {
    for (const ev of topFive) {
      if (curY + 72 > sideY + sideH - 42) break;
      ctx.strokeStyle = palette.hairline;
      ctx.lineWidth = 1;
      ctx.strokeRect(sideX + colPad, curY, innerW, 68);

      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.fillStyle = getDepthColor(ev.depthBand, surface);
      ctx.textAlign = 'left';
      ctx.fillText(`M${ev.mag.toFixed(1)}`, sideX + colPad + 14, curY + 42);

      const cleanPlace =
        ev.place.length > 34 ? `${ev.place.slice(0, 33)}…` : ev.place;
      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = palette.ink;
      ctx.fillText(cleanPlace, sideX + colPad + 98, curY + 28);

      ctx.font = '400 13px "JetBrains Mono", monospace';
      ctx.fillStyle = palette.muted;
      ctx.fillText(
        `${formatUtcDateShort(ev.time)} · ${Math.round(ev.depthKm)} km depth`,
        sideX + colPad + 98,
        curY + 52
      );

      curY += 80;
    }
  }

  // Footer attribution inside right panel
  ctx.font = '400 12px "JetBrains Mono", monospace';
  ctx.fillStyle = palette.muted;
  ctx.textAlign = 'left';
  ctx.fillText(
    `DATA: USGS FDSN EVENT API · ${formatQuakeHistoryTime(now.getTime(), now.getTime()).toUpperCase()}`,
    sideX + colPad,
    sideY + sideH - 22
  );

  // Trigger instant PNG download
  const blob: Blob | null = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png', 0.98)
  );
  if (!blob) return;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tremor-${slugifyCountry(country.name)}-5yr-${now.toISOString().slice(0, 10)}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
