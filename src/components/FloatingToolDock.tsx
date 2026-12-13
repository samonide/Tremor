import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  EyeOff,
  Moon,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MagFilter, SurfaceTheme, TimeWindow } from '../types/seismic';

interface FloatingToolDockProps {
  timeWindow: TimeWindow;
  magFilter: MagFilter;
  surface: SurfaceTheme;
  isReplaying: boolean;
  replayIndex: number;
  replayTotal: number;
  audioEnabled: boolean;
  refreshing: boolean;
  exporting: boolean;
  ledgerOpen: boolean;
  onTimeWindowChange: (w: TimeWindow) => void;
  onMagFilterChange: (f: MagFilter) => void;
  onReplayToggle: () => void;
  onAudioToggle: () => void;
  onResetView: () => void;
  onRefresh: () => void;
  onSurfaceToggle: () => void;
  onZenToggle: () => void;
  onExport4K: () => void;
}

const TIME_WINDOWS: TimeWindow[] = ['1H', '24H', '7D', '30D'];
const MAG_FILTERS: Array<{ value: MagFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'M2.5+', label: 'M2.5+' },
  { value: 'M4.5+', label: 'M4.5+' },
];

interface DockIconButtonProps {
  label: string;
  shortcut?: string;
  active?: boolean;
  accent?: 'vermilion' | 'solid' | 'subtle';
  hideTooltip?: boolean;
  disabled?: boolean;
  testId?: string;
  onClick: () => void;
  children: React.ReactNode;
}

