import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CountryHoverCard } from '../components/CountryHoverCard';
import { getPaperGrainCanvas } from '../components/PaperGrain';
import {
  findCountryAtLonLat,
  getWorldCartography,
  TECTONIC_PLATE_ARCS,
  type CountryGeometry,
} from '../data/plates';
import type {
  CursorCoords,
  EarthquakeEvent,
  MapViewport,
  SurfaceTheme,
} from '../types/seismic';
import {
  computeMapBaseRect,
  computeShockwaveParams,
  formatCoordinates,
  getDepthColor,
  MAX_MILLER_LAT,
  millerY,
  MIN_MILLER_LAT,
  projectNormalized,
  unprojectNormalized,
} from '../utils/seismicMath';

interface TectonicMapProps {
  events: EarthquakeEvent[];
  surface: SurfaceTheme;
  selectedId: string | null;
  hoveredId: string | null;
  replayActiveId: string | null;
  burstEvents: Map<string, number>;
  resetSignal: number;
  zenMode: boolean;
  ledgerOpen: boolean;
  focusedCountry: CountryGeometry | null;
  focusTarget: { lon: number; lat: number; zoom?: number; seq: number } | null;
  onSelectEvent: (event: EarthquakeEvent) => void;
  onSelectCountry: (country: CountryGeometry) => void;
  onHoverEvent: (id: string | null) => void;
  onCursorCoordsChange?: (coords: CursorCoords | null) => void;
}

const WORLD_CANONICAL_W = 2000;
const Y_SPAN = millerY(MAX_MILLER_LAT) - millerY(MIN_MILLER_LAT);
const WORLD_ASPECT = (2 * Math.PI) / Y_SPAN;
const WORLD_CANONICAL_H = WORLD_CANONICAL_W / WORLD_ASPECT;

