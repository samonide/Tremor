import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  fetchCountryFiveYearQuakes,
  getCachedCountryFiveYear,
} from './api/countryQuakes';
import { fetchUsgsEarthquakes } from './api/usgs';
import { SeismicAudioEngine } from './audio/seismicAudio';
import { SeismographDrum } from './canvas/SeismographDrum';
import { TectonicGlobe } from './canvas/TectonicGlobe';
import { TectonicMap } from './canvas/TectonicMap';
import { CommandPalette } from './components/CommandPalette';
import { CountryFocusPanel } from './components/CountryFocusPanel';
import { EpicenterCard } from './components/EpicenterCard';
import { FloatingToolDock } from './components/FloatingToolDock';
import { SeismicLedger } from './components/SeismicLedger';
import { TopHud } from './components/TopHud';
import type { CountryGeometry } from './data/plates';
import { exportCountryPosterPNG } from './export/countryPoster';
import { exportArchivalPoster4K } from './export/poster4k';
import type {
  EarthquakeEvent,
  LedgerSort,
  MagFilter,
  MapProjectionMode,
  SeismicImpulse,
  SurfaceTheme,
  TimeWindow,
} from './types/seismic';
import { computeCountryFocusCamera } from './utils/countryQuakeMath';
import { filterEarthquakes, sortEarthquakes } from './utils/seismicMath';

const POLL_INTERVAL_MS = 60_000;

