import React from 'react';
import { RefreshCw, X } from 'lucide-react';
import type { EarthquakeEvent, LedgerSort, SurfaceTheme } from '../types/seismic';
import { formatTimeAgo, getDepthColor } from '../utils/seismicMath';

interface SeismicLedgerProps {
  events: EarthquakeEvent[];
  sort: LedgerSort;
  surface: SurfaceTheme;
  selectedId: string | null;
  hoveredId: string | null;
  nowMs: number;
  refreshing: boolean;
  secondsSinceUpdate: number;
  onSortChange: (sort: LedgerSort) => void;
  onRefresh: () => void;
  onSelectEvent: (event: EarthquakeEvent) => void;
  onHoverEvent: (id: string | null) => void;
  onClose: () => void;
}

export const SeismicLedger: React.FC<SeismicLedgerProps> = ({
  events,
  sort,
  surface,
  selectedId,
  hoveredId,
  nowMs,
  refreshing,
  secondsSinceUpdate,
  onSortChange,
  onRefresh,
  onSelectEvent,
  onHoverEvent,
  onClose,
}) => {
  return (
    <aside
      aria-label="Seismic Ledger"
      data-testid="seismic-ledger"
      className="absolute inset-x-3 top-3 bottom-3 md:inset-x-auto md:top-4 md:right-4 md:bottom-4 z-30 flex md:w-[348px] flex-col overflow-hidden rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface-panel)] shadow-[0_18px_48px_rgba(0,0,0,0.45)] backdrop-blur-md"
    >
      {/* Row 1: Single-line Title + Event Count Badge + Refresh & Close Actions (zero collision) */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] px-3.5 py-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-display text-[16px] font-bold leading-none tracking-[-0.02em] text-[var(--ink-primary)] whitespace-nowrap">
            Seismic Ledger
          </h2>
          <span
            data-testid="ledger-event-count"
            className="tabular-mono text-[11px] font-medium text-[var(--ink-muted)] shrink-0"
          >
            · {events.length}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="ledger-refresh-btn"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Refresh live USGS earthquake feed"
            title="Refresh live USGS feed"
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--hairline)] bg-[var(--surface-bg)] px-2 text-[10.5px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--hairline-strong)] hover:text-[var(--ink-primary)] disabled:opacity-55 cursor-pointer"
          >
            <RefreshCw
              className={`h-3 w-3 ${refreshing ? 'animate-spin text-[var(--vermilion)]' : ''}`}
              aria-hidden="true"
            />
            <span>{refreshing ? 'Syncing' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Seismic Ledger"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--hairline)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--hairline-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Row 2: Dedicated Sort Control Bar + Sync Status */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--surface-panel-solid)] px-3.5 py-2 shrink-0">
        <div
          className="flex items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface-bg)] p-0.5"
          role="group"
          aria-label="Sort seismic ledger"
        >
          <button
            type="button"
            onClick={() => onSortChange('newest')}
            aria-pressed={sort === 'newest'}
            className={`rounded-md px-2.5 py-1 text-[10.5px] font-semibold transition-colors cursor-pointer ${
              sort === 'newest'
                ? 'bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Newest
          </button>
          <button
            type="button"
            onClick={() => onSortChange('strongest')}
            aria-pressed={sort === 'strongest'}
            className={`rounded-md px-2.5 py-1 text-[10.5px] font-semibold transition-colors cursor-pointer ${
              sort === 'strongest'
                ? 'bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Strongest
          </button>
        </div>

        <span className="tabular-mono text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
          {refreshing ? 'FETCHING USGS…' : `UPDATED ${secondsSinceUpdate}s AGO`}
        </span>
      </div>

      {/* Column Headers */}
      <div className="tabular-mono grid grid-cols-[50px_1fr_58px] gap-2 border-b border-[var(--hairline)] px-3.5 py-1.5 text-[9.5px] font-semibold tracking-wider text-[var(--ink-muted)] shrink-0">
        <span>MAG</span>
        <span>LOCATION</span>
        <span className="text-right">DEPTH</span>
      </div>

      {/* Scrollable Event Rows */}
      <div className="ledger-scroll flex-1 overflow-y-auto">
        {events.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-[var(--ink-muted)]">
            No seismic events match the active magnitude threshold.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--hairline)]">
            {events.map((ev) => {
              const isSelected = ev.id === selectedId;
              const isHovered = ev.id === hoveredId;
              const depthColor = getDepthColor(ev.depthBand, surface);
              return (
                <li key={ev.id}>
                  <button
                    type="button"
                    onClick={() => onSelectEvent(ev)}
                    onMouseEnter={() => onHoverEvent(ev.id)}
                    onMouseLeave={() => onHoverEvent(null)}
                    className={`grid w-full grid-cols-[50px_1fr_58px] items-center gap-2 px-3.5 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--vermilion)] ${
                      isSelected
                        ? 'bg-[var(--surface-hover)] ring-1 ring-inset ring-[var(--hairline-strong)]'
                        : isHovered
                          ? 'bg-[var(--surface-hover)]'
                          : 'hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span
                      className="tabular-mono text-[13px] font-semibold"
                      style={{ color: depthColor }}
                    >
                      {ev.mag.toFixed(1)}
                    </span>

                    <div className="min-w-0">
                      <div className="truncate text-[12px] font-medium leading-snug text-[var(--ink-primary)]">
                        {ev.place}
                      </div>
                      <div className="tabular-mono mt-0.5 text-[10px] text-[var(--ink-muted)]">
                        {formatTimeAgo(ev.time, nowMs)}
                      </div>
                    </div>

                    <span className="tabular-mono text-right text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
                      {ev.depthKm.toFixed(0)} km
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
};
