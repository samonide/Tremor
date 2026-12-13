import type { CountryGeometry } from '../data/plates';
import type { EarthquakeEvent } from '../types/seismic';
import {
  getSmartCountryQueryBboxes,
  isPointNearCountry,
  selectCountryLastFive,
} from '../utils/countryQuakeMath';
import { parseUsgsFeature } from './usgs';

interface UsgsRawResponse {
  features?: unknown[];
}

interface CachedCountryHistory {
  events: EarthquakeEvent[];
  fetchedAt: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;
const countryHistoryCache = new Map<string, CachedCountryHistory>();
const inflightRequests = new Map<string, Promise<EarthquakeEvent[]>>();

const countryFiveYearCache = new Map<string, CachedCountryHistory>();
const inflightFiveYearRequests = new Map<string, Promise<EarthquakeEvent[]>>();

function parseFeatures(features: unknown[] | undefined): EarthquakeEvent[] {
  if (!Array.isArray(features)) return [];
  const out: EarthquakeEvent[] = [];
  for (const item of features) {
    const parsed = parseUsgsFeature(item);
    if (parsed) out.push(parsed);
  }
  return out;
}

async function fetchFdsnGeoJson(url: string): Promise<{ events: EarthquakeEvent[]; ok: boolean }> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return { events: [], ok: false };
    const data = (await res.json()) as UsgsRawResponse;
    return { events: parseFeatures(data.features), ok: true };
  } catch {
    return { events: [], ok: false };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

function getFiveYearStartIso(): string {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - 5);
  return d.toISOString().slice(0, 10);
}

export function getCachedCountryHistory(countryId: string): EarthquakeEvent[] | null {
  const entry = countryHistoryCache.get(countryId);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > CACHE_TTL_MS) {
    countryHistoryCache.delete(countryId);
    return null;
  }
  return entry.events;
}

export function getCachedCountryFiveYear(countryId: string): EarthquakeEvent[] | null {
  const entry = countryFiveYearCache.get(countryId);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > CACHE_TTL_MS) {
    countryFiveYearCache.delete(countryId);
    return null;
  }
  return entry.events;
}

/**
 * Fetches the last 5 historical earthquakes for hover tooltip via USGS FDSN Event API.
 */
export async function fetchCountryLastFiveQuakes(
  country: CountryGeometry,
  localEvents: EarthquakeEvent[],
  signal?: AbortSignal
): Promise<EarthquakeEvent[]> {
  const cached5y = getCachedCountryFiveYear(country.id);
  if (cached5y) {
    return selectCountryLastFive(country, localEvents, cached5y);
  }

  const cached = getCachedCountryHistory(country.id);
  if (cached) {
    return selectCountryLastFive(country, localEvents, cached);
  }

  let promise = inflightRequests.get(country.id);
  if (!promise) {
    promise = (async () => {
      const boxes = getSmartCountryQueryBboxes(country, 1.2);
      const responses = await Promise.all(
        boxes.map((b) => {
          const url =
            `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson` +
            `&orderby=time&limit=35&minmagnitude=1.0&eventtype=earthquake&starttime=2015-01-01` +
            `&minlatitude=${b.minLat.toFixed(2)}&maxlatitude=${b.maxLat.toFixed(2)}` +
            `&minlongitude=${b.minLon.toFixed(2)}&maxlongitude=${b.maxLon.toFixed(2)}`;
          return fetchFdsnGeoJson(url);
        })
      );

      const allOk = responses.every((r) => r.ok);
      const mergedRemote = responses.flatMap((r) => r.events);
      if (allOk) {
        countryHistoryCache.set(country.id, {
          events: mergedRemote,
          fetchedAt: Date.now(),
        });
      }
      return mergedRemote;
    })().finally(() => {
      inflightRequests.delete(country.id);
    });

    inflightRequests.set(country.id, promise);
  }

  const remoteEvents = await promise;
  if (signal?.aborted) return [];
  return selectCountryLastFive(country, localEvents, remoteEvents);
}

