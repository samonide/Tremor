import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CountryHoverCard } from '../components/CountryHoverCard';
import {
  findCountryAtLonLat,
  getWorldCartography,
  TECTONIC_PLATE_ARCS,
  type CountryGeometry,
} from '../data/plates';
import type {
  CursorCoords,
  EarthquakeEvent,
  SurfaceTheme,
} from '../types/seismic';
import {
  computeGreatCircleRing,
  computeSubsolarPoint,
  projectSphere,
  shortestLonDelta,
  unprojectSphere,
  wrapLon,
} from '../utils/globeMath';
import {
  computeShockwaveParams,
  formatCoordinates,
  getDepthColor,
} from '../utils/seismicMath';

interface TectonicGlobeProps {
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
  onCameraChange?: (cam: { lon: number; lat: number; zoom: number }) => void;
}

const DEG_TO_RAD = Math.PI / 180;
const DEFAULT_GLOBE_HOME = { lon: 58, lat: 22 };

interface CameraBasis {
  sinCLon: number;
  cosCLon: number;
  sinCLat: number;
  cosCLat: number;
  camX: number;
  camY: number;
  camZ: number;
}

interface PackedRing {
  coords: Float32Array;
  meanX: number;
  meanY: number;
  meanZ: number;
  cullThreshold: number;
}

function makeCameraBasis(centerLonDeg: number, centerLatDeg: number): CameraBasis {
  const cLon = centerLonDeg * DEG_TO_RAD;
  const cLat = centerLatDeg * DEG_TO_RAD;
  const sinCLon = Math.sin(cLon);
  const cosCLon = Math.cos(cLon);
  const sinCLat = Math.sin(cLat);
  const cosCLat = Math.cos(cLat);
  return {
    sinCLon,
    cosCLon,
    sinCLat,
    cosCLat,
    camX: cosCLat * cosCLon,
    camY: sinCLat,
    camZ: cosCLat * sinCLon,
  };
}

/**
 * Packs geographic [lon, lat] rings into contiguous Float32Array [vx, vy, vz, ...]
 * with a bounding hemisphere cull sphere for instant backside rejection.
 */
function packRingToVec3(ring: Array<[number, number] | number[]>): PackedRing {
  const n = ring.length;
  const coords = new Float32Array(n * 3);
  let mx = 0;
  let my = 0;
  let mz = 0;

  for (let i = 0; i < n; i++) {
    const lon = ring[i][0] * DEG_TO_RAD;
    const lat = ring[i][1] * DEG_TO_RAD;
    const cosLat = Math.cos(lat);
    const vx = cosLat * Math.cos(lon);
    const vy = Math.sin(lat);
    const vz = cosLat * Math.sin(lon);
    coords[i * 3] = vx;
    coords[i * 3 + 1] = vy;
    coords[i * 3 + 2] = vz;
    mx += vx;
    my += vy;
    mz += vz;
  }

  const mLen = Math.hypot(mx, my, mz) || 1;
  mx /= mLen;
  my /= mLen;
  mz /= mLen;

  let minDot = 1;
  for (let i = 0; i < n; i++) {
    const d = coords[i * 3] * mx + coords[i * 3 + 1] * my + coords[i * 3 + 2] * mz;
    if (d < minDot) minDot = d;
  }
  // Maximum sine of angular radius around centroid -> safe culling threshold
  const sinRadius = Math.sqrt(Math.max(0, 1 - Math.max(-1, minDot) * Math.max(-1, minDot)));
  const cullThreshold = minDot < 0 ? -1.1 : -sinRadius - 0.04;

  return { coords, meanX: mx, meanY: my, meanZ: mz, cullThreshold };
}

function tracePackedClosedPolygon(
  ctx: CanvasRenderingContext2D,
  ring: PackedRing,
  basis: CameraBasis,
  cx: number,
  cy: number,
  radius: number
): boolean {
  // Fast backside hemisphere rejection
  const centerDot = ring.meanX * basis.camX + ring.meanY * basis.camY + ring.meanZ * basis.camZ;
  if (centerDot < ring.cullThreshold) return false;

  const { sinCLon, cosCLon, sinCLat, cosCLat } = basis;
  const coords = ring.coords;
  const count = coords.length / 3;

  // Quick check: at least one vertex on front hemisphere
  let anyFront = false;
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    const rz0 = coords[o] * cosCLon + coords[o + 2] * sinCLon;
    const rz = sinCLat * coords[o + 1] + cosCLat * rz0;
    if (rz > 0.002) {
      anyFront = true;
      break;
    }
  }
  if (!anyFront) return false;

  // Smoothly clamp back-hemisphere vertices onto the circular limb so polygons never form intersecting chords
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    const vx = coords[o];
    const vy = coords[o + 1];
    const vz = coords[o + 2];

    const rx = vz * cosCLon - vx * sinCLon;
    const rz0 = vx * cosCLon + vz * sinCLon;
    const ry = cosCLat * vy - sinCLat * rz0;
    const rz = sinCLat * vy + cosCLat * rz0;

    let sx: number;
    let sy: number;
    if (rz >= 0) {
      sx = cx + rx * radius;
      sy = cy - ry * radius;
    } else {
      const len = Math.hypot(rx, ry) || 1;
      sx = cx + (rx / len) * radius;
      sy = cy - (ry / len) * radius;
    }
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
  return true;
}