export default function App() {
  // Default to deep dark Obsidian observatory + 3D Tectonic Globe
  const [surface, setSurface] = useState<SurfaceTheme>('obsidian');
  const [projectionMode, setProjectionMode] = useState<MapProjectionMode>('globe');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('24H');
  const [magFilter, setMagFilter] = useState<MagFilter>('ALL');
  const [ledgerSort, setLedgerSort] = useState<LedgerSort>('newest');
  const [ledgerOpen, setLedgerOpen] = useState<boolean>(false);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);

  const [events, setEvents] = useState<EarthquakeEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<number>(Date.now());
  const [nowMs, setNowMs] = useState<number>(Date.now());

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [latestImpulse, setLatestImpulse] = useState<SeismicImpulse | null>(null);
  const [burstEvents, setBurstEvents] = useState<Map<string, number>>(() => new Map());
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [focusTarget, setFocusTarget] = useState<{
    lon: number;
    lat: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  // Super+K Command Palette & 5-Year Country Focus Mode
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [focusedCountry, setFocusedCountry] = useState<CountryGeometry | null>(null);
  const [countryFiveYearEvents, setCountryFiveYearEvents] = useState<EarthquakeEvent[]>([]);
  const [countryFiveYearLoading, setCountryFiveYearLoading] = useState<boolean>(false);
  const [countryExporting, setCountryExporting] = useState<boolean>(false);

  // Replay state
  const [isReplaying, setIsReplaying] = useState<boolean>(false);
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [replayActiveId, setReplayActiveId] = useState<string | null>(null);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const initialLoadDoneRef = useRef<boolean>(false);
  const audioRef = useRef<SeismicAudioEngine | null>(null);
  const focusSeqRef = useRef<number>(0);
  const countryAbortRef = useRef<AbortController | null>(null);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (surface === 'obsidian') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [surface]);

  // Initialize Web Audio engine unmuted by default + seamless first-gesture unlock (0 autoplay warnings)
  useEffect(() => {
    const engine = new SeismicAudioEngine();
    audioRef.current = engine;

    const handleGestureUnlock = () => {
      if (engine.isEnabled() && !engine.isRunning()) {
        void engine.unlockIfNeeded();
      }
    };

    window.addEventListener('pointerdown', handleGestureUnlock, { passive: true });
    window.addEventListener('keydown', handleGestureUnlock, { passive: true });
    window.addEventListener('touchstart', handleGestureUnlock, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleGestureUnlock);
      window.removeEventListener('keydown', handleGestureUnlock);
      window.removeEventListener('touchstart', handleGestureUnlock);
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  // 1-second heartbeat ticker for live "UPDATED Xs AGO" & relative times
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const triggerBurst = useCallback((event: EarthquakeEvent, playAudio = true) => {
    const perfNow = performance.now();
    setBurstEvents((prev) => {
      const next = new Map(prev);
      next.set(event.id, perfNow);
      for (const [k, ts] of next.entries()) {
        if (perfNow - ts > 6000) next.delete(k);
      }
      return next;
    });
    setLatestImpulse({
      id: `${event.id}-${perfNow}`,
      eventId: event.id,
      mag: event.mag,
      depthKm: event.depthKm,
      depthBand: event.depthBand,
      place: event.place,
      triggeredAtMs: perfNow,
    });
    if (playAudio && audioRef.current?.isEnabled()) {
      audioRef.current.triggerQuakeTone(event.mag, event.depthKm);
    }
  }, []);

  const loadFeed = useCallback(
    async (windowKey: TimeWindow, isPoll: boolean, signal?: AbortSignal) => {
      if (!isPoll) {
        setLoading(true);
      }
      setErrorMsg(null);

      try {
        const result = await fetchUsgsEarthquakes(windowKey, signal);
        if (signal?.aborted) return;
        setEvents(result.events);
        setLastFetchedAt(result.fetchedAt);
        setLoading(false);
        setRefreshing(false);

        if (isPoll && initialLoadDoneRef.current) {
          const fresh = result.events.filter((e) => !knownIdsRef.current.has(e.id));
          if (fresh.length > 0) {
            const topFresh = [...fresh].sort((a, b) => b.mag - a.mag)[0];
            triggerBurst(topFresh, true);
          }
        }

        knownIdsRef.current = new Set(result.events.map((e) => e.id));
        initialLoadDoneRef.current = true;
      } catch (err) {
        if (signal?.aborted) return;
        const msg =
          err instanceof Error ? err.message : 'Unable to reach USGS Earthquake Hazards feed.';
        setErrorMsg(msg);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [triggerBurst]
  );

  const handleManualRefresh = useCallback(() => {
    if (refreshing) return;
    setRefreshing(true);
    void loadFeed(timeWindow, true);
  }, [refreshing, loadFeed, timeWindow]);

  useEffect(() => {
    const controller = new AbortController();
    initialLoadDoneRef.current = false;
    setIsReplaying(false);
    setReplayActiveId(null);
    void loadFeed(timeWindow, false, controller.signal);

    const pollId = window.setInterval(() => {
      void loadFeed(timeWindow, true, controller.signal);
    }, POLL_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearInterval(pollId);
    };
  }, [timeWindow, loadFeed]);

  useEffect(() => {
    return () => {
      countryAbortRef.current?.abort();
    };
  }, []);

  const filteredEvents = useMemo(
    () => filterEarthquakes(events, magFilter),
    [events, magFilter]
  );

  const ledgerEvents = useMemo(
    () => sortEarthquakes(filteredEvents, ledgerSort),
    [filteredEvents, ledgerSort]
  );

  const chronologicalEvents = useMemo(
    () => [...filteredEvents].sort((a, b) => a.time - b.time),
    [filteredEvents]
  );

  const stageEvents = useMemo(
    () => (focusedCountry ? countryFiveYearEvents : filteredEvents),
    [focusedCountry, countryFiveYearEvents, filteredEvents]
  );

  const selectedEvent = useMemo(() => {
    if (!selectedId) return null;
    return (
      countryFiveYearEvents.find((e) => e.id === selectedId) ??
      events.find((e) => e.id === selectedId) ??
      null
    );
  }, [events, countryFiveYearEvents, selectedId]);

  const maxMag = useMemo(() => {
    if (filteredEvents.length === 0) return null;
    let m = -Infinity;
    for (const e of filteredEvents) {
      if (e.mag > m) m = e.mag;
    }
    return m;
  }, [filteredEvents]);

  // Chronological Replay engine (smoothly rotates 3D globe to follow each quake!)
  useEffect(() => {
    if (!isReplaying) {
      setReplayActiveId(null);
      return;
    }
    if (chronologicalEvents.length === 0) {
      setIsReplaying(false);
      return;
    }

    const stride = chronologicalEvents.length > 60 ? Math.ceil(chronologicalEvents.length / 60) : 1;
    const queue = chronologicalEvents.filter((_, i) => i % stride === 0);
    let step = 0;

    const fireStep = () => {
      const ev = queue[step];
      if (!ev) {
        setIsReplaying(false);
        setReplayActiveId(null);
        return;
      }
      setReplayIndex(step + 1);
      setReplayActiveId(ev.id);
      triggerBurst(ev, true);
      focusSeqRef.current += 1;
      setFocusTarget({ lon: ev.lon, lat: ev.lat, seq: focusSeqRef.current });
      step++;
      if (step >= queue.length) {
        step = 0;
      }
    };

    fireStep();
    const timer = window.setInterval(fireStep, 1100);
    return () => window.clearInterval(timer);
  }, [isReplaying, chronologicalEvents, triggerBurst]);

  const replayTotal = useMemo(() => {
    if (chronologicalEvents.length === 0) return 0;
    const stride = chronologicalEvents.length > 60 ? Math.ceil(chronologicalEvents.length / 60) : 1;
    return Math.ceil(chronologicalEvents.length / stride);
  }, [chronologicalEvents]);

  const handleSelectEvent = useCallback(
    (ev: EarthquakeEvent) => {
      setSelectedId(ev.id);
      triggerBurst(ev, true);
      focusSeqRef.current += 1;
      setFocusTarget({ lon: ev.lon, lat: ev.lat, seq: focusSeqRef.current });
    },
    [triggerBurst]
  );

  const handleAudioToggle = useCallback(async () => {
    if (!audioRef.current) return;
    const next = !audioEnabled;
    const ok = await audioRef.current.setEnabled(next);
    setAudioEnabled(ok);
    if (ok && selectedEvent) {
      audioRef.current.triggerQuakeTone(selectedEvent.mag, selectedEvent.depthKm);
    }
  }, [audioEnabled, selectedEvent]);

  const handleSelectCountry = useCallback(
    (country: CountryGeometry) => {
      countryAbortRef.current?.abort();
      const controller = new AbortController();
      countryAbortRef.current = controller;

      setIsReplaying(false);
      setReplayActiveId(null);
      setSelectedId(null);
      setFocusedCountry(country);

      const cam = computeCountryFocusCamera(country);
      focusSeqRef.current += 1;
      setFocusTarget({
        lon: cam.lon,
        lat: cam.lat,
        zoom: projectionMode === 'globe' ? cam.globeZoom : cam.flatZoom,
        seq: focusSeqRef.current,
      });

      const cached = getCachedCountryFiveYear(country.id);
      if (cached) {
        setCountryFiveYearEvents(cached);
        setCountryFiveYearLoading(false);
        const top = [...cached].sort((a, b) => b.mag - a.mag)[0];
        if (top) triggerBurst(top, true);
        return;
      }

      setCountryFiveYearEvents([]);
      setCountryFiveYearLoading(true);
      void fetchCountryFiveYearQuakes(country, events, controller.signal)
        .then((fiveYearList) => {
          if (controller.signal.aborted) return;
          setCountryFiveYearEvents(fiveYearList);
          setCountryFiveYearLoading(false);
          const top = [...fiveYearList].sort((a, b) => b.mag - a.mag)[0];
          if (top) triggerBurst(top, true);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setCountryFiveYearLoading(false);
        });
    },
    [events, projectionMode, triggerBurst]
  );

  const handleClearCountryFocus = useCallback(() => {
    countryAbortRef.current?.abort();
    setFocusedCountry(null);
    setFocusTarget(null);
    setCountryFiveYearEvents([]);
    setCountryFiveYearLoading(false);
    setSelectedId(null);
    setResetSignal((n) => n + 1);
  }, []);

  const handleResetCamera = useCallback(() => {
    if (focusedCountry) {
      handleClearCountryFocus();
      return;
    }
    setFocusTarget(null);
    setSelectedId(null);
    setResetSignal((n) => n + 1);
  }, [focusedCountry, handleClearCountryFocus]);

  const handleProjectionModeChange = useCallback(
    (nextMode: MapProjectionMode) => {
      setProjectionMode(nextMode);
      if (focusedCountry) {
        const cam = computeCountryFocusCamera(focusedCountry);
        focusSeqRef.current += 1;
        setFocusTarget({
          lon: cam.lon,
          lat: cam.lat,
          zoom: nextMode === 'globe' ? cam.globeZoom : cam.flatZoom,
          seq: focusSeqRef.current,
        });
      }
    },
    [focusedCountry]
  );

  const handleExportCountryPng = useCallback(async () => {
    if (!focusedCountry || countryExporting) return;
    setCountryExporting(true);
    try {
      await exportCountryPosterPNG({
        country: focusedCountry,
        events: countryFiveYearEvents,
        surface,
      });
    } finally {
      window.setTimeout(() => setCountryExporting(false), 500);
    }
  }, [focusedCountry, countryExporting, countryFiveYearEvents, surface]);

  const handleExport4K = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportArchivalPoster4K({
        events: filteredEvents,
        surface,
        projectionMode,
        timeWindow,
        magFilter,
        selectedEvent,
      });
    } finally {
      window.setTimeout(() => setExporting(false), 600);
    }
  }, [exporting, filteredEvents, surface, projectionMode, timeWindow, magFilter, selectedEvent]);

  // Keyboard shortcuts: Cmd/Ctrl+K (Command Palette), 1 (Light), 2 (Obsidian), G (Toggle 3D/2D), H (Zen), L (Ledger), R (Reset view), Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Super+K / Cmd+K / Ctrl+K opens Command Palette globally
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((o) => !o);
        return;
      }

      if (commandPaletteOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setCommandPaletteOpen(false);
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === '1') {
        setSurface('cotton');
      } else if (e.key === '2') {
        setSurface('obsidian');
      } else if (e.key === 'g' || e.key === 'G') {
        handleProjectionModeChange(projectionMode === 'globe' ? 'flat' : 'globe');
      } else if (e.key === 'h' || e.key === 'H') {
        setZenMode((z) => !z);
      } else if (e.key === 'l' || e.key === 'L') {
        setLedgerOpen((o) => !o);
      } else if (e.key === 'r' || e.key === 'R') {
        handleResetCamera();
      } else if (e.key === 'Escape') {
        if (zenMode) {
          setZenMode(false);
        } else if (selectedId) {
          setSelectedId(null);
        } else if (focusedCountry) {
          handleClearCountryFocus();
        } else if (ledgerOpen) {
          setLedgerOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    commandPaletteOpen,
    zenMode,
    selectedId,
    focusedCountry,
    ledgerOpen,
    projectionMode,
    handleProjectionModeChange,
    handleClearCountryFocus,
    handleResetCamera,
  ]);

  const secondsSinceUpdate = Math.max(0, Math.floor((nowMs - lastFetchedAt) / 1000));

  return (
    <main
      data-surface={surface}
      data-projection={projectionMode}
      data-zen={zenMode ? 'true' : 'false'}
      data-audio={audioEnabled ? 'on' : 'muted'}
      data-event-count={filteredEvents.length}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[var(--surface-bg)] text-[var(--ink-primary)] transition-colors duration-200"
    >
      {/* Streamlined 3-Zone Observatory Header (hidden cleanly in Zen Mode) */}
      {!zenMode && (
        <TopHud
          eventCount={filteredEvents.length}
          maxMag={maxMag}
          secondsSinceUpdate={secondsSinceUpdate}
          loading={loading}
          timeWindow={timeWindow}
          magFilter={magFilter}
          projectionMode={projectionMode}
          isReplaying={isReplaying}
          replayIndex={replayIndex}
          replayTotal={replayTotal}
          ledgerOpen={ledgerOpen}
          onProjectionModeChange={handleProjectionModeChange}
          onLedgerToggle={() => setLedgerOpen((o) => !o)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        />
      )}

      {/* Main Stage: Switchable 3D Tectonic Globe OR 2D Flat Map */}
      <section className="relative flex flex-1 min-h-0 flex-col overflow-hidden">
        {projectionMode === 'globe' ? (
          <TectonicGlobe
            events={stageEvents}
            surface={surface}
            selectedId={selectedId}
            hoveredId={hoveredId}
            replayActiveId={replayActiveId}
            burstEvents={burstEvents}
            resetSignal={resetSignal}
            zenMode={zenMode}
            ledgerOpen={ledgerOpen}
            focusedCountry={focusedCountry}
            focusTarget={focusTarget}
            onSelectEvent={handleSelectEvent}
            onSelectCountry={handleSelectCountry}
            onHoverEvent={setHoveredId}
          />
        ) : (
          <TectonicMap
            events={stageEvents}
            surface={surface}
            selectedId={selectedId}
            hoveredId={hoveredId}
            replayActiveId={replayActiveId}
            burstEvents={burstEvents}
            resetSignal={resetSignal}
            zenMode={zenMode}
            ledgerOpen={ledgerOpen}
            focusedCountry={focusedCountry}
            focusTarget={focusTarget}
            onSelectEvent={handleSelectEvent}
            onSelectCountry={handleSelectCountry}
            onHoverEvent={setHoveredId}
          />
        )}

        {/* Right-Edge Floating Vertical Observatory Tool Dock */}
        {!zenMode && (
          <FloatingToolDock
            timeWindow={timeWindow}
            magFilter={magFilter}
            surface={surface}
            isReplaying={isReplaying}
            replayIndex={replayIndex}
            replayTotal={replayTotal}
            audioEnabled={audioEnabled}
            refreshing={refreshing || loading}
            exporting={exporting}
            ledgerOpen={ledgerOpen}
            onTimeWindowChange={setTimeWindow}
            onMagFilterChange={setMagFilter}
            onReplayToggle={() => setIsReplaying((r) => !r)}
            onAudioToggle={() => void handleAudioToggle()}
            onResetView={handleResetCamera}
            onRefresh={handleManualRefresh}
            onSurfaceToggle={() =>
              setSurface((s) => (s === 'cotton' ? 'obsidian' : 'cotton'))
            }
            onZenToggle={() => setZenMode(true)}
            onExport4K={() => void handleExport4K()}
          />
        )}

        {/* Graceful Offline / USGS Fetch Error Banner with Retry */}
        {errorMsg && !zenMode && (
          <div
            role="alert"
            className="absolute left-1/2 top-4 z-30 flex -translate-x-1/2 items-center gap-3 border border-[var(--vermilion)] bg-[var(--surface-panel)] px-4 py-2 text-xs"
          >
            <span className="text-[var(--vermilion-text)] font-medium">
              USGS telemetry unavailable: {errorMsg}
            </span>
            <button
              type="button"
              onClick={() => void loadFeed(timeWindow, false)}
              className="inline-flex items-center gap-1 bg-[var(--surface-active)] px-2.5 py-1 text-[11px] font-medium text-[var(--surface-active-ink)] cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Country Focus 5-Year Archive Panel (docked left when a country is focused via ⌘K) */}
        {!zenMode && focusedCountry && (
          <CountryFocusPanel
            country={focusedCountry}
            events={countryFiveYearEvents}
            loading={countryFiveYearLoading}
            exporting={countryExporting}
            surface={surface}
            selectedId={selectedId}
            nowMs={nowMs}
            onSelectEvent={handleSelectEvent}
            onHoverEvent={setHoveredId}
            onExportCountryPng={() => void handleExportCountryPng()}
            onClose={handleClearCountryFocus}
          />
        )}

        {/* Epicenter Specimen Card (shifts smoothly right when Country Focus Panel is open) */}
        {!zenMode && selectedEvent && (
          <EpicenterCard
            event={selectedEvent}
            surface={surface}
            nowMs={nowMs}
            offsetLeft={Boolean(focusedCountry)}
            onClose={() => setSelectedId(null)}
            onPulseDrum={(ev) => triggerBurst(ev, true)}
          />
        )}

        {/* Collapsible Right-Side Seismic Ledger */}
        {!zenMode && ledgerOpen && (
          <SeismicLedger
            events={ledgerEvents}
            sort={ledgerSort}
            surface={surface}
            selectedId={selectedId}
            hoveredId={hoveredId}
            nowMs={nowMs}
            refreshing={refreshing || loading}
            secondsSinceUpdate={secondsSinceUpdate}
            onSortChange={setLedgerSort}
            onRefresh={handleManualRefresh}
            onSelectEvent={handleSelectEvent}
            onHoverEvent={setHoveredId}
            onClose={() => setLedgerOpen(false)}
          />
        )}

        {/* Tiny Low-Opacity Zen Mode Restore Hint */}
        {zenMode && (
          <button
            type="button"
            onClick={() => setZenMode(false)}
            data-testid="zen-restore-hint"
            aria-label="Restore Tremor interface"
            className="tabular-mono absolute right-4 bottom-3 z-30 border border-[var(--hairline)] bg-[var(--surface-panel)] px-2.5 py-1 text-[10px] tracking-wider text-[var(--ink-muted)] opacity-50 transition-opacity hover:opacity-100 cursor-pointer"
          >
            PRESS H · RESTORE UI
          </button>
        )}
      </section>

      {/* Bottom ~28% Stage: Continuous Scrolling 3-Channel Ink Seismograph Drum */}
      <SeismographDrum
        events={stageEvents}
        surface={surface}
        latestImpulse={latestImpulse}
        zenMode={zenMode}
      />

      {/* Super+K (Cmd+K / Ctrl+K) Spotlight Command & Country Search Palette */}
      <CommandPalette
        open={commandPaletteOpen}
        surface={surface}
        projectionMode={projectionMode}
        audioEnabled={audioEnabled}
        ledgerOpen={ledgerOpen}
        isReplaying={isReplaying}
        timeWindow={timeWindow}
        magFilter={magFilter}
        focusedCountry={focusedCountry}
        events={events}
        onClose={() => setCommandPaletteOpen(false)}
        onSelectCountry={handleSelectCountry}
        onClearCountryFocus={handleClearCountryFocus}
        onExportCountryPng={() => void handleExportCountryPng()}
        onSelectEvent={handleSelectEvent}
        onSurfaceChange={setSurface}
        onProjectionModeChange={handleProjectionModeChange}
        onAudioToggle={() => void handleAudioToggle()}
        onLedgerToggle={() => setLedgerOpen((o) => !o)}
        onReplayToggle={() => setIsReplaying((r) => !r)}
        onZenToggle={() => setZenMode(true)}
        onRefreshFeed={handleManualRefresh}
        onResetView={handleResetCamera}
        onTimeWindowChange={setTimeWindow}
        onMagFilterChange={setMagFilter}
        onExport4K={() => void handleExport4K()}
      />
    </main>
  );
}