/**
 * Fetches a genuine, balanced 5-YEAR seismic archive for a focused country via USGS FDSN Event API.
 * Queries all 5 calendar years in parallel (capturing each year's strongest earthquakes so active
 * tectonic zones like Japan/Chile/Indonesia never saturate on a single recent month), plus an
 * automatic M1.5+ backfill for quieter nations.
 */
export async function fetchCountryFiveYearQuakes(
  country: CountryGeometry,
  localEvents: EarthquakeEvent[],
  signal?: AbortSignal
): Promise<EarthquakeEvent[]> {
  const cached = getCachedCountryFiveYear(country.id);
  if (cached) {
    return cached;
  }

  let promise = inflightFiveYearRequests.get(country.id);
  if (!promise) {
    promise = (async () => {
      const now = new Date();
      const curYear = now.getUTCFullYear();
      const years = [curYear - 4, curYear - 3, curYear - 2, curYear - 1, curYear];
      const boxes = getSmartCountryQueryBboxes(country, 1.35);
      let allOk = true;

      const queryRange = async (
        startIso: string,
        endIso: string | null,
        minMag: number,
        limit: number,
        orderby: 'magnitude' | 'time'
      ): Promise<EarthquakeEvent[]> => {
        const chunks = await Promise.all(
          boxes.map(async (b) => {
            const url =
              `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson` +
              `&orderby=${orderby}&limit=${limit}&minmagnitude=${minMag}&eventtype=earthquake` +
              `&starttime=${startIso}` +
              (endIso ? `&endtime=${endIso}` : '') +
              `&minlatitude=${b.minLat.toFixed(2)}&maxlatitude=${b.maxLat.toFixed(2)}` +
              `&minlongitude=${b.minLon.toFixed(2)}&maxlongitude=${b.maxLon.toFixed(2)}`;
            const result = await fetchFdsnGeoJson(url);
            if (!result.ok) allOk = false;
            return result.events;
          })
        );
        return chunks.flat();
      };

      // Pass 1: 5 parallel yearly M3.8+ queries + recent-events pass -> full 5-year fidelity in ~300ms
      const yearlyResults = await Promise.all([
        ...years.map((yr) =>
          queryRange(
            `${yr}-01-01`,
            yr === curYear ? null : `${yr}-12-31T23:59:59`,
            3.8,
            45,
            'magnitude'
          )
        ),
        queryRange(`${curYear - 1}-01-01`, null, 3.0, 35, 'time'),
      ]);

      const byId = new Map<string, EarthquakeEvent>();
      for (const batch of yearlyResults) {
        for (const ev of batch) {
          byId.set(ev.id, ev);
        }
      }
      for (const ev of localEvents) {
        if (isPointNearCountry(ev.lon, ev.lat, country, 1.35)) {
          byId.set(ev.id, ev);
        }
      }

      let filtered = Array.from(byId.values()).filter((ev) =>
        isPointNearCountry(ev.lon, ev.lat, country, 1.35)
      );

      // Pass 2: for quieter countries (< 24 M3.8+ events in 5 years), backfill M1.5+ across all 5 years
      if (filtered.length < 24) {
        const startIso = getFiveYearStartIso();
        const backfill = await queryRange(startIso, null, 1.5, 180, 'time');
        for (const ev of backfill) {
          if (!byId.has(ev.id)) byId.set(ev.id, ev);
        }
        filtered = Array.from(byId.values()).filter((ev) =>
          isPointNearCountry(ev.lon, ev.lat, country, 1.35)
        );
      }

      // Pass 3: tiny island or ultra-quiet country -> widen coastal margin slightly
      if (filtered.length < 5) {
        filtered = Array.from(byId.values()).filter((ev) =>
          isPointNearCountry(ev.lon, ev.lat, country, 2.5)
        );
      }

      filtered.sort((a, b) => b.time - a.time);

      if (allOk) {
        countryFiveYearCache.set(country.id, {
          events: filtered,
          fetchedAt: Date.now(),
        });
      }
      return filtered;
    })().finally(() => {
      inflightFiveYearRequests.delete(country.id);
    });

    inflightFiveYearRequests.set(country.id, promise);
  }

  const res = await promise;
  if (signal?.aborted) return [];
  return res;
}
