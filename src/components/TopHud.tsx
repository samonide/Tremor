import React from 'react';
import { Globe, List, Map as MapIcon, Search } from 'lucide-react';
import type {
  MagFilter,
  MapProjectionMode,
  TimeWindow,
} from '../types/seismic';

interface TopHudProps {
  eventCount: number;
  maxMag: number | null;
  secondsSinceUpdate: number;
  loading: boolean;
  timeWindow: TimeWindow;
  magFilter: MagFilter;
  projectionMode: MapProjectionMode;
  isReplaying: boolean;
  replayIndex: number;
  replayTotal: number;
  ledgerOpen: boolean;
  onProjectionModeChange: (m: MapProjectionMode) => void;
  onLedgerToggle: () => void;
  onOpenCommandPalette: () => void;
}

export const TopHud: React.FC<TopHudProps> = ({
  eventCount,
  maxMag,
  secondsSinceUpdate,
  loading,
  timeWindow,
  magFilter,
  projectionMode,
  isReplaying,
  replayIndex,
  replayTotal,
  ledgerOpen,
  onProjectionModeChange,
  onLedgerToggle,
  onOpenCommandPalette,
}) => {
  const maxMagStr = maxMag !== null ? `M${maxMag.toFixed(1)}` : '—';
  const scopeTag = magFilter === 'ALL' ? timeWindow : `${timeWindow} · ${magFilter}`;

  return (
    <>
      {/* Desktop Minimalist 3-Zone Observatory Header (52px, generous whitespace) */}
      <header
        data-testid="exhibit-header"
        className="hidden md:grid h-[52px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-6 border-b border-[var(--hairline)] bg-[var(--surface-panel-solid)] px-5 z-30"
      >
        {/* Zone 1: Brand Wordmark + Quiet Unboxed Live Telemetry */}
        <div className="flex items-center gap-3.5 min-w-0">
          <h1 className="font-display text-[19px] font-bold leading-none tracking-[-0.03em] text-[var(--ink-primary)] whitespace-nowrap shrink-0">
            TREMOR
          </h1>

          <span className="h-3.5 w-px bg-[var(--hairline-strong)] shrink-0" aria-hidden="true" />

          <div
            className="tabular-mono flex items-center gap-2 text-[11px] font-medium text-[var(--ink-secondary)] whitespace-nowrap truncate"
            data-testid="live-telemetry-readout"
          >
            <span className="font-semibold text-[var(--ink-primary)]">
              {loading && eventCount === 0 ? 'Syncing…' : `${eventCount} events`}
            </span>
            <span aria-hidden="true" className="opacity-35">·</span>
            <span>Peak {maxMagStr}</span>
            <span aria-hidden="true" className="hidden lg:inline opacity-35">·</span>
            <span className="hidden lg:inline text-[var(--ink-muted)]">{scopeTag}</span>
            {isReplaying ? (
              <>
                <span aria-hidden="true" className="opacity-35">·</span>
                <span className="font-semibold text-[var(--vermilion-text)]">
                  Replay {replayIndex}/{replayTotal}
                </span>
              </>
            ) : (
              <span className="hidden xl:inline text-[var(--ink-muted)]">
                · {secondsSinceUpdate}s ago
              </span>
            )}
          </div>
        </div>

        {/* Zone 2: Centered Spotlight Command & Country Search Trigger */}
        <button
          type="button"
          data-testid="open-command-palette-btn"
          onClick={onOpenCommandPalette}
          aria-label="Search countries, earthquakes, or commands (Cmd+K or Ctrl+K)"
          title="Search countries & commands (⌘K / Ctrl+K)"
          className="group flex h-[32px] w-[260px] lg:w-[320px] items-center justify-between gap-3 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface-bg)] px-3 text-[11.5px] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--vermilion)]"
        >
          <span className="flex items-center gap-2 truncate">
            <Search
              className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-colors group-hover:text-[var(--ink-primary)]"
              aria-hidden="true"
            />
            <span className="truncate">Search countries or commands…</span>
          </span>
          <kbd className="tabular-mono shrink-0 rounded-md border border-[var(--hairline)] bg-[var(--surface-panel-solid)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
            ⌘K
          </kbd>
        </button>

        {/* Zone 3: Projection Mode Switcher + Ledger Drawer Toggle */}
        <div
          className="flex items-center justify-end gap-2.5 shrink-0"
          data-testid="floating-tools"
        >
          <div
            className="flex items-center rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface-bg)] p-0.5"
            role="group"
            aria-label="Map projection mode"
          >
            <button
              type="button"
              data-testid="projection-globe-btn"
              onClick={() => onProjectionModeChange('globe')}
              aria-pressed={projectionMode === 'globe'}
              title="3D Tectonic Globe (G)"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold tracking-[-0.01em] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--vermilion)] ${
                projectionMode === 'globe'
                  ? 'bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>3D Globe</span>
            </button>
            <button
              type="button"
              data-testid="projection-flat-btn"
              onClick={() => onProjectionModeChange('flat')}
              aria-pressed={projectionMode === 'flat'}
              title="2D Flat Map (G)"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold tracking-[-0.01em] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--vermilion)] ${
                projectionMode === 'flat'
                  ? 'bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>2D Map</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="navbar-ledger-btn"
            onClick={onLedgerToggle}
            aria-pressed={ledgerOpen}
            aria-label={ledgerOpen ? 'Hide Seismic Ledger' : 'Open Seismic Ledger'}
            title="Toggle Seismic Ledger (L)"
            className={`inline-flex h-[32px] items-center gap-1.5 rounded-xl border px-3 text-[11.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--vermilion)] ${
              ledgerOpen
                ? 'border-[var(--surface-active)] bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                : 'border-[var(--hairline-strong)] bg-[var(--surface-bg)] text-[var(--ink-primary)] hover:border-[var(--ink-secondary)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ledger</span>
          </button>
        </div>
      </header>

      {/* Mobile Ultra-Slim Single-Row Header (<768px, <= 48px, well under 15% sticky cap) */}
      <header
        className="md:hidden flex h-[48px] shrink-0 items-center justify-between gap-2 z-30 border-b border-[var(--hairline)] bg-[var(--surface-panel-solid)] px-3"
        data-testid="mobile-header"
      >
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="font-display text-[17px] font-bold leading-none tracking-[-0.03em] text-[var(--ink-primary)] shrink-0">
            TREMOR
          </h1>
          <span className="tabular-mono text-[10.5px] font-medium text-[var(--ink-secondary)] truncate">
            {eventCount} · {maxMagStr}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Search countries and commands"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface-bg)] text-[var(--ink-primary)]"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() =>
              onProjectionModeChange(projectionMode === 'globe' ? 'flat' : 'globe')
            }
            aria-label={`Switch to ${projectionMode === 'globe' ? '2D Map' : '3D Globe'}`}
            className="tabular-mono flex h-8 items-center gap-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface-bg)] px-2.5 text-[10.5px] font-semibold text-[var(--ink-primary)]"
          >
            {projectionMode === 'globe' ? (
              <>
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>3D</span>
              </>
            ) : (
              <>
                <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>2D</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onLedgerToggle}
            aria-pressed={ledgerOpen}
            aria-label="Toggle Seismic Ledger"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
              ledgerOpen
                ? 'border-[var(--surface-active)] bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                : 'border-[var(--hairline-strong)] bg-[var(--surface-bg)] text-[var(--ink-primary)]'
            }`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>
    </>
  );
};