function tracePackedPolyline(
  ctx: CanvasRenderingContext2D,
  ring: PackedRing,
  basis: CameraBasis,
  cx: number,
  cy: number,
  radius: number
): void {
  const centerDot = ring.meanX * basis.camX + ring.meanY * basis.camY + ring.meanZ * basis.camZ;
  if (centerDot < ring.cullThreshold) return;

  const { sinCLon, cosCLon, sinCLat, cosCLat } = basis;
  const coords = ring.coords;
  const count = coords.length / 3;
  let penDown = false;

  for (let i = 0; i < count; i++) {
    const o = i * 3;
    const vx = coords[o];
    const vy = coords[o + 1];
    const vz = coords[o + 2];

    const rx = vz * cosCLon - vx * sinCLon;
    const rz0 = vx * cosCLon + vz * sinCLon;
    const ry = cosCLat * vy - sinCLat * rz0;
    const rz = sinCLat * vy + cosCLat * rz0;

    if (rz > 0) {
      const sx = cx + rx * radius;
      const sy = cy - ry * radius;
      if (!penDown) {
        ctx.moveTo(sx, sy);
        penDown = true;
      } else {
        ctx.lineTo(sx, sy);
      }
    } else {
      penDown = false;
    }
  }
}

function traceGeoRing(
  ctx: CanvasRenderingContext2D,
  ring: Array<[number, number] | number[]>,
  centerLon: number,
  centerLat: number,
  cx: number,
  cy: number,
  radius: number
): void {
  let penDown = false;
  for (let i = 0; i < ring.length; i++) {
    const p = projectSphere(ring[i][0], ring[i][1], centerLon, centerLat);
    if (p.z > 0) {
      const sx = cx + p.x * radius;
      const sy = cy - p.y * radius;
      if (!penDown) {
        ctx.moveTo(sx, sy);
        penDown = true;
      } else {
        ctx.lineTo(sx, sy);
      }
    } else {
      penDown = false;
    }
  }
}

