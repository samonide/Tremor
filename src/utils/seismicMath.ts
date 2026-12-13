import type {
  DepthBand,
  EarthquakeEvent,
  LedgerSort,
  MagFilter,
  SeismicChannel,
  SurfaceTheme,
} from '../types/seismic';

export const MAX_MILLER_LAT = 80;
export const MIN_MILLER_LAT = -62;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function millerY(latDeg: number): number {
  const clamped = Math.max(-85, Math.min(85, latDeg));
  const latRad = clamped * DEG_TO_RAD;
  return 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * latRad));
}

export function inverseMillerY(y: number): number {
  const latRad = 2.5 * (Math.atan(Math.exp(0.8 * y)) - Math.PI / 4);
  return latRad * RAD_TO_DEG;
}

const Y_TOP = millerY(MAX_MILLER_LAT);
const Y_BOTTOM = millerY(MIN_MILLER_LAT);
const Y_SPAN = Y_TOP - Y_BOTTOM;

/**
 * Projects geographic longitude (-180..180) and latitude (-62..80)
 * into normalized [0..1] Miller Cylindrical coordinates.
 */
export function projectNormalized(lon: number, lat: number): { nx: number; ny: number } {
  const nx = (lon + 180) / 360;
  const ny = (Y_TOP - millerY(lat)) / Y_SPAN;
  return { nx, ny };
}

/**
 * Inverse projection from normalized [0..1] Miller coordinates back to (lon, lat).
 */
export function unprojectNormalized(nx: number, ny: number): { lon: number; lat: number } {
  const lon = nx * 360 - 180;
  const my = Y_TOP - ny * Y_SPAN;
  const lat = inverseMillerY(my);
  return { lon, lat };
}

/**
 * Computes the base map rectangle that fits cleanly inside (width, height)
 * preserving the true Miller aspect ratio (~2.05:1).
 */
export function computeMapBaseRect(
  width: number,
  height: number,
  paddingX = 24,
  paddingTop = 58,
  paddingBottom = 26
): { x: number; y: number; w: number; h: number } {
  const aspect = (2 * Math.PI) / Y_SPAN;
  const availW = Math.max(120, width - paddingX * 2);
  const availH = Math.max(100, height - paddingTop - paddingBottom);

  let w = availW;
  let h = w / aspect;

  if (h > availH) {
    h = availH;
    w = h * aspect;
  }

  const x = (width - w) * 0.5;
  const y = paddingTop + (availH - h) * 0.5;
  return { x, y, w, h };
}

export function classifyDepth(depthKm: number): DepthBand {
  if (depthKm < 70) return 'shallow';
  if (depthKm <= 300) return 'intermediate';
  return 'deep';
}

export function getDepthColor(depthBand: DepthBand, surface: SurfaceTheme): string {
  if (surface === 'cotton') {
    switch (depthBand) {
      case 'shallow':
        return '#C83E2B';
      case 'intermediate':
        return '#B87333';
      case 'deep':
        return '#3B6B8C';
    }
  }
  switch (depthBand) {
    case 'shallow':
      return '#FF4B3A';
    case 'intermediate':
      return '#F2A541';
    case 'deep':
      return '#58B4FF';
  }
}

export function getDepthLabel(depthBand: DepthBand): string {
  switch (depthBand) {
    case 'shallow':
      return 'Shallow (<70 km)';
    case 'intermediate':
      return 'Intermediate (70–300 km)';
    case 'deep':
      return 'Deep (>300 km)';
  }
}

export interface ShockwaveParams {
  maxRadius: number;
  coreRadius: number;
  strokeWidth: number;
  pulsePeriodSec: number;
  ringCount: number;
}

/**
 * Logarithmic scaling of shockwave visual geometry and cadence from real magnitude.
 */
