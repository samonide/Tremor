import type { CountryBBox, CountryGeometry } from '../data/plates';
import { pointInPolygon } from '../data/plates';
import type { EarthquakeEvent } from '../types/seismic';

export interface CountryFocusCamera {
  lon: number;
  lat: number;
  globeZoom: number;
  flatZoom: number;
  mainBBox: CountryBBox;
}

export interface CountryFiveYearStats {
  total: number;
  maxMag: number | null;
  strongest: EarthquakeEvent | null;
  avgDepthKm: number;
  shallowCount: number;
  intermediateCount: number;
  deepCount: number;
  yearlyCounts: Array<{ year: number; count: number }>;
}

/**
 * Checks whether a geographic (lon, lat) point lies inside a country's polygons
 * or within `marginDeg` degrees of its coastline/border vertices (captures coastal subduction quakes).
 */
export function isPointNearCountry(
  lon: number,
  lat: number,
  country: CountryGeometry,
  marginDeg = 1.35
): boolean {
  const { bbox } = country;
  if (lat < bbox.minLat - marginDeg || lat > bbox.maxLat + marginDeg) {
    return false;
  }

  const crossesAntimeridian = bbox.maxLon - bbox.minLon > 180;
  if (!crossesAntimeridian) {
    if (lon < bbox.minLon - marginDeg || lon > bbox.maxLon + marginDeg) {
      return false;
    }
  }

  for (let p = 0; p < country.polygons.length; p++) {
    if (pointInPolygon(lon, lat, country.polygons[p])) {
      return true;
    }
  }

  if (marginDeg <= 0) return false;

  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const marginSq = marginDeg * marginDeg;

  for (let p = 0; p < country.polygons.length; p++) {
    const outer = country.polygons[p][0];
    if (!outer) continue;
    for (let i = 0; i < outer.length; i++) {
      const vLon = outer[i][0];
      const vLat = outer[i][1];
      const dLat = lat - vLat;
      if (Math.abs(dLat) > marginDeg) continue;

      let dLon = Math.abs(lon - vLon);
      if (dLon > 180) dLon = 360 - dLon;
      const scaledDLon = dLon * cosLat;
      if (scaledDLon * scaledDLon + dLat * dLat <= marginSq) {
        return true;
      }

      if (i + 1 < outer.length) {
        const nLon = outer[i + 1][0];
        const nLat = outer[i + 1][1];
        if (Math.abs(nLon - vLon) < 180) {
          const midLon = (vLon + nLon) * 0.5;
          const midLat = (vLat + nLat) * 0.5;
          const mdLat = lat - midLat;
          let mdLon = Math.abs(lon - midLon);
          if (mdLon > 180) mdLon = 360 - mdLon;
          const scaledMdLon = mdLon * cosLat;
          if (scaledMdLon * scaledMdLon + mdLat * mdLat <= marginSq) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

/**
 * Computes 1 or 2 clean USGS query bounding boxes for a country.
 * Properly splits antimeridian-crossing countries (e.g., Russia, USA, Fiji)
 * so we never accidentally issue a global [-180, 180] query.
 */
export function getSmartCountryQueryBboxes(
  country: CountryGeometry,
  paddingDeg = 1.2
): CountryBBox[] {
  const clampBox = (b: CountryBBox): CountryBBox => ({
    minLon: Math.max(-180, b.minLon - paddingDeg),
    maxLon: Math.min(180, b.maxLon + paddingDeg),
    minLat: Math.max(-85, b.minLat - paddingDeg),
    maxLat: Math.min(85, b.maxLat + paddingDeg),
  });

  if (country.bbox.maxLon - country.bbox.minLon <= 180) {
    return [clampBox(country.bbox)];
  }

  let west: CountryBBox | null = null;
  let east: CountryBBox | null = null;

  const expand = (box: CountryBBox | null, lon: number, lat: number): CountryBBox => {
    if (!box) {
      return { minLon: lon, maxLon: lon, minLat: lat, maxLat: lat };
    }
    return {
      minLon: Math.min(box.minLon, lon),
      maxLon: Math.max(box.maxLon, lon),
      minLat: Math.min(box.minLat, lat),
      maxLat: Math.max(box.maxLat, lat),
    };
  };

  for (const poly of country.polygons) {
    const outer = poly[0];
    if (!outer || outer.length === 0) continue;
    for (const pt of outer) {
      if (pt[0] >= 0) {
        east = expand(east, pt[0], pt[1]);
      } else {
        west = expand(west, pt[0], pt[1]);
      }
    }
  }

  const boxes: CountryBBox[] = [];
  if (west) boxes.push(clampBox(west));
  if (east) boxes.push(clampBox(east));
  return boxes.length > 0 ? boxes : [clampBox(country.bbox)];
}

/**
 * Computes the ideal focus center (lon, lat), zoom factors for both 3D Globe and 2D Flat Map,
 * and the primary landmass bounding box (handling antimeridian/overseas territories like USA/France/Russia).
 */
export function computeCountryFocusCamera(country: CountryGeometry): CountryFocusCamera {
  // Choose primary contiguous polygon cluster (avoids French Guiana pulling France or Aleutians stretching USA)
  let bestArea = -1;
  let mainBBox: CountryBBox = country.bbox;

  const polyBoxes: Array<{ box: CountryBBox; area: number }> = [];
  for (const poly of country.polygons) {
    const outer = poly[0];
    if (!outer || outer.length < 3) continue;
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const pt of outer) {
      if (pt[0] < minLon) minLon = pt[0];
      if (pt[0] > maxLon) maxLon = pt[0];
      if (pt[1] < minLat) minLat = pt[1];
      if (pt[1] > maxLat) maxLat = pt[1];
    }
    // Skip polygons that individually wrap across the antimeridian
    if (maxLon - minLon > 180) continue;
    const area = Math.max(0.01, (maxLon - minLon) * (maxLat - minLat));
    polyBoxes.push({ box: { minLon, maxLon, minLat, maxLat }, area });
    if (area > bestArea) {
      bestArea = area;
      mainBBox = { minLon, maxLon, minLat, maxLat };
    }
  }

  // Merge nearby archipelagic islands (e.g. Japan, Indonesia, Philippines, NZ, UK) within 18° of main island
  let merged = { ...mainBBox };
  const mainCx = (mainBBox.minLon + mainBBox.maxLon) * 0.5;
  const mainCy = (mainBBox.minLat + mainBBox.maxLat) * 0.5;

  for (const item of polyBoxes) {
    const cx = (item.box.minLon + item.box.maxLon) * 0.5;
    const cy = (item.box.minLat + item.box.maxLat) * 0.5;
    if (Math.abs(cx - mainCx) <= 22 && Math.abs(cy - mainCy) <= 18) {
      merged = {
        minLon: Math.min(merged.minLon, item.box.minLon),
        maxLon: Math.max(merged.maxLon, item.box.maxLon),
        minLat: Math.min(merged.minLat, item.box.minLat),
        maxLat: Math.max(merged.maxLat, item.box.maxLat),
      };
    }
  }

  const lon = (merged.minLon + merged.maxLon) * 0.5;
  const lat = Math.max(-68, Math.min(68, (merged.minLat + merged.maxLat) * 0.5));
  const cosLat = Math.max(0.35, Math.cos((lat * Math.PI) / 180));
  const spanLon = Math.max(2.5, (merged.maxLon - merged.minLon) * cosLat);
  const spanLat = Math.max(2.5, merged.maxLat - merged.minLat);
  const angularSpan = Math.max(spanLon, spanLat);

  // Smooth ergonomic zoom targets for 3D Globe [1.45..3.1] and 2D Flat Map [2.0..7.0]
  const globeZoom = Math.max(1.45, Math.min(3.1, 46 / Math.pow(angularSpan, 0.78)));
  const flatZoom = Math.max(2.0, Math.min(7.0, 120 / Math.max(12, angularSpan)));

  return { lon, lat, globeZoom, flatZoom, mainBBox: merged };
}

/**
 * Merges live local events + historical USGS query results, deduplicates by event ID,
 * attributes events to the country (inside polygon or coastal margin), and returns the latest 5.
 */
export function selectCountryLastFive(
  country: CountryGeometry,
  localEvents: EarthquakeEvent[],
  remoteEvents: EarthquakeEvent[]
): EarthquakeEvent[] {
  const byId = new Map<string, EarthquakeEvent>();
  for (const ev of remoteEvents) {
    byId.set(ev.id, ev);
  }
  for (const ev of localEvents) {
    byId.set(ev.id, ev);
  }

  const all = Array.from(byId.values());
  const nearMatches = all.filter((ev) => isPointNearCountry(ev.lon, ev.lat, country, 1.35));
  nearMatches.sort((a, b) => b.time - a.time);

  if (nearMatches.length >= 5) {
    return nearMatches.slice(0, 5);
  }

  const widerMatches = all.filter((ev) => isPointNearCountry(ev.lon, ev.lat, country, 2.4));
  widerMatches.sort((a, b) => b.time - a.time);
  return widerMatches.slice(0, 5);
}

/**
 * Computes summary analytics and a 5-year annual distribution sparkline for a country's 5-year archive.
 */
export function computeCountryFiveYearStats(
  events: EarthquakeEvent[],
  nowMs: number = Date.now()
): CountryFiveYearStats {
  const currentYear = new Date(nowMs).getUTCFullYear();
  const years = [
    currentYear - 4,
    currentYear - 3,
    currentYear - 2,
    currentYear - 1,
    currentYear,
  ];
  const yearMap = new Map<number, number>(years.map((y) => [y, 0]));

  let strongest: EarthquakeEvent | null = null;
  let depthSum = 0;
  let shallowCount = 0;
  let intermediateCount = 0;
  let deepCount = 0;

  for (const ev of events) {
    if (!strongest || ev.mag > strongest.mag) strongest = ev;
    depthSum += ev.depthKm;
    if (ev.depthBand === 'shallow') shallowCount++;
    else if (ev.depthBand === 'intermediate') intermediateCount++;
    else deepCount++;

    const y = new Date(ev.time).getUTCFullYear();
    if (yearMap.has(y)) {
      yearMap.set(y, (yearMap.get(y) ?? 0) + 1);
    }
  }

  return {
    total: events.length,
    maxMag: strongest ? strongest.mag : null,
    strongest,
    avgDepthKm: events.length > 0 ? depthSum / events.length : 0,
    shallowCount,
    intermediateCount,
    deepCount,
    yearlyCounts: years.map((year) => ({ year, count: yearMap.get(year) ?? 0 })),
  };
}

/**
 * Formats a concise human-readable time stamp for country earthquake history rows.
 */
export function formatQuakeHistoryTime(timeMs: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timeMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;

  const d = new Date(timeMs);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const day = String(d.getUTCDate()).padStart(2, '0');
  const yr = d.getUTCFullYear();
  const curYr = new Date(nowMs).getUTCFullYear();
  return yr === curYr ? `${months[d.getUTCMonth()]} ${day}` : `${months[d.getUTCMonth()]} ${day}, ${yr}`;
}