function hashStringToUnit(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function toCanonical(lon: number, lat: number): { x: number; y: number } {
  const { nx, ny } = projectNormalized(lon, lat);
  return {
    x: nx * WORLD_CANONICAL_W,
    y: ny * WORLD_CANONICAL_H,
  };
}

function buildCountryPath2D(country: CountryGeometry): Path2D {
  const path = new Path2D();
  for (const poly of country.polygons) {
    for (const ring of poly) {
      if (ring.length < 2) continue;
      let prevLon = ring[0][0];
      const first = toCanonical(ring[0][0], ring[0][1]);
      path.moveTo(first.x, first.y);
      for (let i = 1; i < ring.length; i++) {
        const lon = ring[i][0];
        const lat = ring[i][1];
        const p = toCanonical(lon, lat);
        if (Math.abs(lon - prevLon) > 180) {
          path.moveTo(p.x, p.y);
        } else {
          path.lineTo(p.x, p.y);
        }
        prevLon = lon;
      }
      path.closePath();
    }
  }
  return path;
}

export const TectonicMap: React.FC<TectonicMapProps> = ({
  events,
  surface,
  selectedId,
  hoveredId,
  replayActiveId,
  burstEvents,
  resetSignal,
  zenMode,
  ledgerOpen,
  focusedCountry,
  focusTarget,
  onSelectEvent,
  onSelectCountry,
  onHoverEvent,
  onCursorCoordsChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCacheCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCacheKeyRef = useRef<string>('');

  const viewportRef = useRef<MapViewport>({ zoom: 1, panX: 0, panY: 0 });
  const flyToViewportRef = useRef<MapViewport | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 1440, h: 600 });
  const pointerRef = useRef<{
    x: number;
    y: number;
    inside: boolean;
    dragging: boolean;
    dragMoved: boolean;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  }>({
    x: 0,
    y: 0,
    inside: false,
    dragging: false,
    dragMoved: false,
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
  });

  const [cursorCoords, setCursorCoords] = useState<CursorCoords | null>(null);
  const [hoveredCountry, setHoveredCountry] = useState<CountryGeometry | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const [zoomReadout, setZoomReadout] = useState<number>(1);
  const lastHoveredLocalRef = useRef<string | null>(null);
  const hoveredCountryRef = useRef<CountryGeometry | null>(null);
  const countryPathCacheRef = useRef<Map<string, Path2D>>(new Map());

  const propsRef = useRef({
    events,
    surface,
    selectedId,
    hoveredId,
    replayActiveId,
    burstEvents,
    zenMode,
    focusedCountry,
    onSelectEvent,
    onSelectCountry,
    onHoverEvent,
    onCursorCoordsChange,
  });
  propsRef.current = {
    events,
    surface,
    selectedId,
    hoveredId,
    replayActiveId,
    burstEvents,
    zenMode,
    focusedCountry,
    onSelectEvent,
    onSelectCountry,
    onHoverEvent,
    onCursorCoordsChange,
  };

  // Pre-build high-performance canonical Path2D geometry once from world-atlas
  const cartoPaths = useMemo(() => {
    const carto = getWorldCartography();
    const landFillPath = new Path2D();
    const landStrokePath = new Path2D();

    for (const poly of carto.landPolygons) {
      for (const ring of poly) {
        if (ring.length < 2) continue;
        let maxLat = -90;
        for (const pt of ring) {
          if (pt[1] > maxLat) maxLat = pt[1];
        }
        if (maxLat < MIN_MILLER_LAT + 1) continue;

        let prevLon = ring[0][0];
        const first = toCanonical(ring[0][0], ring[0][1]);
        landFillPath.moveTo(first.x, first.y);
        landStrokePath.moveTo(first.x, first.y);

        for (let i = 1; i < ring.length; i++) {
          const lon = ring[i][0];
          const lat = ring[i][1];
          const p = toCanonical(lon, lat);
          if (Math.abs(lon - prevLon) > 180) {
            landFillPath.moveTo(p.x, p.y);
            landStrokePath.moveTo(p.x, p.y);
          } else {
            landFillPath.lineTo(p.x, p.y);
            landStrokePath.lineTo(p.x, p.y);
          }
          prevLon = lon;
        }
        landFillPath.closePath();
      }
    }

    const borderPath = new Path2D();
    for (const line of carto.countryBorders) {
      if (line.length < 2) continue;
      let prevLon = line[0][0];
      const first = toCanonical(line[0][0], line[0][1]);
      borderPath.moveTo(first.x, first.y);
      for (let i = 1; i < line.length; i++) {
        const lon = line[i][0];
        const lat = line[i][1];
        const p = toCanonical(lon, lat);
        if (Math.abs(lon - prevLon) > 180) {
          borderPath.moveTo(p.x, p.y);
        } else {
          borderPath.lineTo(p.x, p.y);
        }
        prevLon = lon;
      }
    }

    const platePath = new Path2D();
    for (const arc of TECTONIC_PLATE_ARCS) {
      if (arc.points.length < 2) continue;
      let prevLon = arc.points[0][0];
      const first = toCanonical(arc.points[0][0], arc.points[0][1]);
      platePath.moveTo(first.x, first.y);
      for (let i = 1; i < arc.points.length; i++) {
        const [lon, lat] = arc.points[i];
        const p = toCanonical(lon, lat);
        if (Math.abs(lon - prevLon) > 180) {
          platePath.moveTo(p.x, p.y);
        } else {
          platePath.lineTo(p.x, p.y);
        }
        prevLon = lon;
      }
    }

    return { landFillPath, landStrokePath, borderPath, platePath };
  }, []);

  const projectedEventsRef = useRef<
    Array<{
      event: EarthquakeEvent;
      nx: number;
      ny: number;
      phase: number;
      params: ReturnType<typeof computeShockwaveParams>;
    }>
  >([]);

  useEffect(() => {
    projectedEventsRef.current = events.map((event) => {
      const { nx, ny } = projectNormalized(event.lon, event.lat);
      return {
        event,
        nx,
        ny,
        phase: hashStringToUnit(event.id),
        params: computeShockwaveParams(event.mag),
      };
    });
  }, [events]);

  useEffect(() => {
    if (resetSignal > 0) {
      flyToViewportRef.current = { zoom: 1, panX: 0, panY: 0 };
    }
  }, [resetSignal]);

  useEffect(() => {
    if (!focusTarget) return;
    const { w, h } = sizeRef.current;
    const isCompact = w < 768;
    const base = computeMapBaseRect(
      w,
      h,
      isCompact ? 12 : 40,
      isCompact ? 16 : 22,
      isCompact ? 16 : 44
    );
    const { nx, ny } = projectNormalized(focusTarget.lon, focusTarget.lat);
    const targetZoom =
      typeof focusTarget.zoom === 'number'
        ? Math.max(1, Math.min(8, focusTarget.zoom))
        : Math.max(viewportRef.current.zoom, 1);

    // Offset slightly right when desktop country focus panel sits on left
    const shiftX = !isCompact && propsRef.current.focusedCountry ? 140 : 0;
    const targetPanX = (0.5 - nx) * base.w * targetZoom + shiftX;
    const targetPanY = (0.5 - ny) * base.h * targetZoom;
    flyToViewportRef.current = clampPan(targetZoom, targetPanX, targetPanY);
  }, [focusTarget]);

  const getMapTransform = () => {
    const { w, h } = sizeRef.current;
    const isCompact = w < 768;
    const base = computeMapBaseRect(
      w,
      h,
      isCompact ? 12 : 40,
      isCompact ? 16 : 22,
      isCompact ? 16 : 44
    );
    const vp = viewportRef.current;
    const cx = base.x + base.w * 0.5;
    const cy = base.y + base.h * 0.5;
    const mapW = base.w * vp.zoom;
    const mapH = base.h * vp.zoom;
    const mapX = cx - mapW * 0.5 + vp.panX;
    const mapY = cy - mapH * 0.5 + vp.panY;
    return { base, mapX, mapY, mapW, mapH, zoom: vp.zoom };
  };

  const clampPan = (zoom: number, panX: number, panY: number) => {
    if (zoom <= 1.02) {
      return { zoom: 1, panX: 0, panY: 0 };
    }
    const { w, h } = sizeRef.current;
    const maxPanX = w * 0.45 * zoom;
    const maxPanY = h * 0.45 * zoom;
    return {
      zoom,
      panX: Math.max(-maxPanX, Math.min(maxPanX, panX)),
      panY: Math.max(-maxPanY, Math.min(maxPanY, panY)),
    };
  };

  const findNearestQuake = (screenX: number, screenY: number, maxDist = 26): EarthquakeEvent | null => {
    const { mapX, mapY, mapW, mapH } = getMapTransform();
    let best: EarthquakeEvent | null = null;
    let bestScore = Infinity;

    for (const item of projectedEventsRef.current) {
      const sx = mapX + item.nx * mapW;
      const sy = mapY + item.ny * mapH;
      const dist = Math.hypot(sx - screenX, sy - screenY);
      if (dist <= maxDist) {
        const score = dist - item.event.mag * 1.1;
        if (score < bestScore) {
          bestScore = score;
          best = item.event;
        }
      }
    }
    return best;
  };

  // ResizeObserver & cached-base-layer 60fps render loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    if (!staticCacheCanvasRef.current) {
      staticCacheCanvasRef.current = document.createElement('canvas');
    }

    const updateCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      sizeRef.current = { w, h };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      staticCacheKeyRef.current = '';
    };

    const ensureStaticCartoCache = (
      w: number,
      h: number,
      dpr: number,
      theme: SurfaceTheme,
      mapX: number,
      mapY: number,
      mapW: number,
      mapH: number,
      zoom: number
    ): HTMLCanvasElement => {
      const key = `${w}|${h}|${dpr}|${theme}|${mapX.toFixed(1)}|${mapY.toFixed(1)}|${mapW.toFixed(1)}|${zoom.toFixed(3)}`;
      const cache = staticCacheCanvasRef.current!;
      if (staticCacheKeyRef.current === key) {
        return cache;
      }
      staticCacheKeyRef.current = key;
      cache.width = Math.floor(w * dpr);
      cache.height = Math.floor(h * dpr);
      const sctx = cache.getContext('2d', { alpha: false });
      if (!sctx) return cache;

      const isCotton = theme === 'cotton';

      sctx.save();
      sctx.scale(dpr, dpr);

      // 1. Crisp Cool Light / Deep Obsidian Observatory Backdrop
      const grainTile = getPaperGrainCanvas(theme);
      const pattern = grainTile ? sctx.createPattern(grainTile, 'repeat') : null;
      sctx.fillStyle = pattern ?? (isCotton ? '#F3F5F8' : '#06080D');
      sctx.fillRect(0, 0, w, h);

      const grad = sctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.35,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.78
      );
      if (isCotton) {
        grad.addColorStop(0, 'rgba(243, 245, 248, 0)');
        grad.addColorStop(1, 'rgba(186, 198, 214, 0.22)');
      } else {
        grad.addColorStop(0, 'rgba(16, 24, 42, 0.16)');
        grad.addColorStop(1, 'rgba(3, 4, 8, 0.52)');
      }
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, w, h);

      // 2. 30° Lat/Lon Graticules
      sctx.lineWidth = 0.75;
      const graticuleStroke = isCotton
        ? 'rgba(15, 23, 42, 0.085)'
        : 'rgba(186, 210, 245, 0.08)';
      const equatorStroke = isCotton
        ? 'rgba(15, 23, 42, 0.17)'
        : 'rgba(186, 210, 245, 0.17)';
      const labelColor = isCotton
        ? 'rgba(15, 23, 42, 0.44)'
        : 'rgba(196, 214, 242, 0.42)';

      for (let lon = -180; lon <= 180; lon += 30) {
        const { nx } = projectNormalized(lon, 0);
        const sx = mapX + nx * mapW;
        if (sx < -2 || sx > w + 2) continue;
        sctx.beginPath();
        sctx.strokeStyle = lon === 0 ? equatorStroke : graticuleStroke;
        sctx.moveTo(sx, Math.max(0, mapY));
        sctx.lineTo(sx, Math.min(h, mapY + mapH));
        sctx.stroke();

        if (lon !== -180 && lon !== 180 && w >= 640) {
          const tickY = mapY + mapH - 6;
          if (sx > mapX + 36 && sx < mapX + mapW - 36) {
            sctx.font = '400 9px "JetBrains Mono", monospace';
            sctx.fillStyle = labelColor;
            sctx.textAlign = 'center';
            const tag = lon === 0 ? '0°' : lon > 0 ? `${lon}°E` : `${Math.abs(lon)}°W`;
            sctx.fillText(tag, sx, tickY);
          }
        }
      }

      for (let lat = -60; lat <= 60; lat += 30) {
        const { ny } = projectNormalized(0, lat);
        const sy = mapY + ny * mapH;
        if (sy < -2 || sy > h + 2) continue;
        sctx.beginPath();
        sctx.strokeStyle = lat === 0 ? equatorStroke : graticuleStroke;
        sctx.setLineDash(lat === 0 ? [4, 4] : []);
        sctx.moveTo(Math.max(0, mapX), sy);
        sctx.lineTo(Math.min(w, mapX + mapW), sy);
        sctx.stroke();

        if (w >= 768 && sy > mapY + 14 && sy < mapY + mapH - 14) {
          sctx.setLineDash([]);
          sctx.font = '400 9px "JetBrains Mono", monospace';
          sctx.fillStyle = labelColor;
          sctx.textAlign = 'right';
          const tag = lat === 0 ? 'EQ' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`;
          const labelX = mapX - 8;
          if (labelX >= 28) {
            sctx.fillText(tag, labelX, sy + 3);
          }
        }
      }
      sctx.setLineDash([]);

      // Map neatline frame
      sctx.strokeStyle = isCotton
        ? 'rgba(15, 23, 42, 0.16)'
        : 'rgba(186, 210, 245, 0.16)';
      sctx.lineWidth = 0.85;
      sctx.strokeRect(mapX, mapY, mapW, mapH);

      // 3. Landmasses, Crisp Country Borders, Coastlines & Tectonic Plate Arcs
      sctx.save();
      sctx.beginPath();
      sctx.rect(mapX, mapY, mapW, mapH);
      sctx.clip();

      const scale = mapW / WORLD_CANONICAL_W;
      sctx.translate(mapX, mapY);
      sctx.scale(scale, scale);

      sctx.fillStyle = isCotton
        ? 'rgba(15, 23, 42, 0.055)'
        : 'rgba(216, 230, 252, 0.075)';
      sctx.fill(cartoPaths.landFillPath);

      // Clearly visible internal country borders
      sctx.strokeStyle = isCotton
        ? 'rgba(15, 23, 42, 0.22)'
        : 'rgba(188, 210, 244, 0.26)';
      sctx.lineWidth = Math.max(0.55, 0.72 / Math.sqrt(zoom)) / scale;
      sctx.stroke(cartoPaths.borderPath);

      // Crisp coastlines
      sctx.strokeStyle = isCotton
        ? 'rgba(15, 23, 42, 0.42)'
        : 'rgba(226, 238, 255, 0.46)';
      sctx.lineWidth = Math.max(0.75, 0.98 / Math.sqrt(zoom)) / scale;
      sctx.stroke(cartoPaths.landStrokePath);

      // Tectonic plate boundary arcs
      sctx.strokeStyle = isCotton
        ? 'rgba(184, 80, 42, 0.30)'
        : 'rgba(255, 130, 86, 0.32)';
      sctx.lineWidth = Math.max(0.75, 1.05 / Math.sqrt(zoom)) / scale;
      sctx.setLineDash([4.5 / scale, 4.5 / scale]);
      sctx.stroke(cartoPaths.platePath);
      sctx.setLineDash([]);

      sctx.restore();
      sctx.restore();
      return cache;
    };

    updateCanvasSize();
    const ro = new ResizeObserver(updateCanvasSize);
    ro.observe(container);

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let lastFrameEnd = 0;
    let slowFrameAvg = 16;

    const scheduleNext = (frameDurationMs: number) => {
      if (disposed) return;
      const now = performance.now();
      const gap = lastFrameEnd > 0 ? now - lastFrameEnd : 16;
      lastFrameEnd = now;
      slowFrameAvg = slowFrameAvg * 0.75 + Math.max(frameDurationMs, gap) * 0.25;

      if (frameDurationMs > 8 || slowFrameAvg > 28) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = window.requestAnimationFrame(renderFrame);
        }, 42);
      } else {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const renderFrame = (nowMs: number) => {
      const frameStart = performance.now();

      // Smooth animated zoom/pan transition when focusing a country or resetting
      if (flyToViewportRef.current) {
        const cur = viewportRef.current;
        const tgt = flyToViewportRef.current;
        const step = 0.18;
        cur.zoom += (tgt.zoom - cur.zoom) * step;
        cur.panX += (tgt.panX - cur.panX) * step;
        cur.panY += (tgt.panY - cur.panY) * step;
        if (
          Math.abs(tgt.zoom - cur.zoom) < 0.015 &&
          Math.abs(tgt.panX - cur.panX) < 1.2 &&
          Math.abs(tgt.panY - cur.panY) < 1.2
        ) {
          viewportRef.current = { ...tgt };
          flyToViewportRef.current = null;
          setZoomReadout(tgt.zoom);
        }
      }

      const { w, h } = sizeRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const {
        surface: theme,
        selectedId: selId,
        hoveredId: hovId,
        replayActiveId: repId,
        burstEvents: bursts,
        focusedCountry: focusC,
      } = propsRef.current;

      const isCotton = theme === 'cotton';
      const nowSec = nowMs * 0.001;
      const { mapX, mapY, mapW, mapH, zoom } = getMapTransform();

      const staticCache = ensureStaticCartoCache(w, h, dpr, theme, mapX, mapY, mapW, mapH, zoom);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(staticCache, 0, 0);

      ctx.save();
      ctx.scale(dpr, dpr);

      // Clip interior map layers cleanly inside neatline
      ctx.save();
      ctx.beginPath();
      ctx.rect(mapX, mapY, mapW, mapH);
      ctx.clip();

      // Persistent Highlight for Focused Country (5-Year Seismic Archive Mode)
      if (focusC) {
        let fPath = countryPathCacheRef.current.get(focusC.id);
        if (!fPath) {
          fPath = buildCountryPath2D(focusC);
          countryPathCacheRef.current.set(focusC.id, fPath);
        }
        const scale = mapW / WORLD_CANONICAL_W;
        ctx.save();
        ctx.translate(mapX, mapY);
        ctx.scale(scale, scale);
        ctx.fillStyle = isCotton
          ? 'rgba(29, 78, 216, 0.14)'
          : 'rgba(124, 196, 250, 0.24)';
        ctx.fill(fPath);
        ctx.strokeStyle = isCotton ? '#1D4ED8' : '#7CC4FA';
        ctx.lineWidth = Math.max(1.45, 1.85 / Math.sqrt(zoom)) / scale;
        ctx.stroke(fPath);
        ctx.restore();
      }

      // Highlight Hovered Country Polygon in 2D Flat Map mode!
      const activeCountry = hoveredCountryRef.current;
      if (activeCountry) {
        let cPath = countryPathCacheRef.current.get(activeCountry.id);
        if (!cPath) {
          cPath = buildCountryPath2D(activeCountry);
          countryPathCacheRef.current.set(activeCountry.id, cPath);
        }
        const scale = mapW / WORLD_CANONICAL_W;
        ctx.save();
        ctx.translate(mapX, mapY);
        ctx.scale(scale, scale);
        ctx.fillStyle = isCotton
          ? 'rgba(29, 78, 216, 0.13)'
          : 'rgba(124, 196, 250, 0.22)';
        ctx.fill(cPath);
        ctx.strokeStyle = isCotton ? '#1D4ED8' : '#93D5FF';
        ctx.lineWidth = Math.max(1.1, 1.35 / Math.sqrt(zoom)) / scale;
        ctx.stroke(cPath);
        ctx.restore();
      }

      // 4. Live Earthquake Concentric Ink Shockwaves
      const items = projectedEventsRef.current;
      const zoomScaleRadius = Math.pow(zoom, 0.35);
      const denseMode = items.length > 140;
      const countryDenseFocus = Boolean(focusC) && items.length > 35;

      let countryWaveThreshold = 0;
      if (countryDenseFocus) {
        const sortedMags = items.map((it) => it.event.mag).sort((a, b) => b - a);
        countryWaveThreshold = sortedMags[Math.min(13, sortedMags.length - 1)] ?? 5.5;
      }

      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        const { event, nx, ny, phase, params } = item;
        const sx = mapX + nx * mapW;
        const sy = mapY + ny * mapH;

        if (sx < -80 || sx > w + 80 || sy < -80 || sy > h + 80) continue;

        const isSelected = event.id === selId;
        const isHovered = event.id === hovId;
        const isReplayFocus = event.id === repId;
        const burstStart = bursts.get(event.id);
        const burstAge = burstStart !== undefined ? (nowMs - burstStart) * 0.001 : null;
        const hasFreshBurst = burstAge !== null && burstAge >= 0 && burstAge < 3.4;

        const color = getDepthColor(event.depthBand, theme);
        const maxR = params.maxRadius * zoomScaleRadius * (countryDenseFocus ? 0.72 : 1);
        const isTopCountryEvent =
          !countryDenseFocus ||
          event.mag >= countryWaveThreshold ||
          isSelected ||
          isHovered ||
          isReplayFocus;

        const effectiveRings = !isTopCountryEvent
          ? 0
          : isSelected || isHovered || isReplayFocus
            ? Math.max(3, params.ringCount)
            : denseMode && event.mag < 2.5
              ? 1
              : params.ringCount;

        for (let rIdx = 0; rIdx < effectiveRings; rIdx++) {
          const cycle = (nowSec / params.pulsePeriodSec + phase + rIdx / effectiveRings) % 1;
          const eased = 1 - Math.pow(1 - cycle, 1.65);
          const radius = params.coreRadius + eased * maxR;
          const baseAlpha = (1 - cycle) * (event.mag >= 4.5 ? 0.76 : event.mag >= 2.5 ? 0.54 : 0.36);
          const alpha = isSelected || isReplayFocus ? Math.min(0.95, baseAlpha * 1.45) : baseAlpha;

          if (alpha <= 0.03) continue;

          ctx.beginPath();
          ctx.arc(sx, sy, radius, 0, Math.PI * 2);
          ctx.strokeStyle = color;
          const lineW =
            params.strokeWidth * (isSelected || isReplayFocus ? 1.3 : 1) * (1 - cycle * 0.35);

          if (!isCotton && (event.mag >= 4.5 || isSelected || isReplayFocus)) {
            ctx.globalAlpha = alpha * 0.28;
            ctx.lineWidth = lineW + 3.2;
            ctx.stroke();
          }

          ctx.globalAlpha = alpha;
          ctx.lineWidth = lineW;
          ctx.stroke();
        }

        if (hasFreshBurst && burstAge !== null) {
          const p = burstAge / 3.4;
          const burstR = params.coreRadius + (1 - Math.pow(1 - p, 2.4)) * (maxR * 2.15 + 24);
          ctx.beginPath();
          ctx.arc(sx, sy, burstR, 0, Math.PI * 2);
          ctx.strokeStyle = color;
          ctx.globalAlpha = (1 - p) * 0.92;
          ctx.lineWidth = 1.9 * (1 - p * 0.5);
          ctx.stroke();
        }

        ctx.globalAlpha = isSelected || isHovered || isReplayFocus ? 1 : 0.9;
        ctx.beginPath();
        ctx.arc(
          sx,
          sy,
          params.coreRadius * (isSelected || isHovered ? 1.25 : 0.88),
          0,
          Math.PI * 2
        );
        ctx.fillStyle = color;
        ctx.fill();

        if (event.mag >= 4.5 || isSelected) {
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1.1, params.coreRadius * 0.36), 0, Math.PI * 2);
          ctx.fillStyle = isCotton ? '#F3F5F8' : '#06080D';
          ctx.fill();
        }

        if (isSelected || isHovered || isReplayFocus) {
          ctx.globalAlpha = 1;
          const retR = Math.max(14, params.coreRadius + 10);
          const tick = 5;
          ctx.strokeStyle = isSelected
            ? isCotton
              ? '#0B0F17'
              : '#FFFFFF'
            : color;
          ctx.lineWidth = isSelected ? 1.25 : 1;

          ctx.beginPath();
          ctx.moveTo(sx - retR, sy - retR + tick);
          ctx.lineTo(sx - retR, sy - retR);
          ctx.lineTo(sx - retR + tick, sy - retR);
          ctx.moveTo(sx + retR - tick, sy - retR);
          ctx.lineTo(sx + retR, sy - retR);
          ctx.lineTo(sx + retR, sy - retR + tick);
          ctx.moveTo(sx + retR, sy + retR - tick);
          ctx.lineTo(sx + retR, sy + retR);
          ctx.lineTo(sx + retR - tick, sy + retR);
          ctx.moveTo(sx - retR + tick, sy + retR);
          ctx.lineTo(sx - retR, sy + retR);
          ctx.lineTo(sx - retR, sy + retR - tick);
          ctx.stroke();

          const label = `M${event.mag.toFixed(1)}`;
          ctx.font = '600 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(label).width;
          const boxX = sx + retR + 6;
          const boxY = sy - 9;
          if (boxX + tw + 12 < w) {
            ctx.fillStyle = isCotton
              ? 'rgba(246, 248, 251, 0.94)'
              : 'rgba(10, 13, 20, 0.94)';
            ctx.fillRect(boxX, boxY, tw + 10, 17);
            ctx.strokeStyle = isCotton
              ? 'rgba(15, 23, 42, 0.25)'
              : 'rgba(226, 236, 252, 0.28)';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(boxX, boxY, tw + 10, 17);
            ctx.fillStyle = color;
            ctx.textAlign = 'left';
            ctx.fillText(label, boxX + 5, boxY + 12);
          }
        }
      }

      ctx.globalAlpha = 1;
      ctx.restore(); // end neatline clip

      // 5. Architectural Hover Crosshair
      const ptr = pointerRef.current;
      if (ptr.inside && !ptr.dragging) {
        ctx.save();
        ctx.strokeStyle = isCotton
          ? 'rgba(15, 23, 42, 0.16)'
          : 'rgba(226, 236, 252, 0.16)';
        ctx.lineWidth = 0.75;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(ptr.x, 0);
        ctx.lineTo(ptr.x, h);
        ctx.moveTo(0, ptr.y);
        ctx.lineTo(w, ptr.y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = isCotton
          ? 'rgba(15, 23, 42, 0.45)'
          : 'rgba(226, 236, 252, 0.48)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ptr.x - 6, ptr.y);
        ctx.lineTo(ptr.x + 6, ptr.y);
        ctx.moveTo(ptr.x, ptr.y - 6);
        ctx.lineTo(ptr.x, ptr.y + 6);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
      scheduleNext(performance.now() - frameStart);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      ro.disconnect();
    };
  }, [cartoPaths]);

  // Native non-passive wheel zoom listener so preventDefault() never warns in Chromium
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      flyToViewportRef.current = null;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const { base, mapX, mapY, mapW, mapH } = getMapTransform();
      const nx = (mx - mapX) / mapW;
      const ny = (my - mapY) / mapH;

      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const nextZoom = Math.max(1, Math.min(10, viewportRef.current.zoom * factor));

      const cx = base.x + base.w * 0.5;
      const cy = base.y + base.h * 0.5;
      const nextMapW = base.w * nextZoom;
      const nextMapH = base.h * nextZoom;

      const nextPanX =
        nextZoom <= 1.02 ? 0 : mx - nx * nextMapW - (cx - nextMapW * 0.5);
      const nextPanY =
        nextZoom <= 1.02 ? 0 : my - ny * nextMapH - (cy - nextMapH * 0.5);

      viewportRef.current = clampPan(nextZoom, nextPanX, nextPanY);
      setZoomReadout(viewportRef.current.zoom);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    pointerRef.current.dragMoved = false;
    pointerRef.current.startX = e.clientX - rect.left;
    pointerRef.current.startY = e.clientY - rect.top;

    // Only allow dragging the 2D flat map once zoomed in beyond 1x
    if (viewportRef.current.zoom > 1.02) {
      flyToViewportRef.current = null;
      canvas.setPointerCapture(e.pointerId);
      pointerRef.current.dragging = true;
      pointerRef.current.startPanX = viewportRef.current.panX;
      pointerRef.current.startPanY = viewportRef.current.panY;
    } else {
      pointerRef.current.dragging = false;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    pointerRef.current.x = x;
    pointerRef.current.y = y;
    pointerRef.current.inside = true;

    if (pointerRef.current.dragging && viewportRef.current.zoom > 1.02) {
      const dx = x - pointerRef.current.startX;
      const dy = y - pointerRef.current.startY;
      if (Math.hypot(dx, dy) > 4) {
        pointerRef.current.dragMoved = true;
      }
      viewportRef.current = clampPan(
        viewportRef.current.zoom,
        pointerRef.current.startPanX + dx,
        pointerRef.current.startPanY + dy
      );
      setTooltipPos(null);
      return;
    }

    const { mapX, mapY, mapW, mapH } = getMapTransform();
    const nx = (x - mapX) / mapW;
    const ny = (y - mapY) / mapH;
    if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
      const coords = unprojectNormalized(nx, ny);
      setCursorCoords(coords);
      propsRef.current.onCursorCoordsChange?.(coords);

      const country = findCountryAtLonLat(coords.lon, coords.lat);
      if (country?.id !== hoveredCountryRef.current?.id) {
        hoveredCountryRef.current = country;
        setHoveredCountry(country);
      }
      setTooltipPos(country ? { x, y } : null);
    } else {
      setCursorCoords(null);
      propsRef.current.onCursorCoordsChange?.(null);
      if (hoveredCountryRef.current !== null) {
        hoveredCountryRef.current = null;
        setHoveredCountry(null);
      }
      setTooltipPos(null);
    }

    const nearest = findNearestQuake(x, y, 24);
    const nextHoverId = nearest ? nearest.id : null;
    if (nextHoverId !== lastHoveredLocalRef.current) {
      lastHoveredLocalRef.current = nextHoverId;
      propsRef.current.onHoverEvent(nextHoverId);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    const wasMoved = pointerRef.current.dragMoved;
    pointerRef.current.dragging = false;
    pointerRef.current.dragMoved = false;

    if (!wasMoved && canvas) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const nearest = findNearestQuake(x, y, 16);
      if (nearest) {
        propsRef.current.onSelectEvent(nearest);
      } else {
        const { mapX, mapY, mapW, mapH } = getMapTransform();
        const nx = (x - mapX) / mapW;
        const ny = (y - mapY) / mapH;
        if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
          const coords = unprojectNormalized(nx, ny);
          const clickedCountry = findCountryAtLonLat(coords.lon, coords.lat);
          if (clickedCountry) {
            setTooltipPos(null);
            propsRef.current.onSelectCountry(clickedCountry);
          }
        }
      }
    }
  };

  const handlePointerLeave = () => {
    pointerRef.current.inside = false;
    pointerRef.current.dragging = false;
    setCursorCoords(null);
    setTooltipPos(null);
    propsRef.current.onCursorCoordsChange?.(null);
    if (hoveredCountryRef.current !== null) {
      hoveredCountryRef.current = null;
      setHoveredCountry(null);
    }
    if (lastHoveredLocalRef.current !== null) {
      lastHoveredLocalRef.current = null;
      propsRef.current.onHoverEvent(null);
    }
  };

  const handleDoubleClick = () => {
    viewportRef.current = { zoom: 1, panX: 0, panY: 0 };
    setZoomReadout(1);
  };

  const hoveredEvent = hoveredId
    ? events.find((e) => e.id === hoveredId) ?? null
    : null;

  const { w: stageW, h: stageH } = sizeRef.current;

  return (
    <div
      ref={containerRef}
      className="relative flex-1 min-h-0 w-full overflow-hidden select-none"
      data-testid="tectonic-map-stage"
      data-hovered-country={hoveredCountry?.name ?? ''}
    >
      <canvas
        ref={canvasRef}
        data-testid="tectonic-map-canvas"
        data-hovered-country={hoveredCountry?.name ?? ''}
        data-zoom={zoomReadout.toFixed(2)}
        aria-label="Global 2D tectonic earthquake radar map"
        className={`block h-full w-full touch-none ${
          hoveredCountry || hoveredId
            ? 'cursor-pointer'
            : zoomReadout > 1.02
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-crosshair'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onDoubleClick={handleDoubleClick}
      />

      {/* Rich Country Hover Card: Name + Last 5 USGS Earthquakes */}
      {!zenMode && hoveredCountry && tooltipPos && (
        <CountryHoverCard
          country={hoveredCountry}
          cursorCoords={cursorCoords}
          anchorPos={tooltipPos}
          stageWidth={stageW}
          stageHeight={stageH}
          localEvents={events}
          surface={surface}
        />
      )}

      {/* Bottom-Right Cartographic Depth Legend + Live Country / Crosshair Readout */}
      {!zenMode && (
        <div
          className={`pointer-events-none absolute bottom-3.5 z-10 hidden md:flex items-center gap-4 rounded-xl border border-[var(--hairline)] bg-[var(--surface-panel)] px-3.5 py-1.5 text-[11px] backdrop-blur-md transition-[right] duration-200 ${
            ledgerOpen ? 'right-[376px]' : 'right-4'
          }`}
        >
          <div className="flex items-center gap-3 text-[var(--ink-secondary)]">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: getDepthColor('shallow', surface) }}
              />
              <span>Shallow &lt;70km</span>
            </span>
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: getDepthColor('intermediate', surface) }}
              />
              <span>70–300km</span>
            </span>
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: getDepthColor('deep', surface) }}
              />
              <span>Deep &gt;300km</span>
            </span>
          </div>

          <span className="h-3 w-px bg-[var(--hairline-strong)]" aria-hidden="true" />

          <div className="tabular-mono min-w-[215px] text-right text-[11px] text-[var(--ink-primary)] whitespace-nowrap">
            {hoveredEvent ? (
              <span>
                M{hoveredEvent.mag.toFixed(1)} · {hoveredEvent.place.slice(0, 26)}
              </span>
            ) : hoveredCountry ? (
              <span className="text-[var(--accent-ice)] font-medium">
                {hoveredCountry.name}
              </span>
            ) : cursorCoords ? (
              <span>{formatCoordinates(cursorCoords.lat, cursorCoords.lon)}</span>
            ) : (
              <span className="text-[var(--ink-muted)]">
                {zoomReadout > 1.02
                  ? `${zoomReadout.toFixed(1)}× · Drag pan · Dbl-click reset`
                  : 'Scroll zoom in to pan · Hover nation'}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