function hashStringToUnit(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export const TectonicGlobe: React.FC<TectonicGlobeProps> = ({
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
  onCameraChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backdropCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    w: number;
    h: number;
    theme: SurfaceTheme;
  } | null>(null);

  const sizeRef = useRef<{ w: number; h: number }>({ w: 1440, h: 640 });
  // Start centered over Eurasia, Africa, Middle East & Indo-Pacific (maximum landmass framing)
  const camRef = useRef<{
    lon: number;
    lat: number;
    zoom: number;
    targetZoom: number;
    velLon: number;
    velLat: number;
    flyTo: { lon: number; lat: number } | null;
  }>({
    lon: DEFAULT_GLOBE_HOME.lon,
    lat: DEFAULT_GLOBE_HOME.lat,
    zoom: 1,
    targetZoom: 1,
    velLon: 0,
    velLat: 0,
    flyTo: null,
  });

  const pointerRef = useRef<{
    x: number;
    y: number;
    inside: boolean;
    dragging: boolean;
    dragMoved: boolean;
    lastX: number;
    lastY: number;
    startX: number;
    startY: number;
  }>({
    x: 0,
    y: 0,
    inside: false,
    dragging: false,
    dragMoved: false,
    lastX: 0,
    lastY: 0,
    startX: 0,
    startY: 0,
  });

  const [hoveredCountry, setHoveredCountry] = useState<CountryGeometry | null>(null);
  const [cursorCoords, setCursorCoords] = useState<CursorCoords | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const hoveredCountryRef = useRef<CountryGeometry | null>(null);
  const hoveredCountryPackedRef = useRef<PackedRing[] | null>(null);
  const lastHoveredQuakeRef = useRef<string | null>(null);

  // Pre-pack world coastlines, country borders, graticules, and tectonic arcs into unit-sphere Float32Arrays ONCE
  const packedGeo = useMemo(() => {
    const carto = getWorldCartography();
    const landRings: PackedRing[] = [];
    for (const poly of carto.landPolygons) {
      for (const ring of poly) {
        if (ring.length >= 3) landRings.push(packRingToVec3(ring));
      }
    }
    const borderLines: PackedRing[] = [];
    for (const line of carto.countryBorders) {
      if (line.length >= 2) borderLines.push(packRingToVec3(line));
    }
    const plateArcs: PackedRing[] = TECTONIC_PLATE_ARCS.map((arc) =>
      packRingToVec3(arc.points)
    );
    const graticuleLines: PackedRing[] = [];
    for (let lon = -180; lon < 180; lon += 30) {
      const pts: Array<[number, number]> = [];
      for (let lat = -84; lat <= 84; lat += 6) pts.push([lon, lat]);
      graticuleLines.push(packRingToVec3(pts));
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      if (lat === 0) continue;
      const pts: Array<[number, number]> = [];
      for (let lon = -180; lon <= 180; lon += 6) pts.push([lon, lat]);
      graticuleLines.push(packRingToVec3(pts));
    }
    const eqPts: Array<[number, number]> = [];
    for (let lon = -180; lon <= 180; lon += 4) eqPts.push([lon, 0]);
    const equator = packRingToVec3(eqPts);

    return { landRings, borderLines, plateArcs, graticuleLines, equator };
  }, []);

  const eventMetaRef = useRef<
    Array<{
      event: EarthquakeEvent;
      phase: number;
      params: ReturnType<typeof computeShockwaveParams>;
      vx: number;
      vy: number;
      vz: number;
    }>
  >([]);

  useEffect(() => {
    eventMetaRef.current = events.map((event) => {
      const lonR = event.lon * DEG_TO_RAD;
      const latR = event.lat * DEG_TO_RAD;
      const cosLat = Math.cos(latR);
      return {
        event,
        phase: hashStringToUnit(event.id),
        params: computeShockwaveParams(event.mag),
        vx: cosLat * Math.cos(lonR),
        vy: Math.sin(latR),
        vz: cosLat * Math.sin(lonR),
      };
    });
  }, [events]);

  const focusedCountryPackedRef = useRef<PackedRing[] | null>(null);

  useEffect(() => {
    if (focusedCountry) {
      const rings: PackedRing[] = [];
      for (const poly of focusedCountry.polygons) {
        for (const ring of poly) {
          if (ring.length >= 3) rings.push(packRingToVec3(ring));
        }
      }
      focusedCountryPackedRef.current = rings;
    } else {
      focusedCountryPackedRef.current = null;
    }
  }, [focusedCountry]);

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
    onCameraChange,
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
    onCameraChange,
  };

  useEffect(() => {
    if (!focusTarget) return;
    camRef.current.flyTo = {
      lon: focusTarget.lon,
      lat: Math.max(-68, Math.min(68, focusTarget.lat)),
    };
    if (typeof focusTarget.zoom === 'number') {
      camRef.current.targetZoom = Math.max(0.75, Math.min(3.5, focusTarget.zoom));
    }
    camRef.current.velLon = 0;
    camRef.current.velLat = 0;
  }, [focusTarget]);

  useEffect(() => {
    if (resetSignal > 0) {
      camRef.current.flyTo = { ...DEFAULT_GLOBE_HOME };
      camRef.current.targetZoom = 1;
      camRef.current.velLon = 0;
      camRef.current.velLat = 0;
    }
  }, [resetSignal]);

  const getGlobeGeometry = () => {
    const { w, h } = sizeRef.current;
    const isCompact = w < 768;
    const baseR = Math.min(w * (isCompact ? 0.43 : 0.36), h * 0.42);
    const radius = Math.max(82, baseR * camRef.current.zoom);
    const cx = w * 0.5;
    const cy = h * 0.5;
    return { cx, cy, radius };
  };

  const findNearestQuakeOnGlobe = (screenX: number, screenY: number, maxDist = 26): EarthquakeEvent | null => {
    const { cx, cy, radius } = getGlobeGeometry();
    const basis = makeCameraBasis(camRef.current.lon, camRef.current.lat);
    let best: EarthquakeEvent | null = null;
    let bestScore = Infinity;

    for (const item of eventMetaRef.current) {
      const rx = item.vz * basis.cosCLon - item.vx * basis.sinCLon;
      const rz0 = item.vx * basis.cosCLon + item.vz * basis.sinCLon;
      const ry = basis.cosCLat * item.vy - basis.sinCLat * rz0;
      const rz = basis.sinCLat * item.vy + basis.cosCLat * rz0;
      if (rz < 0.05) continue;
      const sx = cx + rx * radius;
      const sy = cy - ry * radius;
      const dist = Math.hypot(sx - screenX, sy - screenY);
      if (dist <= maxDist) {
        const score = dist - item.event.mag * 1.25;
        if (score < bestScore) {
          bestScore = score;
          best = item.event;
        }
      }
    }
    return best;
  };

  // Smooth 3D orthographic render loop with adaptive compositor breathing room
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const rebuildBackdropCache = (w: number, h: number, theme: SurfaceTheme) => {
      const off = document.createElement('canvas');
      off.width = Math.max(1, w);
      off.height = Math.max(1, h);
      const bctx = off.getContext('2d');
      if (!bctx) return null;

      const isDark = theme === 'obsidian';
      const cx = w * 0.5;
      const cy = h * 0.52;
      if (isDark) {
        const bgGrad = bctx.createRadialGradient(
          cx,
          cy,
          Math.min(w, h) * 0.12,
          cx,
          cy,
          Math.max(w, h) * 0.85
        );
        bgGrad.addColorStop(0, '#0C1322');
        bgGrad.addColorStop(0.55, '#070A11');
        bgGrad.addColorStop(1, '#04060A');
        bctx.fillStyle = bgGrad;
        bctx.fillRect(0, 0, w, h);

        let seed = 918273;
        const rand = () => {
          seed = (seed * 16807) % 2147483647;
          return (seed - 1) / 2147483646;
        };
        for (let i = 0; i < 140; i++) {
          const sx = rand() * w;
          const sy = rand() * h;
          const r = 0.55 + rand() * 1.1;
          const a = 0.14 + rand() * 0.42;
          bctx.fillStyle = `rgba(220, 236, 255, ${a.toFixed(3)})`;
          bctx.beginPath();
          bctx.arc(sx, sy, r, 0, Math.PI * 2);
          bctx.fill();
        }
      } else {
        const bgGrad = bctx.createRadialGradient(
          cx,
          cy,
          Math.min(w, h) * 0.18,
          cx,
          cy,
          Math.max(w, h) * 0.85
        );
        bgGrad.addColorStop(0, '#F7F9FC');
        bgGrad.addColorStop(1, '#E6EBF2');
        bctx.fillStyle = bgGrad;
        bctx.fillRect(0, 0, w, h);
      }

      return { canvas: off, w, h, theme };
    };

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      sizeRef.current = { w, h };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      backdropCacheRef.current = null;
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let lastTs = performance.now();
    let lastFrameEnd = 0;
    let slowFrameAvg = 16;

    const scheduleNext = (frameDurationMs: number) => {
      if (disposed) return;
      const now = performance.now();
      const gap = lastFrameEnd > 0 ? now - lastFrameEnd : 16;
      lastFrameEnd = now;
      slowFrameAvg = slowFrameAvg * 0.72 + Math.max(frameDurationMs, gap) * 0.28;

      const interacting =
        pointerRef.current.dragging ||
        camRef.current.flyTo !== null ||
        Math.abs(camRef.current.zoom - camRef.current.targetZoom) > 0.004 ||
        Math.abs(camRef.current.velLon) > 0.05;

      if (!interacting && (frameDurationMs > 6 || slowFrameAvg > 24)) {
        // Yield cleanly to compositor on software/battery GPUs while keeping smooth orbital cadence
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = window.requestAnimationFrame(renderFrame);
        }, 48);
      } else if (frameDurationMs > 12 || slowFrameAvg > 32) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = window.requestAnimationFrame(renderFrame);
        }, 28);
      } else {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const renderFrame = (nowMs: number) => {
      const frameStart = performance.now();
      const dtSec = Math.min(0.06, Math.max(0.001, (nowMs - lastTs) * 0.001));
      lastTs = nowMs;

      const cam = camRef.current;
      const ptr = pointerRef.current;

      if (Math.abs(cam.targetZoom - cam.zoom) < 0.004) {
        cam.zoom = cam.targetZoom;
      } else {
        cam.zoom += (cam.targetZoom - cam.zoom) * Math.min(1, dtSec * 10);
      }

      if (cam.flyTo) {
        const dLon = shortestLonDelta(cam.lon, cam.flyTo.lon);
        const dLat = cam.flyTo.lat - cam.lat;
        const step = Math.min(1, dtSec * 6.5);
        cam.lon = wrapLon(cam.lon + dLon * step);
        cam.lat += dLat * step;
        if (Math.abs(dLon) < 0.25 && Math.abs(dLat) < 0.25) {
          cam.lon = wrapLon(cam.flyTo.lon);
          cam.lat = cam.flyTo.lat;
          cam.flyTo = null;
        }
      } else if (!ptr.dragging) {
        if (Math.abs(cam.velLon) > 0.02 || Math.abs(cam.velLat) > 0.02) {
          cam.lon = wrapLon(cam.lon + cam.velLon * dtSec * 60);
          cam.lat = Math.max(-76, Math.min(76, cam.lat + cam.velLat * dtSec * 60));
          const decay = Math.pow(0.91, dtSec * 60);
          cam.velLon *= decay;
          cam.velLat *= decay;
        } else if (!ptr.inside && !propsRef.current.selectedId && !propsRef.current.focusedCountry) {
          cam.lon = wrapLon(cam.lon + dtSec * 2.8);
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
      } = propsRef.current;
      const isDark = theme === 'obsidian';
      const nowSec = nowMs * 0.001;
      const { cx, cy, radius } = getGlobeGeometry();
      const basis = makeCameraBasis(cam.lon, cam.lat);

      let cache = backdropCacheRef.current;
      if (!cache || cache.w !== w || cache.h !== h || cache.theme !== theme) {
        cache = rebuildBackdropCache(w, h, theme);
        backdropCacheRef.current = cache;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      if (cache) {
        ctx.drawImage(cache.canvas, 0, 0, w, h);
      } else {
        ctx.fillStyle = isDark ? '#06080D' : '#F3F5F8';
        ctx.fillRect(0, 0, w, h);
      }

      // 2. Outer Orbital Azimuth Ring & Precision Degree Ticks
      const orbitR = radius + 16;
      ctx.strokeStyle = isDark ? 'rgba(148, 180, 224, 0.18)' : 'rgba(15, 23, 42, 0.14)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(cx, cy, orbitR, 0, Math.PI * 2);
      ctx.stroke();

      const rotOffsetRad = (-cam.lon * Math.PI) / 180;
      ctx.beginPath();
      for (let deg = 0; deg < 360; deg += 5) {
        const a = (deg * Math.PI) / 180 + rotOffsetRad;
        const isMajor = deg % 30 === 0;
        const outer = orbitR + (isMajor ? 6 : 2.5);
        ctx.moveTo(cx + Math.cos(a) * orbitR, cy + Math.sin(a) * orbitR);
        ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      }
      ctx.strokeStyle = isDark ? 'rgba(186, 210, 245, 0.24)' : 'rgba(15, 23, 42, 0.20)';
      ctx.lineWidth = 0.75;
      ctx.stroke();

      // Atmospheric Fresnel outer ring glow (lightweight concentric strokes instead of expensive giant radial fill)
      if (isDark) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(88, 178, 255, 0.20)';
        ctx.lineWidth = 7;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, radius + 9, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56, 139, 253, 0.08)';
        ctx.lineWidth = 10;
        ctx.stroke();
      }

      // 3. Clipped 3D Earth Sphere Interior
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // Real-time UTC subsolar ocean shading
      const sun = computeSubsolarPoint(Date.now());
      const sunProj = projectSphere(sun.lon, sun.lat, cam.lon, cam.lat);
      const lightX = cx + sunProj.x * radius * 0.62;
      const lightY = cy - sunProj.y * radius * 0.62;

      const oceanGrad = ctx.createRadialGradient(lightX, lightY, radius * 0.08, cx, cy, radius * 1.12);
      if (isDark) {
        oceanGrad.addColorStop(0, '#142238');
        oceanGrad.addColorStop(0.56, '#0B1220');
        oceanGrad.addColorStop(1, '#06080E');
      } else {
        oceanGrad.addColorStop(0, '#FFFFFF');
        oceanGrad.addColorStop(0.65, '#EDF1F7');
        oceanGrad.addColorStop(1, '#DCE3EE');
      }
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // 4. 3D Spherical Graticules
      ctx.beginPath();
      for (let i = 0; i < packedGeo.graticuleLines.length; i++) {
        tracePackedPolyline(ctx, packedGeo.graticuleLines[i], basis, cx, cy, radius);
      }
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = isDark ? 'rgba(180, 206, 244, 0.10)' : 'rgba(15, 23, 42, 0.08)';
      ctx.stroke();

      ctx.beginPath();
      tracePackedPolyline(ctx, packedGeo.equator, basis, cx, cy, radius);
      ctx.strokeStyle = isDark ? 'rgba(180, 206, 244, 0.22)' : 'rgba(15, 23, 42, 0.16)';
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // 5. Landmasses & Coastlines (clean limb-clamped polygons, zero self-intersecting chords)
      ctx.beginPath();
      for (let i = 0; i < packedGeo.landRings.length; i++) {
        tracePackedClosedPolygon(ctx, packedGeo.landRings[i], basis, cx, cy, radius);
      }
      ctx.fillStyle = isDark ? 'rgba(218, 232, 252, 0.105)' : 'rgba(15, 23, 42, 0.068)';
      ctx.fill();
      ctx.strokeStyle = isDark ? 'rgba(232, 242, 255, 0.56)' : 'rgba(15, 23, 42, 0.48)';
      ctx.lineWidth = 0.95;
      ctx.stroke();

      // Internal country borders (crisp cartographic hairlines)
      ctx.beginPath();
      for (let i = 0; i < packedGeo.borderLines.length; i++) {
        tracePackedPolyline(ctx, packedGeo.borderLines[i], basis, cx, cy, radius);
      }
      ctx.strokeStyle = isDark ? 'rgba(196, 218, 250, 0.34)' : 'rgba(15, 23, 42, 0.26)';
      ctx.lineWidth = 0.72;
      ctx.stroke();

      // Persistent Highlight for Focused Country (5-Year Seismic Archive Mode)
      const focusedRings = focusedCountryPackedRef.current;
      if (focusedRings && focusedRings.length > 0) {
        ctx.beginPath();
        for (let i = 0; i < focusedRings.length; i++) {
          tracePackedClosedPolygon(ctx, focusedRings[i], basis, cx, cy, radius);
        }
        ctx.fillStyle = isDark ? 'rgba(124, 196, 250, 0.24)' : 'rgba(29, 78, 216, 0.14)';
        ctx.fill();
        ctx.strokeStyle = isDark ? '#7CC4FA' : '#1D4ED8';
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }

      // Highlight Hovered Country Polygon on 3D Globe!
      const hoveredRings = hoveredCountryPackedRef.current;
      if (hoveredRings && hoveredRings.length > 0) {
        ctx.beginPath();
        for (let i = 0; i < hoveredRings.length; i++) {
          tracePackedClosedPolygon(ctx, hoveredRings[i], basis, cx, cy, radius);
        }
        ctx.fillStyle = isDark ? 'rgba(124, 196, 250, 0.28)' : 'rgba(29, 78, 216, 0.15)';
        ctx.fill();
        ctx.strokeStyle = isDark ? '#93D5FF' : '#1D4ED8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // 6. Tectonic Plate Boundary Arcs
      ctx.beginPath();
      for (let i = 0; i < packedGeo.plateArcs.length; i++) {
        tracePackedPolyline(ctx, packedGeo.plateArcs[i], basis, cx, cy, radius);
      }
      ctx.strokeStyle = isDark ? 'rgba(255, 130, 86, 0.36)' : 'rgba(184, 80, 42, 0.30)';
      ctx.lineWidth = 1.0;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // 7. 3D Geodesic Shockwaves & Foreshortened Surface Ripples
      const items = eventMetaRef.current;
      const denseMode = items.length > 100;
      const countryDenseFocus = Boolean(propsRef.current.focusedCountry) && items.length > 35;

      // In dense 5-year country archive mode, reserve animated concentric shockwaves for top 12 strongest + selected/hovered
      let countryWaveThreshold = 0;
      if (countryDenseFocus) {
        const sortedMags = items.map((it) => it.event.mag).sort((a, b) => b - a);
        countryWaveThreshold = sortedMags[Math.min(11, sortedMags.length - 1)] ?? 5.5;
      }

      const spikes: Array<{
        sx: number;
        sy: number;
        ex: number;
        ey: number;
        color: string;
        mag: number;
        isSelected: boolean;
        isHovered: boolean;
        isReplayFocus: boolean;
        coreR: number;
      }> = [];

      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        const { event, phase, params, vx, vy, vz } = item;

        const rx = vz * basis.cosCLon - vx * basis.sinCLon;
        const rz0 = vx * basis.cosCLon + vz * basis.sinCLon;
        const ry = basis.cosCLat * vy - basis.sinCLat * rz0;
        const rz = basis.sinCLat * vy + basis.cosCLat * rz0;
        if (rz < 0.02) continue;

        const sx = cx + rx * radius;
        const sy = cy - ry * radius;
        const isSelected = event.id === selId;
        const isHovered = event.id === hovId;
        const isReplayFocus = event.id === repId;
        const burstStart = bursts.get(event.id);
        const burstAge = burstStart !== undefined ? (nowMs - burstStart) * 0.001 : null;
        const hasFreshBurst = burstAge !== null && burstAge >= 0 && burstAge < 3.6;

        const color = getDepthColor(event.depthBand, theme);
        const isTopCountryEvent = !countryDenseFocus || event.mag >= countryWaveThreshold || isSelected || isHovered || isReplayFocus;
        const isMajor = (event.mag >= 3.8 && isTopCountryEvent) || isSelected || isHovered || isReplayFocus;
        const effectiveRings = !isTopCountryEvent
          ? 0
          : isMajor
            ? Math.max(isSelected || isReplayFocus ? 3 : 2, params.ringCount)
            : denseMode && event.mag < 2.5
              ? 1
              : Math.min(2, params.ringCount);

        const maxAngularRad =
          (params.maxRadius / (countryDenseFocus ? 380 : 280)) * (1 / Math.pow(cam.zoom, 0.35));
        const radialAngle = Math.atan2(-ry, rx);

        for (let rIdx = 0; rIdx < effectiveRings; rIdx++) {
          const cycle = (nowSec / params.pulsePeriodSec + phase + rIdx / effectiveRings) % 1;
          const eased = 1 - Math.pow(1 - cycle, 1.65);
          const baseAlpha =
            (1 - cycle) * (event.mag >= 4.5 ? 0.78 : event.mag >= 2.5 ? 0.54 : 0.34);
          const alpha =
            (isSelected || isReplayFocus ? Math.min(0.96, baseAlpha * 1.45) : baseAlpha) *
            Math.min(1, rz * 2.2);

          if (alpha <= 0.03) continue;

          ctx.beginPath();
          if (isMajor) {
            const angularR = 0.006 + eased * maxAngularRad;
            const ringPts = computeGreatCircleRing(event.lon, event.lat, angularR, 20);
            traceGeoRing(ctx, ringPts, cam.lon, cam.lat, cx, cy, radius);
          } else {
            const rPx = (0.006 + eased * maxAngularRad) * radius;
            ctx.ellipse(sx, sy, Math.max(0.8, rPx * rz), rPx, radialAngle, 0, Math.PI * 2);
          }

          ctx.strokeStyle = color;
          const lw = params.strokeWidth * (isSelected || isReplayFocus ? 1.35 : 1) * (1 - cycle * 0.3);

          if (isDark && (event.mag >= 4.5 || isSelected || isReplayFocus)) {
            ctx.globalAlpha = alpha * 0.22;
            ctx.lineWidth = lw + 2.6;
            ctx.stroke();
          }

          ctx.globalAlpha = alpha;
          ctx.lineWidth = lw;
          ctx.stroke();
        }

        if (hasFreshBurst && burstAge !== null) {
          const p = burstAge / 3.6;
          const burstAngular = 0.012 + (1 - Math.pow(1 - p, 2.3)) * (maxAngularRad * 2.2 + 0.12);
          const burstRing = computeGreatCircleRing(event.lon, event.lat, burstAngular, 24);
          ctx.beginPath();
          traceGeoRing(ctx, burstRing, cam.lon, cam.lat, cx, cy, radius);
          ctx.strokeStyle = color;
          ctx.globalAlpha = (1 - p) * 0.95;
          ctx.lineWidth = 2.0 * (1 - p * 0.45);
          ctx.stroke();
        }

        ctx.globalAlpha = isSelected || isHovered || isReplayFocus ? 1 : countryDenseFocus && !isTopCountryEvent ? 0.72 : 0.92;
        ctx.beginPath();
        ctx.arc(
          sx,
          sy,
          params.coreRadius *
            (isSelected ? 1.25 : countryDenseFocus && !isTopCountryEvent ? 0.58 : 0.85),
          0,
          Math.PI * 2
        );
        ctx.fillStyle = color;
        ctx.fill();

        if ((event.mag >= 3.0 && isTopCountryEvent) || isSelected || isHovered || isReplayFocus) {
          const spikeLen =
            (Math.pow(Math.max(0, event.mag - 2.2), 1.45) * (countryDenseFocus ? 4.8 : 6.5) +
              (isSelected ? 14 : 5)) *
            Math.sqrt(cam.zoom);
          const ex = cx + rx * (radius + spikeLen);
          const ey = cy - ry * (radius + spikeLen);
          spikes.push({
            sx,
            sy,
            ex,
            ey,
            color,
            mag: event.mag,
            isSelected,
            isHovered,
            isReplayFocus,
            coreR: params.coreRadius,
          });
        }
      }

      ctx.globalAlpha = 1;
      ctx.restore(); // end sphere clip

      // Crisp inner-edge Fresnel highlight & sphere limb outline
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? 'rgba(147, 213, 255, 0.34)' : 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? 'rgba(196, 224, 255, 0.50)' : 'rgba(15, 23, 42, 0.36)';
      ctx.lineWidth = 1.0;
      ctx.stroke();

      // 8. 3D Radial Magnitude Spikes & Selected Reticles
      for (let i = 0; i < spikes.length; i++) {
        const sp = spikes[i];
        ctx.beginPath();
        ctx.moveTo(sp.sx, sp.sy);
        ctx.lineTo(sp.ex, sp.ey);
        ctx.strokeStyle = sp.color;
        ctx.globalAlpha = sp.isSelected || sp.isReplayFocus ? 0.96 : 0.78;
        ctx.lineWidth = sp.isSelected ? 2.1 : sp.mag >= 4.5 ? 1.55 : 1.05;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(sp.ex, sp.ey, sp.isSelected ? 3.2 : sp.mag >= 4.5 ? 2.2 : 1.5, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? '#FFFFFF' : sp.color;
        ctx.globalAlpha = sp.isSelected ? 1 : 0.92;
        ctx.fill();

        if (sp.isSelected || sp.isHovered || sp.isReplayFocus) {
          ctx.globalAlpha = 1;
          const retR = Math.max(14, sp.coreR + 10);
          const tick = 5;
          ctx.strokeStyle = sp.isSelected
            ? isDark
              ? '#FFFFFF'
              : '#0B0F17'
            : sp.color;
          ctx.lineWidth = sp.isSelected ? 1.35 : 1;
          ctx.beginPath();
          ctx.moveTo(sp.sx - retR, sp.sy - retR + tick);
          ctx.lineTo(sp.sx - retR, sp.sy - retR);
          ctx.lineTo(sp.sx - retR + tick, sp.sy - retR);
          ctx.moveTo(sp.sx + retR - tick, sp.sy - retR);
          ctx.lineTo(sp.sx + retR, sp.sy - retR);
          ctx.lineTo(sp.sx + retR, sp.sy - retR + tick);
          ctx.moveTo(sp.sx + retR, sp.sy + retR - tick);
          ctx.lineTo(sp.sx + retR, sp.sy + retR);
          ctx.lineTo(sp.sx + retR - tick, sp.sy + retR);
          ctx.moveTo(sp.sx - retR + tick, sp.sy + retR);
          ctx.lineTo(sp.sx - retR, sp.sy + retR);
          ctx.lineTo(sp.sx - retR, sp.sy + retR - tick);
          ctx.stroke();

          const label = `M${sp.mag.toFixed(1)}`;
          ctx.font = '600 10.5px "JetBrains Mono", monospace';
          const tw = ctx.measureText(label).width;
          const bx = sp.ex + 7;
          const by = sp.ey - 9;
          if (bx + tw + 12 < w) {
            ctx.fillStyle = isDark ? 'rgba(10, 13, 20, 0.94)' : 'rgba(246, 248, 251, 0.94)';
            ctx.fillRect(bx, by, tw + 10, 18);
            ctx.strokeStyle = isDark ? 'rgba(226, 236, 252, 0.28)' : 'rgba(15, 23, 42, 0.24)';
            ctx.lineWidth = 0.85;
            ctx.strokeRect(bx, by, tw + 10, 18);
            ctx.fillStyle = sp.color;
            ctx.textAlign = 'left';
            ctx.fillText(label, bx + 5, by + 12.5);
          }
        }
      }

      ctx.globalAlpha = 1;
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
  }, [packedGeo]);

  const setHoveredCountrySynced = (country: CountryGeometry | null) => {
    if (country?.id === hoveredCountryRef.current?.id) return;
    hoveredCountryRef.current = country;
    if (country) {
      const rings: PackedRing[] = [];
      for (const poly of country.polygons) {
        for (const ring of poly) {
          if (ring.length >= 3) rings.push(packRingToVec3(ring));
        }
      }
      hoveredCountryPackedRef.current = rings;
    } else {
      hoveredCountryPackedRef.current = null;
    }
    setHoveredCountry(country);
  };

  // Native non-passive wheel zoom listener so preventDefault() never warns in Chromium
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      camRef.current.targetZoom = Math.max(0.75, Math.min(3.5, camRef.current.targetZoom * factor));
      propsRef.current.onCameraChange?.({
        lon: camRef.current.lon,
        lat: camRef.current.lat,
        zoom: camRef.current.targetZoom,
      });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    camRef.current.flyTo = null;
    camRef.current.velLon = 0;
    camRef.current.velLat = 0;
    pointerRef.current.dragging = true;
    pointerRef.current.dragMoved = false;
    pointerRef.current.startX = x;
    pointerRef.current.startY = y;
    pointerRef.current.lastX = x;
    pointerRef.current.lastY = y;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const ptr = pointerRef.current;
    ptr.x = x;
    ptr.y = y;
    ptr.inside = true;

    if (ptr.dragging) {
      const dx = x - ptr.lastX;
      const dy = y - ptr.lastY;
      ptr.lastX = x;
      ptr.lastY = y;
      if (Math.hypot(x - ptr.startX, y - ptr.startY) > 4) {
        ptr.dragMoved = true;
      }

      const sensitivity = 0.28 / Math.sqrt(camRef.current.zoom);
      const dLon = -dx * sensitivity;
      const dLat = dy * sensitivity;
      camRef.current.lon = wrapLon(camRef.current.lon + dLon);
      camRef.current.lat = Math.max(-76, Math.min(76, camRef.current.lat + dLat));
      camRef.current.velLon = dLon * 0.55;
      camRef.current.velLat = dLat * 0.55;
      setTooltipPos(null);
      return;
    }

    const { cx, cy, radius } = getGlobeGeometry();
    const nx = (x - cx) / radius;
    const ny = (cy - y) / radius;
    const geo = unprojectSphere(nx, ny, camRef.current.lon, camRef.current.lat);

    if (geo) {
      setCursorCoords(geo);
      const country = findCountryAtLonLat(geo.lon, geo.lat);
      setHoveredCountrySynced(country);
      setTooltipPos(country ? { x, y } : null);
    } else {
      setCursorCoords(null);
      setHoveredCountrySynced(null);
      setTooltipPos(null);
    }

    const nearest = findNearestQuakeOnGlobe(x, y, 24);
    const nextHoverId = nearest ? nearest.id : null;
    if (nextHoverId !== lastHoveredQuakeRef.current) {
      lastHoveredQuakeRef.current = nextHoverId;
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

    propsRef.current.onCameraChange?.({
      lon: camRef.current.lon,
      lat: camRef.current.lat,
      zoom: camRef.current.targetZoom,
    });

    if (!wasMoved && canvas) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const nearest = findNearestQuakeOnGlobe(x, y, 16);
      if (nearest) {
        propsRef.current.onSelectEvent(nearest);
      } else {
        const { cx, cy, radius } = getGlobeGeometry();
        const nx = (x - cx) / radius;
        const ny = (cy - y) / radius;
        const geo = unprojectSphere(nx, ny, camRef.current.lon, camRef.current.lat);
        if (geo) {
          const clickedCountry = findCountryAtLonLat(geo.lon, geo.lat);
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
    setHoveredCountrySynced(null);
    if (lastHoveredQuakeRef.current !== null) {
      lastHoveredQuakeRef.current = null;
      propsRef.current.onHoverEvent(null);
    }
  };

  const resetGlobeView = () => {
    camRef.current.flyTo = { ...DEFAULT_GLOBE_HOME };
    camRef.current.targetZoom = 1;
    camRef.current.velLon = 0;
    camRef.current.velLat = 0;
    propsRef.current.onCameraChange?.({
      lon: DEFAULT_GLOBE_HOME.lon,
      lat: DEFAULT_GLOBE_HOME.lat,
      zoom: 1,
    });
  };

  const handleDoubleClick = () => {
    resetGlobeView();
  };

  const hoveredEvent = hoveredId
    ? events.find((e) => e.id === hoveredId) ?? null
    : null;

  const { w: stageW, h: stageH } = sizeRef.current;

  return (
    <div
      ref={containerRef}
      className="relative flex-1 min-h-0 w-full overflow-hidden select-none"
      data-testid="tectonic-globe-stage"
      data-hovered-country={hoveredCountry?.name ?? ''}
    >
      <canvas
        ref={canvasRef}
        data-testid="tectonic-globe-canvas"
        data-hovered-country={hoveredCountry?.name ?? ''}
        aria-label="Interactive 3D global tectonic earthquake globe"
        className={`block h-full w-full touch-none ${
          hoveredCountry || hoveredId
            ? 'cursor-pointer active:cursor-grabbing'
            : 'cursor-grab active:cursor-grabbing'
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

      {/* Bottom-Right Depth Legend + Live Country / Coordinate Telemetry */}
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

          <div className="tabular-mono min-w-[205px] text-right text-[11px] text-[var(--ink-primary)] whitespace-nowrap">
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
                Drag spin · Scroll zoom · Hover nation
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
