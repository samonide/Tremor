import React, { useEffect, useMemo, useState } from 'react';
import {
  fetchCountryLastFiveQuakes,
  getCachedCountryHistory,
} from '../api/countryQuakes';
import type { CountryGeometry } from '../data/plates';
import type { CursorCoords, EarthquakeEvent, SurfaceTheme } from '../types/seismic';
import {
  formatQuakeHistoryTime,
  selectCountryLastFive,
} from '../utils/countryQuakeMath';
import { formatCoordinates, getDepthColor } from '../utils/seismicMath';

interface CountryHoverCardProps {
  country: CountryGeometry;
  cursorCoords: CursorCoords | null;
  anchorPos: { x: number; y: number };
  stageWidth: number;
  stageHeight: number;
  localEvents: EarthquakeEvent[];
  surface: SurfaceTheme;
}

const CARD_WIDTH = 316;
const CARD_EST_HEIGHT = 306;

export const CountryHoverCard: React.FC<CountryHoverCardProps> = ({
  country,
  cursorCoords,
  anchorPos,
  stageWidth,
  stageHeight,
  localEvents,
  surface,
}) => {
  // Instant Tier-1 local + cache match so tooltip is populated at 0ms
  const instantEvents = useMemo(() => {
    const cached = getCachedCountryHistory(country.id) ?? [];
    return selectCountryLastFive(country, localEvents, cached);
  }, [country, localEvents]);

  const [historyEvents, setHistoryEvents] = useState<EarthquakeEvent[]>(instantEvents);
  const [loadingRemote, setLoadingRemote] = useState<boolean>(
    () => getCachedCountryHistory(country.id) === null
  );

  useEffect(() => {
    const cached = getCachedCountryHistory(country.id);
    if (cached) {
      setHistoryEvents(selectCountryLastFive(country, localEvents, cached));
      setLoadingRemote(false);
      return;
    }

    setHistoryEvents(selectCountryLastFive(country, localEvents, []));
    setLoadingRemote(true);

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchCountryLastFiveQuakes(country, localEvents, controller.signal)
        .then((list) => {
          if (controller.signal.aborted) return;
          setHistoryEvents(list);
          setLoadingRemote(false);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setLoadingRemote(false);
        });
    }, 140);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [country, localEvents]);

  // Smart positioning so the hover card never overflows stage edges or blocks the cursor
  const preferLeft = anchorPos.x + 18 + CARD_WIDTH > stageWidth - 12;
  const left = preferLeft
    ? Math.max(12, anchorPos.x - CARD_WIDTH - 16)
    : Math.min(stageWidth - CARD_WIDTH - 12, Math.max(12, anchorPos.x + 16));

  const top = Math.min(
    Math.max(12, stageHeight - CARD_EST_HEIGHT - 54),
    Math.max(12, anchorPos.y - 24)
  );

  const nowMs = Date.now();

  return (
    <div
      data-testid="country-hover-tooltip"
      data-country-name={country.name}
      data-quake-count={historyEvents.length}
      className="pointer-events-none absolute z-30 w-[316px] overflow-hidden rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface-panel)] shadow-[0_14px_38px_rgba(0,0,0,0.45)] backdrop-blur-md"
      style={{ left, top }}
    >
      {/* Country Header */}
      <div className="flex items-baseline justify-between gap-2 border-b border-[var(--hairline)] px-3 py-2">
        <div className="font-display text-[14px] font-bold leading-tight text-[var(--ink-primary)] truncate">
          {country.name}
        </div>
        {cursorCoords && (
          <div className="tabular-mono text-[9.5px] text-[var(--ink-muted)] shrink-0">
            {formatCoordinates(cursorCoords.lat, cursorCoords.lon)}
          </div>
        )}
      </div>

      {/* Subheader */}
      <div className="flex items-center justify-between px-3 pt-1.5 pb-1">
        <span className="tabular-mono text-[9px] font-semibold tracking-[0.09em] text-[var(--ink-muted)]">
          LAST 5 EARTHQUAKES
        </span>
        <span className="tabular-mono text-[9px] text-[var(--ink-muted)]">
          {loadingRemote ? 'SYNCING USGS…' : 'USGS ARCHIVE'}
        </span>
      </div>

      {/* Last 5 Quakes List */}
      <div className="px-3 pb-2.5">
        {historyEvents.length > 0 ? (
          <ul className="divide-y divide-[var(--hairline)]" data-testid="country-quakes-list">
            {historyEvents.map((ev) => {
              const color = getDepthColor(ev.depthBand, surface);
              return (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-2 py-1.5 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="tabular-mono w-[38px] shrink-0 text-[11.5px] font-bold"
                      style={{ color }}
                    >
                      M{ev.mag.toFixed(1)}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-medium leading-tight text-[var(--ink-primary)]">
                        {ev.place}
                      </div>
                      <div className="tabular-mono text-[9.5px] leading-tight text-[var(--ink-muted)]">
                        {ev.depthKm.toFixed(0)} km depth
                      </div>
                    </div>
                  </div>
                  <span className="tabular-mono shrink-0 text-[10px] font-medium text-[var(--ink-secondary)]">
                    {formatQuakeHistoryTime(ev.time, nowMs)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : loadingRemote ? (
          <div className="py-3 space-y-1.5">
            <div className="h-3 w-3/4 bg-[var(--surface-hover)]" />
            <div className="h-3 w-2/3 bg-[var(--surface-hover)]" />
            <div className="h-3 w-1/2 bg-[var(--surface-hover)]" />
          </div>
        ) : (
          <div className="tabular-mono py-2.5 text-[10.5px] text-[var(--ink-muted)]">
            No recent M1.0+ seismic events recorded in USGS archive.
          </div>
        )}
      </div>

      {/* Subtle Click Action Cue */}
      <div className="flex items-center justify-between border-t border-[var(--hairline)] bg-[var(--surface-panel-solid)] px-3 py-1.5 text-[9.5px] tabular-mono text-[var(--ink-muted)]">
        <span className="text-[var(--accent-ice)] font-medium">Click for 5-year archive</span>
        <span>Zoom &amp; PNG Export</span>
      </div>
    </div>
  );
};
