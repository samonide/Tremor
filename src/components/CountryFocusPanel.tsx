import React, { useMemo, useState } from 'react';
import { Download, Loader2, MapPin, X } from 'lucide-react';
import type { CountryGeometry } from '../data/plates';
import type { EarthquakeEvent, SurfaceTheme } from '../types/seismic';
import {
  computeCountryFiveYearStats,
  formatQuakeHistoryTime,
} from '../utils/countryQuakeMath';
import { getDepthColor, sortEarthquakes } from '../utils/seismicMath';

interface CountryFocusPanelProps {
  country: CountryGeometry;
  events: EarthquakeEvent[];
  loading: boolean;
  exporting: boolean;
  surface: SurfaceTheme;
  selectedId: string | null;
  nowMs: number;
  onSelectEvent: (ev: EarthquakeEvent) => void;
  onHoverEvent: (id: string | null) => void;
  onExportCountryPng: () => void;
  onClose: () => void;
}

export const CountryFocusPanel: React.FC<CountryFocusPanelProps> = ({
  country,
  events,
  loading,
  exporting,
  surface,
  selectedId,
  nowMs,
  onSelectEvent,
  onHoverEvent,
  onExportCountryPng,
  onClose,
}) => {
  const [sortMode, setSortMode] = useState<'strongest' | 'newest'>('strongest');

  const stats = useMemo(
    () => computeCountryFiveYearStats(events, nowMs),
    [events, nowMs]
  );

  const sortedEvents = useMemo(
    () => sortEarthquakes(events, sortMode),
    [events, sortMode]
  );

  const maxYearCount = Math.max(1, ...stats.yearlyCounts.map((y) => y.count));
  const totalDepth = Math.max(1, stats.total);

  return (
    <aside
      data-testid="country-focus-panel"
      aria-label={`${country.name} 5-year seismic archive`}
      className="absolute top-3.5 left-4 bottom-3.5 z-20 flex w-[calc(100vw-2rem)] max-w-[354px] flex-col overflow-hidden rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface-panel)] shadow-[0_18px_48px_rgba(0,0,0,0.45)] backdrop-blur-md"
    >
      {/* Header: Country Identity + Exit Focus */}
      <div className="border-b border-[var(--hairline)] px-4 pt-3.5 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.12em] text-[var(--accent-ice)] uppercase">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>5-Year Seismic Archive</span>
            </div>
            <h2 className="font-display mt-1 truncate text-[21px] font-bold leading-tight tracking-[-0.025em] text-[var(--ink-primary)]">
              {country.name}
            </h2>
          </div>

          <button
            type="button"
            data-testid="country-focus-close-btn"
            onClick={onClose}
            aria-label={`Exit ${country.name} focus mode`}
            title="Exit country focus (Esc)"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--hairline-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Dedicated Country-Only Image Export CTA */}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            data-testid="export-country-png-btn"
            onClick={onExportCountryPng}
            disabled={loading || exporting}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-active)] px-3 py-2 text-[11.5px] font-semibold text-[var(--surface-active-ink)] transition-opacity hover:opacity-88 disabled:opacity-50 cursor-pointer"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{exporting ? 'Rendering PNG…' : 'Export Country PNG'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip + 5-Year Annual Activity Sparkline */}
      <div className="border-b border-[var(--hairline)] px-4 py-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface-bg)] px-2.5 py-2">
            <div className="tabular-mono text-[9.5px] uppercase tracking-wider text-[var(--ink-muted)]">
              5Y Quakes
            </div>
            <div className="tabular-mono mt-0.5 text-[16px] font-bold text-[var(--ink-primary)]">
              {loading ? '…' : stats.total}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface-bg)] px-2.5 py-2">
            <div className="tabular-mono text-[9.5px] uppercase tracking-wider text-[var(--ink-muted)]">
              Peak Mag
            </div>
            <div className="tabular-mono mt-0.5 text-[16px] font-bold text-[var(--vermilion-text)]">
              {loading ? '…' : stats.maxMag !== null ? `M${stats.maxMag.toFixed(1)}` : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface-bg)] px-2.5 py-2">
            <div className="tabular-mono text-[9.5px] uppercase tracking-wider text-[var(--ink-muted)]">
              Avg Depth
            </div>
            <div className="tabular-mono mt-0.5 text-[16px] font-bold text-[var(--ink-primary)]">
              {loading ? '…' : `${Math.round(stats.avgDepthKm)}km`}
            </div>
          </div>
        </div>

        {/* 5-Year Annual Bar Chart */}
        <div className="mt-3">
          <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] tabular-mono">
            <span>ANNUAL FREQUENCY</span>
            <span>
              {stats.yearlyCounts[0]?.year}–{stats.yearlyCounts[stats.yearlyCounts.length - 1]?.year}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-5 items-end gap-2 h-[54px] pt-2">
            {stats.yearlyCounts.map((item, idx) => {
              const pct = Math.max(10, Math.round((item.count / maxYearCount) * 100));
              const isLatest = idx === stats.yearlyCounts.length - 1;
              return (
                <div key={item.year} className="flex h-full flex-col items-center justify-end gap-1">
                  <span className="tabular-mono text-[9px] text-[var(--ink-secondary)] leading-none">
                    {loading ? '·' : item.count}
                  </span>
                  <div className="relative flex w-full flex-1 items-end bg-[var(--surface-hover)]">
                    <div
                      className="w-full transition-all duration-300"
                      style={{
                        height: loading ? '15%' : `${pct}%`,
                        backgroundColor: isLatest
                          ? 'var(--vermilion)'
                          : 'var(--accent-ice)',
                        opacity: loading ? 0.3 : 0.9,
                      }}
                    />
                  </div>
                  <span className="tabular-mono text-[9px] text-[var(--ink-muted)] leading-none">
                    {String(item.year).slice(2)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Depth Distribution Segmented Bar */}
        {!loading && stats.total > 0 && (
          <div className="mt-2.5">
            <div className="flex h-1.5 w-full overflow-hidden bg-[var(--surface-hover)]">
              <div
                style={{
                  width: `${(stats.shallowCount / totalDepth) * 100}%`,
                  backgroundColor: getDepthColor('shallow', surface),
                }}
              />
              <div
                style={{
                  width: `${(stats.intermediateCount / totalDepth) * 100}%`,
                  backgroundColor: getDepthColor('intermediate', surface),
                }}
              />
              <div
                style={{
                  width: `${(stats.deepCount / totalDepth) * 100}%`,
                  backgroundColor: getDepthColor('deep', surface),
                }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[9.5px] tabular-mono text-[var(--ink-muted)]">
              <span>SHALLOW {stats.shallowCount}</span>
              <span>MID {stats.intermediateCount}</span>
              <span>DEEP {stats.deepCount}</span>
            </div>
          </div>
        )}
      </div>

      {/* Sort Bar */}
      <div className="flex items-center justify-between border-b border-[var(--hairline)] px-4 py-2">
        <span className="tabular-mono text-[10px] tracking-wider uppercase text-[var(--ink-muted)]">
          Recorded Events
        </span>
        <div className="flex items-center rounded-lg border border-[var(--hairline)] bg-[var(--surface-bg)] p-0.5">
          <button
            type="button"
            onClick={() => setSortMode('strongest')}
            className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
              sortMode === 'strongest'
                ? 'bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Strongest
          </button>
          <button
            type="button"
            onClick={() => setSortMode('newest')}
            className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
              sortMode === 'newest'
                ? 'bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Newest
          </button>
        </div>
      </div>

      {/* Scrollable 5-Year Quake List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[var(--hairline)]">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-ice)]" aria-hidden="true" />
            <span className="tabular-mono text-[11px] text-[var(--ink-secondary)]">
              Querying USGS 5-year archive…
            </span>
          </div>
        ) : sortedEvents.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-xs font-medium text-[var(--ink-secondary)]">
              No significant earthquakes recorded in USGS 5-year catalog.
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              This region is tectonically quiet over the last five years.
            </p>
          </div>
        ) : (
          sortedEvents.slice(0, 120).map((ev) => {
            const active = ev.id === selectedId;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onSelectEvent(ev)}
                onMouseEnter={() => onHoverEvent(ev.id)}
                onMouseLeave={() => onHoverEvent(null)}
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--surface-hover)]'
                    : 'hover:bg-[var(--surface-hover)]/65'
                }`}
              >
                <span
                  className="tabular-mono w-[42px] shrink-0 text-[13px] font-bold"
                  style={{ color: getDepthColor(ev.depthBand, surface) }}
                >
                  {ev.mag.toFixed(1)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium text-[var(--ink-primary)]">
                    {ev.place}
                  </div>
                  <div className="tabular-mono mt-0.5 text-[10px] text-[var(--ink-muted)]">
                    {formatQuakeHistoryTime(ev.time, nowMs)}
                  </div>
                </div>
                <span className="tabular-mono shrink-0 text-[10.5px] text-[var(--ink-secondary)]">
                  {Math.round(ev.depthKm)} km
                </span>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
