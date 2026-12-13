import React from 'react';
import { Activity, AlertTriangle, ExternalLink, X } from 'lucide-react';
import type { EarthquakeEvent, SurfaceTheme } from '../types/seismic';
import {
  formatCoordinates,
  formatTimeAgo,
  formatUtcTimestamp,
  getDepthColor,
  getDepthLabel,
  getDepthRatio,
} from '../utils/seismicMath';

interface EpicenterCardProps {
  event: EarthquakeEvent;
  surface: SurfaceTheme;
  nowMs: number;
  offsetLeft?: boolean;
  onClose: () => void;
  onPulseDrum: (event: EarthquakeEvent) => void;
}

export const EpicenterCard: React.FC<EpicenterCardProps> = ({
  event,
  surface,
  nowMs,
  offsetLeft = false,
  onClose,
  onPulseDrum,
}) => {
  const depthColor = getDepthColor(event.depthBand, surface);
  const depthRatio = getDepthRatio(event.depthKm);
  const markerY = 12 + depthRatio * 124; // maps 0..700 km cleanly into SVG height

  return (
    <aside
      aria-label="Selected earthquake epicenter specimen"
      data-testid="epicenter-specimen-card"
      className={`absolute bottom-3 left-3 right-3 md:right-auto md:bottom-4 z-20 md:w-[376px] overflow-hidden rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface-panel)] shadow-[0_18px_48px_rgba(0,0,0,0.45)] backdrop-blur-md transition-[left] duration-200 ${
        offsetLeft ? 'md:left-[382px]' : 'md:left-4'
      }`}
    >
      {/* Top Specimen Strip */}
      <div className="flex items-center justify-between border-b border-[var(--hairline)] px-3.5 py-2">
        <div className="tabular-mono flex items-center gap-2 text-[10.5px] font-medium text-[var(--ink-secondary)]">
          <span>EPICENTER SPECIMEN</span>
          <span aria-hidden="true" className="opacity-45">·</span>
          <span>{formatTimeAgo(event.time, nowMs)}</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close epicenter card"
          className="flex h-6 w-6 items-center justify-center text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--vermilion)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Main Content + Vertical Crust-to-Mantle Depth Diagram */}
      <div className="grid grid-cols-[1fr_74px] gap-3 p-3.5">
        <div className="min-w-0 flex flex-col justify-between gap-2.5">
          <div>
            <div className="flex items-baseline gap-2.5">
              <span
                className="tabular-mono text-[26px] font-semibold leading-none tracking-tight"
                style={{ color: depthColor }}
              >
                M{event.mag.toFixed(1)}
              </span>
              <span className="tabular-mono text-[11px] font-medium text-[var(--ink-secondary)]">
                {getDepthLabel(event.depthBand)}
              </span>
            </div>

            <h2 className="mt-1.5 font-display text-[20px] font-semibold leading-[1.2] text-[var(--ink-primary)] break-words">
              {event.place}
            </h2>
          </div>

          {/* Precision Telemetry Definition Rows */}
          <dl className="tabular-mono space-y-1 border-t border-[var(--hairline)] pt-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--ink-muted)]">UTC</dt>
              <dd className="text-[var(--ink-primary)]">{formatUtcTimestamp(event.time)}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--ink-muted)]">COORDS</dt>
              <dd className="text-[var(--ink-primary)]">
                {formatCoordinates(event.lat, event.lon)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--ink-muted)]">DEPTH</dt>
              <dd className="text-[var(--ink-primary)]">{event.depthKm.toFixed(1)} km</dd>
            </div>
            {(event.felt !== null || event.tsunami) && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <dt className="text-[var(--ink-muted)]">REPORTS</dt>
                <dd className="flex items-center gap-2 text-[var(--ink-primary)]">
                  {event.felt !== null && <span>{event.felt} felt</span>}
                  {event.tsunami && (
                    <span className="inline-flex items-center gap-1 font-semibold text-[var(--vermilion-text)]">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      TSUNAMI FLAG
                    </span>
                  )}
                </dd>
              </div>
            )}
          </dl>

          {/* Actions */}
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onPulseDrum(event)}
              className="inline-flex items-center gap-1.5 border border-[var(--hairline-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap"
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pulse Drum</span>
            </button>

            <a
              href={event.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] underline underline-offset-4 transition-colors hover:text-[var(--ink-primary)] whitespace-nowrap"
            >
              <span>USGS Event</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Miniature Vertical Crust-to-Mantle Depth Diagram (0 km -> 700 km) */}
        <div
          className="flex flex-col items-center justify-between border-l border-[var(--hairline)] pl-2.5"
          aria-label={`Focal depth diagram showing ${event.depthKm.toFixed(1)} kilometers`}
        >
          <span className="tabular-mono text-[9px] font-medium tracking-wider text-[var(--ink-muted)]">
            0 KM
          </span>
          <svg
            viewBox="0 0 64 148"
            className="h-[144px] w-[62px] overflow-visible"
            role="img"
            aria-label={`Depth ${event.depthKm.toFixed(1)} km between 0 and 700 km`}
          >
            {/* Lithosphere / Crust band (0-70 km) */}
            <rect
              x="12"
              y="12"
              width="24"
              height="12.4"
              fill={surface === 'cotton' ? 'rgba(200, 62, 43, 0.14)' : 'rgba(232, 83, 62, 0.18)'}
            />
            {/* Upper Mantle / Intermediate (70-300 km) */}
            <rect
              x="12"
              y="24.4"
              width="24"
              height="40.7"
              fill={surface === 'cotton' ? 'rgba(184, 115, 51, 0.11)' : 'rgba(220, 147, 74, 0.14)'}
            />
            {/* Transition & Lower Mantle (300-700 km) */}
            <rect
              x="12"
              y="65.1"
              width="24"
              height="70.9"
              fill={surface === 'cotton' ? 'rgba(59, 107, 140, 0.11)' : 'rgba(103, 160, 198, 0.14)'}
            />

            {/* Column outline */}
            <rect
              x="12"
              y="12"
              width="24"
              height="124"
              fill="none"
              stroke="var(--hairline-strong)"
              strokeWidth="0.9"
            />

            {/* 70 km Moho / Shallow boundary tick */}
            <line
              x1="12"
              y1="24.4"
              x2="40"
              y2="24.4"
              stroke="var(--hairline-strong)"
              strokeWidth="0.75"
              strokeDasharray="2 2"
            />
            <text
              x="42"
              y="27"
              fill="var(--ink-muted)"
              fontSize="7.5"
              fontFamily="JetBrains Mono, monospace"
            >
              70
            </text>

            {/* 300 km Deep boundary tick */}
            <line
              x1="12"
              y1="65.1"
              x2="40"
              y2="65.1"
              stroke="var(--hairline-strong)"
              strokeWidth="0.75"
              strokeDasharray="2 2"
            />
            <text
              x="42"
              y="68"
              fill="var(--ink-muted)"
              fontSize="7.5"
              fontFamily="JetBrains Mono, monospace"
            >
              300
            </text>

            {/* Focal Depth Indicator Pin */}
            <line
              x1="4"
              y1={markerY}
              x2="38"
              y2={markerY}
              stroke={depthColor}
              strokeWidth="1.25"
            />
            <circle
              cx="24"
              cy={markerY}
              r="4.2"
              fill={depthColor}
            />
            <circle
              cx="24"
              cy={markerY}
              r="7.5"
              fill="none"
              stroke={depthColor}
              strokeWidth="0.9"
              opacity="0.55"
            />
          </svg>
          <span className="tabular-mono text-[9px] font-medium tracking-wider text-[var(--ink-muted)]">
            700 KM
          </span>
        </div>
      </div>
    </aside>
  );
};