export function computeShockwaveParams(mag: number): ShockwaveParams {
  const m = Math.max(0.5, mag);
  // Logarithmic energy feel without huge quakes swamping the world map
  const logFactor = Math.log10(1 + Math.pow(2.4, m - 1.2));
  const maxRadius = 7 + logFactor * 22;
  const coreRadius = Math.max(1.8, Math.min(5.2, 1.4 + m * 0.45));
  const strokeWidth = Math.max(0.75, Math.min(2.2, 0.65 + (m - 1) * 0.24));
  const pulsePeriodSec = Math.max(2.2, Math.min(6.4, 2.2 + m * 0.58));
  const ringCount = m >= 5.0 ? 4 : m >= 3.5 ? 3 : 2;

  return {
    maxRadius,
    coreRadius,
    strokeWidth,
    pulsePeriodSec,
    ringCount,
  };
}

export function filterEarthquakes(
  events: EarthquakeEvent[],
  magFilter: MagFilter
): EarthquakeEvent[] {
  if (magFilter === 'ALL') return events;
  const threshold = magFilter === 'M4.5+' ? 4.5 : 2.5;
  return events.filter((e) => e.mag >= threshold);
}

export function sortEarthquakes(
  events: EarthquakeEvent[],
  sort: LedgerSort
): EarthquakeEvent[] {
  const copy = [...events];
  if (sort === 'strongest') {
    copy.sort((a, b) => b.mag - a.mag || b.time - a.time);
  } else {
    copy.sort((a, b) => b.time - a.time);
  }
  return copy;
}

export function formatCoordinates(lat: number, lon: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(3)}° ${latDir} · ${Math.abs(lon).toFixed(3)}° ${lonDir}`;
}

export function formatTimeAgo(timestampMs: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ${diffMin % 60}m ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ${diffHr % 24}h ago`;
}

export function formatUtcTimestamp(timestampMs: number): string {
  const d = new Date(timestampMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss} UTC`;
}

export function getDepthRatio(depthKm: number): number {
  return Math.max(0, Math.min(1, depthKm / 700));
}

/**
 * Physically inspired P-wave, S-wave, and Surface-wave arrival envelope.
 * Returns normalized deflection in [-1, 1] for a given elapsed time since arrival.
 */
export function computeWaveformSample(
  elapsedSec: number,
  mag: number,
  depthKm: number,
  channel: SeismicChannel
): number {
  if (elapsedSec < 0 || elapsedSec > 9.5) return 0;

  const magNorm = Math.max(0.18, Math.min(1.0, (mag - 0.5) / 6.2));
  const ampScale = Math.pow(magNorm, 1.35);
  const depthFactor = Math.max(0, Math.min(1, depthKm / 600));

  if (channel === 'P') {
    const t = elapsedSec;
    const attack = 1 - Math.exp(-t * 28);
    const decay = Math.exp(-t * (1.85 - depthFactor * 0.4));
    const envelope = attack * decay;
    const carrier =
      Math.sin(t * 58) * 0.65 +
      Math.sin(t * 91 + 0.7) * 0.35 +
      Math.cos(t * 134) * 0.18;
    return envelope * carrier * ampScale * 0.88;
  }

  if (channel === 'S') {
    const lag = 0.42 + depthFactor * 0.48;
    const t = elapsedSec - lag;
    if (t < 0) return 0;
    const attack = 1 - Math.exp(-t * 16);
    const decay = Math.exp(-t * (1.05 - depthFactor * 0.25));
    const envelope = attack * decay;
    const carrier =
      Math.sin(t * 31 + 0.3) * 0.68 +
      Math.sin(t * 49 + 1.4) * 0.32 +
      Math.cos(t * 19) * 0.2;
    return envelope * carrier * ampScale * 1.12;
  }

  // SURFACE wave (Rayleigh / Love) — lower frequency, broader dispersion, attenuated at extreme depths
  const surfaceLag = 0.95 + depthFactor * 0.65;
  const t = elapsedSec - surfaceLag;
  if (t < 0) return 0;
  const shallowBoost = 1.0 - depthFactor * 0.55;
  const attack = 1 - Math.exp(-t * 6.5);
  const decay = Math.exp(-t * 0.62);
  const envelope = attack * decay * shallowBoost;
  // Dispersive chirp (higher freq leads, lower freq trails)
  const freq = 18 - Math.min(8, t * 1.6);
  const carrier =
    Math.sin(t * freq) * 0.72 +
    Math.sin(t * (freq * 1.62) + 0.9) * 0.28;
  return envelope * carrier * ampScale * 1.05;
}
