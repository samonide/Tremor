import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Clock,
  Compass,
  Download,
  EyeOff,
  Filter,
  Globe,
  List,
  Map as MapIcon,
  MapPin,
  Moon,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getWorldCartography, type CountryGeometry } from '../data/plates';
import type {
  EarthquakeEvent,
  MagFilter,
  MapProjectionMode,
  SurfaceTheme,
  TimeWindow,
} from '../types/seismic';
import { formatQuakeHistoryTime } from '../utils/countryQuakeMath';

export interface CommandPaletteProps {
  open: boolean;
  surface: SurfaceTheme;
  projectionMode: MapProjectionMode;
  audioEnabled: boolean;
  ledgerOpen: boolean;
  isReplaying: boolean;
  timeWindow: TimeWindow;
  magFilter: MagFilter;
  focusedCountry: CountryGeometry | null;
  events: EarthquakeEvent[];
  onClose: () => void;
  onSelectCountry: (country: CountryGeometry) => void;
  onClearCountryFocus: () => void;
  onExportCountryPng: () => void;
  onSelectEvent: (ev: EarthquakeEvent) => void;
  onSurfaceChange: (s: SurfaceTheme) => void;
  onProjectionModeChange: (m: MapProjectionMode) => void;
  onAudioToggle: () => void;
  onLedgerToggle: () => void;
  onReplayToggle: () => void;
  onZenToggle: () => void;
  onRefreshFeed: () => void;
  onResetView: () => void;
  onTimeWindowChange: (w: TimeWindow) => void;
  onMagFilterChange: (f: MagFilter) => void;
  onExport4K: () => void;
}

interface PaletteItem {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  icon: React.ReactNode;
  keywords: string;
  accent?: 'ice' | 'vermilion';
  action: () => void;
}

const COUNTRY_ALIASES: Record<string, string[]> = {
  'United States of America': ['usa', 'us', 'united states', 'america', 'california', 'alaska'],
  'United Kingdom': ['uk', 'britain', 'great britain', 'england', 'scotland', 'wales'],
  'South Korea': ['korea', 'rok', 'seoul'],
  'North Korea': ['dprk', 'pyongyang'],
  'United Arab Emirates': ['uae', 'dubai', 'abu dhabi'],
  'Russia': ['russian federation', 'kamchatka', 'siberia'],
  'Turkey': ['turkiye', 'türkiye', 'anatolia', 'istanbul'],
  'Czechia': ['czech republic', 'prague'],
  'Netherlands': ['holland', 'amsterdam'],
  'New Zealand': ['nz', 'aotearoa'],
  'Japan': ['nippon', 'tokyo', 'honshu', 'hokkaido'],
  'Chile': ['santiago', 'andes'],
  'Indonesia': ['java', 'sumatra', 'bali', 'sulawesi'],
  'Mexico': ['oaxaca', 'guerrero', 'cdmx'],
  'Italy': ['italia', 'sicily', 'naples'],
  'Philippines': ['manila', 'luzon', 'mindanao'],
  'Taiwan': ['taipei', 'formosa'],
  'Iceland': ['reykjavik', 'grindavik'],
  'Greece': ['hellas', 'athens', 'crete'],
  'Peru': ['lima'],
  'India': ['himalaya', 'delhi'],
  'China': ['sichuan', 'tibet', 'xinjiang'],
  'Iran': ['tehran', 'zagros'],
  'Afghanistan': ['hindu kush', 'kabul'],
  'Pakistan': ['islamabad', 'balochistan'],
  'Nepal': ['kathmandu'],
  'Papua New Guinea': ['png'],
};

const FEATURED_COUNTRY_NAMES = [
  'Japan',
  'Chile',
  'Indonesia',
  'United States of America',
  'Turkey',
  'Italy',
  'Mexico',
  'New Zealand',
];

