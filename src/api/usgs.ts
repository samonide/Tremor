import type { EarthquakeEvent, TimeWindow } from '../types/seismic';
import { classifyDepth } from '../utils/seismicMath';

export const USGS_FEEDS: Record<TimeWindow, string> = {
  '1H': 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson',
  '24H': 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
  '7D': 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson',
  '30D': 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_month.geojson',
};

export interface UsgsFetchResult {
  events: EarthquakeEvent[];
  fetchedAt: number;
  metadataTitle: string;
}

interface RawUsgsFeature {
  id?: unknown;
  properties?: {
    mag?: unknown;
    place?: unknown;
    time?: unknown;
    updated?: unknown;
    url?: unknown;
    felt?: unknown;
    tsunami?: unknown;
    alert?: unknown;
    status?: unknown;
    title?: unknown;
  };
  geometry?: {
    coordinates?: unknown;
  };
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseUsgsFeature(item: unknown): EarthquakeEvent | null {
  if (!isObjectRecord(item)) return null;
  const feat = item as RawUsgsFeature;
  const id = typeof feat.id === 'string' ? feat.id : null;
  const props = feat.properties;
  const geom = feat.geometry;

  if (!id || !props || !geom || !Array.isArray(geom.coordinates)) return null;
  if (geom.coordinates.length < 2) return null;

  const lon = Number(geom.coordinates[0]);
  const lat = Number(geom.coordinates[1]);
  const rawDepth = geom.coordinates.length >= 3 ? Number(geom.coordinates[2]) : 10;
  const depthKm = Number.isFinite(rawDepth) ? Math.max(0, rawDepth) : 10;

  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;

  const rawMag = typeof props.mag === 'number' && Number.isFinite(props.mag) ? props.mag : 0;
  const time = typeof props.time === 'number' && Number.isFinite(props.time) ? props.time : Date.now();
  const updated =
    typeof props.updated === 'number' && Number.isFinite(props.updated) ? props.updated : time;
  const place =
    typeof props.place === 'string' && props.place.trim().length > 0
      ? props.place.trim()
      : `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`;
  const title = typeof props.title === 'string' ? props.title : `M ${rawMag.toFixed(1)} - ${place}`;
  const url =
    typeof props.url === 'string' && props.url.startsWith('https://')
      ? props.url
      : `https://earthquake.usgs.gov/earthquakes/eventpage/${encodeURIComponent(id)}`;
  const felt = typeof props.felt === 'number' && props.felt > 0 ? props.felt : null;
  const tsunami = props.tsunami === 1 || props.tsunami === true;
  const alert = typeof props.alert === 'string' ? props.alert : null;
  const status = typeof props.status === 'string' ? props.status : 'automatic';

  return {
    id,
    mag: Math.max(0, rawMag),
    place,
    time,
    updated,
    url,
    felt,
    tsunami,
    alert,
    status,
    title,
    lon,
    lat,
    depthKm,
    depthBand: classifyDepth(depthKm),
  };
}

export function parseUsgsGeoJson(raw: unknown): UsgsFetchResult {
  if (!isObjectRecord(raw)) {
    throw new Error('Malformed USGS GeoJSON payload');
  }

  const metadata = isObjectRecord(raw.metadata) ? raw.metadata : null;
  const metadataTitle =
    metadata && typeof metadata.title === 'string'
      ? metadata.title
      : 'USGS Earthquake Hazards Program';

  const featuresRaw = Array.isArray(raw.features) ? raw.features : [];
  const events: EarthquakeEvent[] = [];

  for (const item of featuresRaw) {
    const parsed = parseUsgsFeature(item);
    if (parsed) events.push(parsed);
  }

  events.sort((a, b) => b.time - a.time);

  return {
    events,
    fetchedAt: Date.now(),
    metadataTitle,
  };
}

export async function fetchUsgsEarthquakes(
  window: TimeWindow,
  externalSignal?: AbortSignal
): Promise<UsgsFetchResult> {
  const url = USGS_FEEDS[window];
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 15000);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/geo+json, application/json',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`USGS feed returned HTTP ${response.status}`);
    }

    const json: unknown = await response.json();
    return parseUsgsGeoJson(json);
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