const DockIconButton: React.FC<DockIconButtonProps> = ({
  label,
  shortcut,
  active = false,
  accent = 'solid',
  hideTooltip = false,
  disabled = false,
  testId,
  onClick,
  children,
}) => {
  return (
    <div className="group relative flex items-center">
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={active}
        className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 cursor-pointer disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[var(--vermilion)] ${
          active
            ? accent === 'vermilion'
              ? 'bg-[var(--vermilion)] text-white shadow-[0_0_16px_rgba(255,75,58,0.35)]'
              : accent === 'subtle'
                ? 'bg-[var(--surface-hover)] text-[var(--ink-primary)]'
                : 'bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
            : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]'
        }`}
      >
        {children}
      </button>

      {/* Crisp Left Flyout Tooltip on Hover */}
      {!hideTooltip && (
        <div
          role="tooltip"
          className="pointer-events-none absolute right-[calc(100%+10px)] top-1/2 -translate-y-1/2 translate-x-1 opacity-0 transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100 hidden md:flex items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface-panel-solid)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink-primary)] shadow-xl z-40"
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="tabular-mono rounded border border-[var(--hairline)] px-1 py-px text-[9.5px] text-[var(--ink-muted)]">
              {shortcut}
            </kbd>
          )}
        </div>
      )}
    </div>
  );
};

export const FloatingToolDock: React.FC<FloatingToolDockProps> = ({
  timeWindow,
  magFilter,
  surface,
  isReplaying,
  replayIndex,
  replayTotal,
  audioEnabled,
  refreshing,
  exporting,
  ledgerOpen,
  onTimeWindowChange,
  onMagFilterChange,
  onReplayToggle,
  onAudioToggle,
  onResetView,
  onRefresh,
  onSurfaceToggle,
  onZenToggle,
  onExport4K,
}) => {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement | null>(null);

  const hasCustomFilter = timeWindow !== '24H' || magFilter !== 'ALL';

  // Close filter popover when clicking outside
  useEffect(() => {
    if (!filtersOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFiltersOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [filtersOpen]);

  return (
    <div
      ref={dockRef}
      data-testid="floating-tool-dock"
      className={`absolute top-1/2 -translate-y-1/2 z-20 items-center transition-[right] duration-200 ${
        ledgerOpen ? 'hidden md:flex right-[376px]' : 'flex right-3 md:right-4'
      }`}
    >
      {/* Floating Feed Filters Popover (Timeframe & Magnitude) */}
      {filtersOpen && (
        <div
          data-testid="floating-filters-popover"
          className="mr-2.5 w-[236px] rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface-panel)] p-3.5 shadow-[0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-tight text-[var(--ink-primary)]">
              USGS Feed Filters
            </span>
            {hasCustomFilter && (
              <button
                type="button"
                onClick={() => {
                  onTimeWindowChange('24H');
                  onMagFilterChange('ALL');
                }}
                className="text-[10.5px] font-medium text-[var(--accent-ice)] hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          <div className="mt-3">
            <div className="tabular-mono text-[9.5px] font-medium tracking-wider uppercase text-[var(--ink-muted)]">
              Time Window
            </div>
            <div
              className="mt-1.5 grid grid-cols-4 gap-1 rounded-lg border border-[var(--hairline)] bg-[var(--surface-bg)] p-0.5"
              role="group"
              aria-label="USGS time window"
            >
              {TIME_WINDOWS.map((w) => {
                const active = timeWindow === w;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onTimeWindowChange(w)}
                    aria-pressed={active}
                    className={`tabular-mono rounded-md py-1 text-[10.5px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {w}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3">
            <div className="tabular-mono text-[9.5px] font-medium tracking-wider uppercase text-[var(--ink-muted)]">
              Magnitude Threshold
            </div>
            <div
              className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg border border-[var(--hairline)] bg-[var(--surface-bg)] p-0.5"
              role="group"
              aria-label="Magnitude filter"
            >
              {MAG_FILTERS.map((f) => {
                const active = magFilter === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => onMagFilterChange(f.value)}
                    aria-pressed={active}
                    className={`tabular-mono rounded-md py-1 text-[10.5px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--surface-active)] text-[var(--surface-active-ink)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Sleek Vertical Glass Tool Rail */}
      <nav
        aria-label="Observatory quick controls"
        className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface-panel)] p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.42)] backdrop-blur-md"
      >
        {/* Filters */}
        <DockIconButton
          label={`Feed Filters (${timeWindow} · ${magFilter})`}
          active={filtersOpen || hasCustomFilter}
          hideTooltip={filtersOpen}
          testId="dock-filters-btn"
          onClick={() => setFiltersOpen((o) => !o)}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        </DockIconButton>

        {/* Chronological Replay */}
        <DockIconButton
          label={
            isReplaying
              ? `Stop Replay (${replayIndex}/${replayTotal})`
              : 'Chronological Replay'
          }
          shortcut=":replay"
          active={isReplaying}
          accent="vermilion"
          testId="dock-replay-btn"
          onClick={onReplayToggle}
        >
          {isReplaying ? (
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          )}
        </DockIconButton>

        <div className="my-0.5 h-px w-5 bg-[var(--hairline)]" aria-hidden="true" />

        {/* Audio */}
        <DockIconButton
          label={audioEnabled ? 'Mute Seismic Audio' : 'Unmute Seismic Audio'}
          shortcut=":sound"
          active={audioEnabled}
          accent="subtle"
          testId="audio-toggle-btn"
          onClick={onAudioToggle}
        >
          {audioEnabled ? (
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <VolumeX className="h-4 w-4" aria-hidden="true" />
          )}
        </DockIconButton>

        {/* Reset Camera View */}
        <DockIconButton
          label="Reset Camera View"
          shortcut="R"
          testId="globe-reset-view-btn"
          onClick={onResetView}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </DockIconButton>

        {/* Refresh Live USGS Feed */}
        <DockIconButton
          label={refreshing ? 'Syncing USGS Feed…' : 'Refresh Live Feed'}
          shortcut=":refresh"
          disabled={refreshing}
          testId="dock-refresh-btn"
          onClick={onRefresh}
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? 'animate-spin text-[var(--vermilion)]' : ''}`}
            aria-hidden="true"
          />
        </DockIconButton>

        <div className="my-0.5 h-px w-5 bg-[var(--hairline)]" aria-hidden="true" />

        {/* Surface Theme Switch */}
        <DockIconButton
          label={surface === 'obsidian' ? 'Switch to Light Surface' : 'Switch to Dark Obsidian'}
          shortcut="1 / 2"
          testId="dock-theme-btn"
          onClick={onSurfaceToggle}
        >
          {surface === 'cotton' ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </DockIconButton>

        {/* Zen Mode */}
        <DockIconButton
          label="Zen Exhibition Mode"
          shortcut="H"
          testId="dock-zen-btn"
          onClick={onZenToggle}
        >
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        </DockIconButton>

        {/* Export 4K Poster */}
        <DockIconButton
          label={exporting ? 'Rendering 4K Poster…' : 'Export 4K Poster PNG'}
          shortcut=":export"
          disabled={exporting}
          testId="dock-export-btn"
          onClick={onExport4K}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
        </DockIconButton>
      </nav>
    </div>
  );
};