function makeCountryColonTag(name: string): string {
  const short = name
    .toLowerCase()
    .replace('united states of america', 'usa')
    .replace('united kingdom', 'uk')
    .replace('united arab emirates', 'uae')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 12);
  return `:${short || 'nation'}`;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  surface,
  projectionMode,
  audioEnabled,
  ledgerOpen,
  isReplaying,
  timeWindow,
  magFilter,
  focusedCountry,
  events,
  onClose,
  onSelectCountry,
  onClearCountryFocus,
  onExportCountryPng,
  onSelectEvent,
  onSurfaceChange,
  onProjectionModeChange,
  onAudioToggle,
  onLedgerToggle,
  onReplayToggle,
  onZenToggle,
  onRefreshFeed,
  onResetView,
  onTimeWindowChange,
  onMagFilterChange,
  onExport4K,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const allCountries = useMemo(() => getWorldCartography().countries, []);

  // Reset search & focus input whenever palette opens
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open]);

  const baseCommands = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];

    // Contextual focused-country commands first when active!
    if (focusedCountry) {
      items.push(
        {
          id: 'cmd-export-country',
          title: `Export ${focusedCountry.name} 5-Year Specimen PNG`,
          subtitle: 'Isolated Country Poster',
          tag: ':export-country',
          icon: <Download className="h-4 w-4" aria-hidden="true" />,
          keywords: `export country png poster image save download ${focusedCountry.name}`,
          accent: 'ice',
          action: () => {
            onClose();
            onExportCountryPng();
          },
        },
        {
          id: 'cmd-exit-country',
          title: `Exit ${focusedCountry.name} Focus Mode`,
          subtitle: 'Return to Global View',
          tag: ':global',
          icon: <RotateCcw className="h-4 w-4" aria-hidden="true" />,
          keywords: `exit clear close country global view reset ${focusedCountry.name}`,
          action: () => {
            onClearCountryFocus();
            onClose();
          },
        }
      );
    }

    // Appearance
    items.push(
      surface === 'obsidian'
        ? {
            id: 'cmd-light',
            title: 'Switch to Archival Light Surface',
            subtitle: 'Appearance',
            tag: ':light',
            icon: <Sun className="h-4 w-4" aria-hidden="true" />,
            keywords: 'light cotton theme appearance bright white day mode',
            action: () => {
              onSurfaceChange('cotton');
              onClose();
            },
          }
        : {
            id: 'cmd-dark',
            title: 'Switch to Obsidian Night (Dark Mode)',
            subtitle: 'Appearance',
            tag: ':dark',
            icon: <Moon className="h-4 w-4" aria-hidden="true" />,
            keywords: 'dark obsidian night theme appearance black mode',
            action: () => {
              onSurfaceChange('obsidian');
              onClose();
            },
          }
    );

    // Audio
    items.push({
      id: 'cmd-sound',
      title: audioEnabled ? 'Mute Seismic Audio Chimes' : 'Unmute Seismic Audio Chimes',
      subtitle: 'Observatory Audio',
      tag: ':sound',
      icon: audioEnabled ? (
        <Volume2 className="h-4 w-4" aria-hidden="true" />
      ) : (
        <VolumeX className="h-4 w-4" aria-hidden="true" />
      ),
      keywords: 'sound audio mute unmute chimes volume synth',
      action: () => {
        onAudioToggle();
        onClose();
      },
    });

    // Projection 3D / 2D
    items.push(
      projectionMode === 'globe'
        ? {
            id: 'cmd-2d',
            title: 'Switch to 2D Flat Tectonic Map',
            subtitle: 'Projection',
            tag: ':2d',
            icon: <MapIcon className="h-4 w-4" aria-hidden="true" />,
            keywords: '2d flat map projection miller switch',
            action: () => {
              onProjectionModeChange('flat');
              onClose();
            },
          }
        : {
            id: 'cmd-3d',
            title: 'Switch to 3D Interactive Tectonic Globe',
            subtitle: 'Projection',
            tag: ':3d',
            icon: <Globe className="h-4 w-4" aria-hidden="true" />,
            keywords: '3d globe sphere projection orbital switch',
            action: () => {
              onProjectionModeChange('globe');
              onClose();
            },
          }
    );

    // Ledger, Replay, Reset, Refresh, Zen, Export 4K
    items.push(
      {
        id: 'cmd-ledger',
        title: ledgerOpen ? 'Close Seismic Ledger Panel' : 'Open Seismic Ledger Panel',
        subtitle: 'Telemetry Panel',
        tag: ':ledger',
        icon: <List className="h-4 w-4" aria-hidden="true" />,
        keywords: 'ledger list table earthquakes panel feed',
        action: () => {
          onLedgerToggle();
          onClose();
        },
      },
      {
        id: 'cmd-replay',
        title: isReplaying ? 'Stop Chronological Quake Replay' : 'Start Chronological Quake Replay',
        subtitle: 'Timeline Playback',
        tag: ':replay',
        icon: isReplaying ? (
          <Square className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Play className="h-4 w-4" aria-hidden="true" />
        ),
        keywords: 'replay play timeline animate chronological sequence',
        action: () => {
          onReplayToggle();
          onClose();
        },
      },
      {
        id: 'cmd-reset',
        title: 'Reset Globe & Map Camera to Main View',
        subtitle: 'Navigation',
        tag: ':reset',
        icon: <Compass className="h-4 w-4" aria-hidden="true" />,
        keywords: 'reset camera center home view globe fix',
        action: () => {
          onResetView();
          onClose();
        },
      },
      {
        id: 'cmd-refresh',
        title: 'Refresh Live USGS Earthquake Feed',
        subtitle: 'Live Telemetry',
        tag: ':refresh',
        icon: <RefreshCw className="h-4 w-4" aria-hidden="true" />,
        keywords: 'refresh reload sync fetch usgs live data',
        action: () => {
          onRefreshFeed();
          onClose();
        },
      },
      {
        id: 'cmd-export-4k',
        title: 'Export Full Global 4K Archival Poster',
        subtitle: 'High-Res PNG Export',
        tag: ':export',
        icon: <Download className="h-4 w-4" aria-hidden="true" />,
        keywords: 'export 4k poster download png image save',
        action: () => {
          onClose();
          onExport4K();
        },
      },
      {
        id: 'cmd-zen',
        title: 'Enter Zen Exhibition Mode (Hide HUD)',
        subtitle: 'Gallery Mode',
        tag: ':zen',
        icon: <EyeOff className="h-4 w-4" aria-hidden="true" />,
        keywords: 'zen hide hud fullscreen clean gallery mode',
        action: () => {
          onZenToggle();
          onClose();
        },
      }
    );

    // Time Windows
    const windows: Array<{ w: TimeWindow; label: string }> = [
      { w: '1H', label: 'Last 1 Hour Feed' },
      { w: '24H', label: 'Last 24 Hours Feed' },
      { w: '7D', label: 'Last 7 Days Feed (M2.5+)' },
      { w: '30D', label: 'Last 30 Days Feed (M4.5+)' },
    ];
    for (const item of windows) {
      if (item.w === timeWindow) continue;
      items.push({
        id: `cmd-win-${item.w}`,
        title: `Timeframe: ${item.label}`,
        subtitle: 'USGS Window',
        tag: `:${item.w.toLowerCase()}`,
        icon: <Clock className="h-4 w-4" aria-hidden="true" />,
        keywords: `time window feed ${item.w.toLowerCase()} ${item.label.toLowerCase()}`,
        action: () => {
          onTimeWindowChange(item.w);
          onClose();
        },
      });
    }

    // Magnitude Filters
    const mags: Array<{ f: MagFilter; label: string; tag: string }> = [
      { f: 'ALL', label: 'Show All Magnitudes', tag: ':all' },
      { f: 'M2.5+', label: 'Filter Magnitude M2.5+', tag: ':m2.5' },
      { f: 'M4.5+', label: 'Filter Major Quakes M4.5+', tag: ':m4.5' },
    ];
    for (const item of mags) {
      if (item.f === magFilter) continue;
      items.push({
        id: `cmd-mag-${item.f}`,
        title: item.label,
        subtitle: 'Magnitude Filter',
        tag: item.tag,
        icon: <Filter className="h-4 w-4" aria-hidden="true" />,
        keywords: `magnitude filter ${item.f.toLowerCase()} ${item.tag}`,
        action: () => {
          onMagFilterChange(item.f);
          onClose();
        },
      });
    }

    return items;
  }, [
    focusedCountry,
    surface,
    audioEnabled,
    projectionMode,
    ledgerOpen,
    isReplaying,
    timeWindow,
    magFilter,
    onClose,
    onExportCountryPng,
    onClearCountryFocus,
    onSurfaceChange,
    onAudioToggle,
    onProjectionModeChange,
    onLedgerToggle,
    onReplayToggle,
    onResetView,
    onRefreshFeed,
    onExport4K,
    onZenToggle,
    onTimeWindowChange,
    onMagFilterChange,
  ]);

  const results = useMemo<PaletteItem[]>(() => {
    const raw = query.trim().toLowerCase();

    // Empty query: show top curated site actions + iconic seismic nations to zoom into
    if (!raw) {
      const quickCommands = baseCommands.slice(0, focusedCountry ? 8 : 6);
      const featuredCountries: PaletteItem[] = [];
      for (const name of FEATURED_COUNTRY_NAMES) {
        const c = allCountries.find((item) => item.name === name);
        if (!c) continue;
        featuredCountries.push({
          id: `country-${c.id}`,
          title: `Zoom to ${c.name} — Last 5 Years`,
          subtitle: 'Country Focus · 5-Year Seismic Archive',
          tag: makeCountryColonTag(c.name),
          icon: <ArrowRight className="h-4 w-4" aria-hidden="true" />,
          keywords: c.name.toLowerCase(),
          accent: 'ice',
          action: () => {
            onSelectCountry(c);
            onClose();
          },
        });
      }
      return [...quickCommands, ...featuredCountries];
    }

    const isColonQuery = raw.startsWith(':');
    const clean = isColonQuery ? raw.slice(1) : raw;

    // 1. Score matching countries (all 177 world-atlas nations + aliases)
    const countryMatches: Array<{ score: number; country: CountryGeometry }> = [];
    if (clean.length > 0) {
      for (const c of allCountries) {
        const lowerName = c.name.toLowerCase();
        const aliases = COUNTRY_ALIASES[c.name] ?? [];
        let score = 0;

        if (lowerName === clean) score = 120;
        else if (aliases.some((a) => a === clean)) score = 115;
        else if (lowerName.startsWith(clean)) score = 95;
        else if (aliases.some((a) => a.startsWith(clean))) score = 88;
        else if (lowerName.includes(clean)) score = 70;
        else if (aliases.some((a) => a.includes(clean))) score = 62;

        if (score > 0) {
          countryMatches.push({ score, country: c });
        }
      }
      countryMatches.sort((a, b) => b.score - a.score || a.country.name.localeCompare(b.country.name));
    }

    const countryItems: PaletteItem[] = countryMatches.slice(0, 8).map(({ country }) => ({
      id: `country-${country.id}`,
      title: country.name,
      subtitle: 'Country Focus · Zoom & 5-Year Quake Archive',
      tag: makeCountryColonTag(country.name),
      icon: <MapPin className="h-4 w-4" aria-hidden="true" />,
      keywords: country.name.toLowerCase(),
      accent: 'ice',
      action: () => {
        onSelectCountry(country);
        onClose();
      },
    }));

    // 2. Score matching app commands
    const cmdMatches: Array<{ score: number; item: PaletteItem }> = [];
    for (const cmd of baseCommands) {
      const tagLower = cmd.tag.toLowerCase();
      const titleLower = cmd.title.toLowerCase();
      const subLower = cmd.subtitle.toLowerCase();
      let score = 0;

      if (tagLower === raw || tagLower === `:${clean}`) score = 140;
      else if (tagLower.startsWith(raw) || tagLower.startsWith(`:${clean}`)) score = 110;
      else if (titleLower.includes(clean)) score = 82;
      else if (cmd.keywords.includes(clean) || subLower.includes(clean)) score = 64;

      if (score > 0) {
        cmdMatches.push({ score, item: cmd });
      }
    }
    cmdMatches.sort((a, b) => b.score - a.score);
    const commandItems = cmdMatches.map((m) => m.item);

    // 3. Matching live USGS earthquakes (when user types a city, region, or magnitude like "m5")
    const quakeItems: PaletteItem[] = [];
    if (!isColonQuery && clean.length >= 2) {
      const matchedQuakes = events
        .filter((ev) => {
          const magStr = `m${ev.mag.toFixed(1)}`;
          return (
            ev.place.toLowerCase().includes(clean) ||
            magStr.startsWith(clean)
          );
        })
        .sort((a, b) => b.mag - a.mag)
        .slice(0, 5);

      for (const ev of matchedQuakes) {
        quakeItems.push({
          id: `quake-${ev.id}`,
          title: `M${ev.mag.toFixed(1)} — ${ev.place}`,
          subtitle: `Live Epicenter · ${Math.round(ev.depthKm)} km depth · ${formatQuakeHistoryTime(ev.time)}`,
          tag: `M${ev.mag.toFixed(1)}`,
          icon: <Activity className="h-4 w-4" aria-hidden="true" />,
          keywords: ev.place.toLowerCase(),
          accent: 'vermilion',
          action: () => {
            onSelectEvent(ev);
            onClose();
          },
        });
      }
    }

    // If user explicitly prefixed with ":", prioritize commands first; otherwise prioritize exact countries!
    if (isColonQuery) {
      return [...commandItems, ...countryItems];
    }
    if (countryMatches.length > 0 && countryMatches[0].score >= 88) {
      return [...countryItems, ...commandItems, ...quakeItems];
    }
    return [...commandItems, ...countryItems, ...quakeItems];
  }, [query, baseCommands, allCountries, events, focusedCountry, onSelectCountry, onSelectEvent, onClose]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Keep active row scrolled into view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-palette-idx="${activeIndex}"]`);
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  if (!open) return null;

  const isDark = surface === 'obsidian';

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((i) => (i + 1) % results.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((i) => (i - 1 + results.length) % results.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIndex];
      if (target) {
        target.action();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[11vh] sm:pt-[13vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Tremor Command Palette"
      data-testid="command-palette-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        backgroundColor: isDark ? 'rgba(3, 5, 10, 0.72)' : 'rgba(11, 15, 23, 0.36)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
      }}
    >
      <div
        data-testid="command-palette-modal"
        onKeyDown={handleKeyDown}
        className={`w-full max-w-[600px] overflow-hidden rounded-2xl border shadow-2xl transition-all ${
          isDark
            ? 'border-[rgba(218,232,255,0.18)] bg-[#0C111C]/98 text-[#F7F9FC] shadow-[0_24px_80px_rgba(0,0,0,0.75)]'
            : 'border-[rgba(15,23,42,0.14)] bg-[#F7FAFC]/98 text-[#0F172A] shadow-[0_24px_70px_rgba(15,23,42,0.22)]'
        }`}
      >
        {/* Top Search Input Bar (matching reference spotlight silhouette) */}
        <div
          className={`flex items-center gap-3 border-b px-5 py-4 ${
            isDark ? 'border-[rgba(218,232,255,0.12)]' : 'border-[rgba(15,23,42,0.10)]'
          }`}
        >
          <Search
            className={`h-4 w-4 shrink-0 ${isDark ? 'text-[#8FA3BF]' : 'text-[#64748B]'}`}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="command-palette-input"
            placeholder="Search country or type :3d, :2d, :dark, :sound, :export..."
            autoComplete="off"
            spellCheck={false}
            className={`tabular-mono w-full bg-transparent text-[14px] outline-none placeholder:font-normal ${
              isDark
                ? 'text-[#F7F9FC] placeholder:text-[#6E829E]'
                : 'text-[#0F172A] placeholder:text-[#64748B]'
            }`}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              isDark
                ? 'text-[#8FA3BF] hover:bg-white/10 hover:text-white'
                : 'text-[#64748B] hover:bg-slate-900/8 hover:text-slate-900'
            }`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Command & Country Results */}
        <div
          ref={listRef}
          data-testid="command-palette-list"
          className="max-h-[410px] overflow-y-auto p-2.5"
        >
          {results.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className={`text-sm font-medium ${isDark ? 'text-[#C8D6E8]' : 'text-[#334155]'}`}>
                No matching countries, quakes, or commands
              </p>
              <p className={`mt-1 text-xs ${isDark ? 'text-[#6E829E]' : 'text-[#64748B]'}`}>
                Try typing any country name (e.g. Japan, Turkey, Italy, USA) or :3d, :2d, :dark, :sound
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {results.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-palette-idx={idx}
                    data-testid={`palette-item-${item.id}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.action}
                    className={`group flex w-full items-center justify-between gap-4 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? isDark
                          ? 'bg-[rgba(124,196,250,0.12)]'
                          : 'bg-[rgba(15,23,42,0.06)]'
                        : isDark
                          ? 'hover:bg-white/[0.04]'
                          : 'hover:bg-slate-900/[0.03]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className={`truncate text-[14.5px] font-medium leading-snug tracking-[-0.01em] ${
                          isDark ? 'text-[#F7F9FC]' : 'text-[#0F172A]'
                        }`}
                      >
                        {item.title}
                      </div>
                      <div
                        className={`mt-0.5 truncate text-[12px] ${
                          isDark ? 'text-[#7F93AE]' : 'text-[#64748B]'
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <span
                        className={`tabular-mono text-[12px] font-medium ${
                          item.accent === 'vermilion'
                            ? isDark
                              ? 'text-[#FF6B57]'
                              : 'text-[#D93420]'
                            : item.accent === 'ice' && isSelected
                              ? isDark
                                ? 'text-[#7CC4FA]'
                                : 'text-[#1D4ED8]'
                              : isDark
                                ? 'text-[#8FA3BF]'
                                : 'text-[#64748B]'
                        }`}
                      >
                        {item.tag}
                      </span>
                      <span
                        className={
                          item.accent === 'vermilion'
                            ? isDark
                              ? 'text-[#FF6B57]'
                              : 'text-[#D93420]'
                            : isSelected
                              ? isDark
                                ? 'text-[#7CC4FA]'
                                : 'text-[#0F766E]'
                              : isDark
                                ? 'text-[#8FA3BF]'
                                : 'text-[#475569]'
                        }
                      >
                        {item.icon}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Crisp Subtle Keyboard Legend Footer */}
        <div
          className={`flex items-center justify-between border-t px-5 py-2.5 text-[11px] ${
            isDark
              ? 'border-[rgba(218,232,255,0.10)] bg-[#080C15] text-[#6E829E]'
              : 'border-[rgba(15,23,42,0.08)] bg-[#EEF3F7] text-[#64748B]'
          }`}
        >
          <div className="flex items-center gap-3 tabular-mono">
            <span>↑↓ Navigate</span>
            <span>↵ Execute</span>
            <span>ESC Close</span>
          </div>
          <span className="hidden sm:inline tabular-mono">
            177 Nations · 5-Year Archive
          </span>
        </div>
      </div>
    </div>
  );
};
