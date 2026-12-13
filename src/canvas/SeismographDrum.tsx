import React, { useEffect, useRef } from 'react';
import type {
  EarthquakeEvent,
  SeismicChannel,
  SeismicImpulse,
  SurfaceTheme,
} from '../types/seismic';
import { computeWaveformSample } from '../utils/seismicMath';

interface SeismographDrumProps {
  events: EarthquakeEvent[];
  surface: SurfaceTheme;
  latestImpulse: SeismicImpulse | null;
  zenMode: boolean;
}

interface ActiveImpulseState {
  mag: number;
  depthKm: number;
  startSimTime: number;
  place: string;
}

const CHANNELS: Array<{ key: SeismicChannel; label: string; sub: string }> = [
  { key: 'P', label: 'P-WAVE', sub: 'Z-AXIS' },
  { key: 'S', label: 'S-WAVE', sub: 'N-S' },
  { key: 'SURFACE', label: 'SURFACE', sub: 'E-W' },
];

const BUFFER_LENGTH = 3200; // Covers up to ~4,320px wide (4K & ultrawide fullscreen edge-to-edge)
const SAMPLE_RATE = 60; // samples per second

function microSeismicNoise(simTime: number, channelIdx: number): number {
  const phase = channelIdx * 2.13;
  return (
    Math.sin(simTime * 5.7 + phase) * 0.022 +
    Math.sin(simTime * 13.4 + phase * 1.7) * 0.016 +
    Math.cos(simTime * 27.9 - phase) * 0.011 +
    Math.sin(simTime * 43.1 + phase * 0.5) * 0.008
  );
}

export const SeismographDrum: React.FC<SeismographDrumProps> = ({
  events,
  surface,
  latestImpulse,
  zenMode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const buffersRef = useRef<Record<SeismicChannel, Float32Array>>({
    P: new Float32Array(BUFFER_LENGTH),
    S: new Float32Array(BUFFER_LENGTH),
    SURFACE: new Float32Array(BUFFER_LENGTH),
  });
  const writeIdxRef = useRef<number>(0);
  const simTimeRef = useRef<number>(0);
  const scrollPxRef = useRef<number>(0);
  const impulsesRef = useRef<ActiveImpulseState[]>([]);
  const seededRef = useRef<boolean>(false);
  const activeCaptionRef = useRef<{ text: string; expiresAtSim: number } | null>(null);

  const propsRef = useRef({ surface, zenMode });
  propsRef.current = { surface, zenMode };

  // Seed historical ink ribbon immediately (frame 1 alive across full ultrawide/4K width!)
  const seedBufferWithEvents = (seedEvents: EarthquakeEvent[]) => {
    const buffers = buffersRef.current;
    const byMag = [...seedEvents].sort((a, b) => b.mag - a.mag);
    const totalSimSec = BUFFER_LENGTH / SAMPLE_RATE;

    // Distribute organic seismic wave packets evenly across the full ~53s buffer so left edge is always alive even at 3840px
    const relativeFractions = [0.04, 0.14, 0.25, 0.36, 0.47, 0.58, 0.69, 0.79, 0.88, 0.94];
    const pickIndices = [6, 2, 9, 1, 5, 0, 8, 3, 4, 0];

    const seededList: ActiveImpulseState[] =
      byMag.length > 0
        ? relativeFractions.map((frac, idx) => {
            const q = byMag[Math.min(pickIndices[idx] ?? idx, byMag.length - 1)];
            return {
              mag: Math.max(2.4, q.mag),
              depthKm: q.depthKm,
              startSimTime: frac * totalSimSec,
              place: q.place,
            };
          })
        : relativeFractions.map((frac, idx) => ({
            mag: 3.4 + ((idx * 7) % 5) * 0.55,
            depthKm: 18 + (idx % 4) * 35,
            startSimTime: frac * totalSimSec,
            place: 'Calibration Pulse',
          }));

    for (let i = 0; i < BUFFER_LENGTH; i++) {
      const t = i / SAMPLE_RATE;
      for (let c = 0; c < CHANNELS.length; c++) {
        const chKey = CHANNELS[c].key;
        let val = microSeismicNoise(t, c);
        for (const imp of seededList) {
          const dt = t - imp.startSimTime;
          if (dt >= 0 && dt <= 9.5) {
            val += computeWaveformSample(dt, imp.mag, imp.depthKm, chKey);
          }
        }
        buffers[chKey][i] = Math.max(-1.05, Math.min(1.05, val));
      }
    }

    writeIdxRef.current = 0;
    simTimeRef.current = totalSimSec;
    impulsesRef.current = seededList.filter((imp) => totalSimSec - imp.startSimTime < 9.5);
  };

  // Seed initial calibration waveform on first mount so frame 1 is NEVER flat
  useEffect(() => {
    seedBufferWithEvents([]);
  }, []);

  // Re-seed with real strongest USGS quakes as soon as live feed arrives
  useEffect(() => {
    if (events.length > 0 && !seededRef.current) {
      seededRef.current = true;
      seedBufferWithEvents(events);
      const strongest = [...events].sort((a, b) => b.mag - a.mag)[0];
      if (strongest) {
        impulsesRef.current.push({
          mag: Math.max(3.2, strongest.mag),
          depthKm: strongest.depthKm,
          startSimTime: simTimeRef.current - 0.15,
          place: strongest.place,
        });
        activeCaptionRef.current = {
          text: `M${strongest.mag.toFixed(1)} · ${strongest.place} · ${strongest.depthKm.toFixed(0)} km`,
          expiresAtSim: simTimeRef.current + 9,
        };
      }
    }
  }, [events]);

  // Inject live impulse whenever a user clicks a quake, Replay steps, or a new live quake polls in
  useEffect(() => {
    if (!latestImpulse) return;
    const nowSim = simTimeRef.current;
    impulsesRef.current.push({
      mag: Math.max(2.4, latestImpulse.mag),
      depthKm: latestImpulse.depthKm,
      startSimTime: nowSim,
      place: latestImpulse.place,
    });
    if (impulsesRef.current.length > 14) {
      impulsesRef.current = impulsesRef.current.slice(-14);
    }
    activeCaptionRef.current = {
      text: `M${latestImpulse.mag.toFixed(1)} · ${latestImpulse.place} · ${latestImpulse.depthKm.toFixed(0)} km`,
      expiresAtSim: nowSim + 8.5,
    };
  }, [latestImpulse]);

  // Single 60fps rAF loop & ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const size = { w: 1440, h: 240 };

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      size.w = Math.max(1, Math.floor(rect.width));
      size.h = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(size.w * dpr);
      canvas.height = Math.floor(size.h * dpr);
      canvas.style.width = `${size.w}px`;
      canvas.style.height = `${size.h}px`;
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
    let accumulator = 0;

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

    const stepSimulation = (dtSec: number) => {
      const clampedDt = Math.min(0.08, Math.max(0, dtSec));
      accumulator += clampedDt;
      const step = 1 / SAMPLE_RATE;

      const buffers = buffersRef.current;
      let stepsRun = 0;

      while (accumulator >= step && stepsRun < 5) {
        accumulator -= step;
        stepsRun++;
        simTimeRef.current += step;
        const t = simTimeRef.current;

        // Prune expired impulses
        impulsesRef.current = impulsesRef.current.filter((imp) => t - imp.startSimTime <= 9.6);

        const idx = writeIdxRef.current;
        for (let c = 0; c < CHANNELS.length; c++) {
          const chKey = CHANNELS[c].key;
          let sample = microSeismicNoise(t, c);
          for (const imp of impulsesRef.current) {
            const elapsed = t - imp.startSimTime;
            if (elapsed >= 0 && elapsed <= 9.5) {
              sample += computeWaveformSample(elapsed, imp.mag, imp.depthKm, chKey);
            }
          }
          buffers[chKey][idx] = Math.max(-1.05, Math.min(1.05, sample));
        }

        writeIdxRef.current = (idx + 1) % BUFFER_LENGTH;
        scrollPxRef.current = (scrollPxRef.current + 1.35) % 40;
      }
    };

    const renderFrame = (ts: number) => {
      const frameStart = performance.now();
      const dtSec = (ts - lastTs) * 0.001;
      lastTs = ts;
      stepSimulation(dtSec);

      const { w, h } = size;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const isCotton = propsRef.current.surface === 'cotton';
      const isCompact = w < 640;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Crisp deep obsidian / cool gallery drum base
      ctx.fillStyle = isCotton ? '#EBEEF3' : '#080B12';
      ctx.fillRect(0, 0, w, h);

      const stylusX = w - (isCompact ? 42 : 84);
      const leftMargin = isCompact ? 10 : 18;
      const headerBandH = isCompact ? 20 : 24;
      const usableH = h - headerBandH - 6;
      const laneH = usableH / 3;

      // 2. Scrolling millimeter / centimeter seismograph chart grid
      const minorSpacing = 8;
      const majorSpacing = 40;
      const offset = scrollPxRef.current;

      ctx.beginPath();
      ctx.strokeStyle = isCotton
        ? 'rgba(15, 23, 42, 0.045)'
        : 'rgba(186, 210, 245, 0.04)';
      ctx.lineWidth = 0.75;
      for (let x = stylusX - (offset % minorSpacing); x >= 0; x -= minorSpacing) {
        ctx.moveTo(x, headerBandH);
        ctx.lineTo(x, h);
      }
      ctx.stroke();

      ctx.beginPath();
      ctx.strokeStyle = isCotton
        ? 'rgba(15, 23, 42, 0.095)'
        : 'rgba(186, 210, 245, 0.09)';
      ctx.lineWidth = 0.85;
      for (let x = stylusX - offset; x >= 0; x -= majorSpacing) {
        ctx.moveTo(x, headerBandH);
        ctx.lineTo(x, h);
      }
      ctx.stroke();

      ctx.beginPath();
      ctx.strokeStyle = isCotton
        ? 'rgba(15, 23, 42, 0.06)'
        : 'rgba(186, 210, 245, 0.06)';
      ctx.lineWidth = 0.75;
      for (let c = 0; c < 3; c++) {
        const cy = headerBandH + laneH * (c + 0.5);
        ctx.moveTo(0, cy);
        ctx.lineTo(stylusX, cy);
        if (c > 0) {
          const sepY = headerBandH + laneH * c;
          ctx.moveTo(0, sepY);
          ctx.lineTo(w, sepY);
        }
      }
      ctx.stroke();

      ctx.beginPath();
      ctx.strokeStyle = isCotton
        ? 'rgba(15, 23, 42, 0.12)'
        : 'rgba(186, 210, 245, 0.12)';
      ctx.lineWidth = 0.85;
      ctx.moveTo(0, headerBandH);
      ctx.lineTo(w, headerBandH);
      ctx.stroke();

      // Top calibration metadata text
      ctx.font = '500 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = isCotton ? '#3E4859' : '#A9B7CC';
      ctx.textAlign = 'left';
      ctx.fillText(
        isCompact ? 'SEISMOGRAPH · 3-AXIS' : 'DRUM SEISMOGRAPH · 3-AXIS REAL-TIME · 10 MM/S',
        leftMargin,
        headerBandH - 7
      );

      // Active injected impulse caption
      const caption = activeCaptionRef.current;
      if (caption && simTimeRef.current < caption.expiresAtSim) {
        const remaining = caption.expiresAtSim - simTimeRef.current;
        const alpha = Math.min(1, remaining * 0.7);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = isCotton ? '#B8291C' : '#FF6E60';
        ctx.textAlign = 'right';
        const maxChars = isCompact ? 26 : 60;
        const display =
          caption.text.length > maxChars
            ? `${caption.text.slice(0, maxChars - 1)}…`
            : caption.text;
        ctx.fillText(`TRACE: ${display.toUpperCase()}`, stylusX - 8, headerBandH - 7);
        ctx.restore();
      } else {
        ctx.fillStyle = isCotton ? '#5C677A' : '#7F8EA6';
        ctx.textAlign = 'right';
        ctx.fillText('MICRO-SEISMIC BASELINE', stylusX - 8, headerBandH - 7);
      }

      // 3. Draw scrolling antialiased ink traces edge-to-edge across any viewport width (up to 4K+)
      const pxPerSample = 1.35;
      const samplesVisible = Math.min(BUFFER_LENGTH - 2, Math.ceil((stylusX + 24) / pxPerSample));
      const latestIdx = (writeIdxRef.current - 1 + BUFFER_LENGTH) % BUFFER_LENGTH;

      const inkBase = isCotton ? '#0B0F17' : '#F4F7FC';
      const inkPeak = isCotton ? '#D93829' : '#FF4B3A';
      const peakThreshold = 0.28;

      for (let c = 0; c < CHANNELS.length; c++) {
        const ch = CHANNELS[c];
        const buf = buffersRef.current[ch.key];
        const centerY = headerBandH + laneH * (c + 0.5);
        const maxAmpPx = laneH * 0.42;

        // Subtle phosphor under-glow on Obsidian for crisp optical depth
        ctx.beginPath();
        for (let s = 0; s < samplesVisible; s++) {
          const idx = (latestIdx - s + BUFFER_LENGTH) % BUFFER_LENGTH;
          const x = stylusX - s * pxPerSample;
          const y = centerY - buf[idx] * maxAmpPx;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        if (!isCotton) {
          ctx.save();
          ctx.strokeStyle = 'rgba(124, 196, 250, 0.16)';
          ctx.lineWidth = 3.2;
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = inkBase;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // High-amplitude seismic peak segments in luminous vermilion
        ctx.beginPath();
        let inSpike = false;
        for (let s = 0; s < samplesVisible; s++) {
          const idx = (latestIdx - s + BUFFER_LENGTH) % BUFFER_LENGTH;
          const val = buf[idx];
          const x = stylusX - s * pxPerSample;
          const y = centerY - val * maxAmpPx;
          if (Math.abs(val) >= peakThreshold) {
            if (!inSpike) {
              const prevS = Math.max(0, s - 1);
              const prevIdx = (latestIdx - prevS + BUFFER_LENGTH) % BUFFER_LENGTH;
              ctx.moveTo(stylusX - prevS * pxPerSample, centerY - buf[prevIdx] * maxAmpPx);
              inSpike = true;
            }
            ctx.lineTo(x, y);
          } else if (inSpike) {
            ctx.lineTo(x, y);
            inSpike = false;
          }
        }
        ctx.strokeStyle = inkPeak;
        if (!isCotton) {
          ctx.save();
          ctx.globalAlpha = 0.30;
          ctx.lineWidth = 4.6;
          ctx.stroke();
          ctx.restore();
        }
        ctx.lineWidth = isCotton ? 1.55 : 1.75;
        ctx.stroke();

        // Left channel calibration label
        const labelW = isCompact ? 54 : 68;
        ctx.fillStyle = isCotton
          ? 'rgba(235, 238, 243, 0.94)'
          : 'rgba(8, 11, 18, 0.92)';
        ctx.fillRect(leftMargin - 3, centerY - 12, labelW, 24);
        ctx.strokeStyle = isCotton
          ? 'rgba(15, 23, 42, 0.14)'
          : 'rgba(186, 210, 245, 0.16)';
        ctx.lineWidth = 0.75;
        ctx.strokeRect(leftMargin - 3, centerY - 12, labelW, 24);

        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.fillStyle = isCotton ? '#0B0F17' : '#F7F9FC';
        ctx.textAlign = 'left';
        ctx.fillText(ch.label, leftMargin + 2, centerY - 1);

        ctx.font = '400 8px "JetBrains Mono", monospace';
        ctx.fillStyle = isCotton ? '#5C677A' : '#7F8EA6';
        ctx.fillText(ch.sub, leftMargin + 2, centerY + 9);

        // 4. Physical Ink Stylus Needle Assembly + Live Energy Indicator Bar
        const currentVal = buf[latestIdx];
        const tipY = centerY - currentVal * maxAmpPx;
        const pivotX = w - (isCompact ? 10 : 18);
        const pivotY = centerY;

        if (c === 0) {
          ctx.beginPath();
          ctx.strokeStyle = isCotton
            ? 'rgba(15, 23, 42, 0.18)'
            : 'rgba(186, 210, 245, 0.18)';
          ctx.lineWidth = 1;
          ctx.moveTo(stylusX, headerBandH);
          ctx.lineTo(stylusX, h);
          ctx.stroke();

          ctx.beginPath();
          ctx.strokeStyle = isCotton
            ? 'rgba(15, 23, 42, 0.24)'
            : 'rgba(186, 210, 245, 0.24)';
          ctx.lineWidth = 2;
          ctx.moveTo(pivotX, headerBandH + 10);
          ctx.lineTo(pivotX, h - 10);
          ctx.stroke();
        }

        // Tapered precision stylus arm
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY - 2.2);
        ctx.lineTo(stylusX, tipY);
        ctx.lineTo(pivotX, pivotY + 2.2);
        ctx.closePath();
        ctx.fillStyle = isCotton ? '#263042' : '#B4C4DA';
        ctx.fill();

        // Gimbal pivot nut
        ctx.beginPath();
        ctx.arc(pivotX, pivotY, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = isCotton ? '#EBEEF3' : '#080B12';
        ctx.fill();
        ctx.strokeStyle = isCotton ? '#0B0F17' : '#F7F9FC';
        ctx.lineWidth = 1.25;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pivotX, pivotY, 1.4, 0, Math.PI * 2);
        ctx.fillStyle = isCotton ? '#0B0F17' : '#F7F9FC';
        ctx.fill();

        // Luminous stylus nib contact point
        const isHot = Math.abs(currentVal) >= peakThreshold;
        if (isHot && !isCotton) {
          ctx.beginPath();
          ctx.arc(stylusX, tipY, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 75, 58, 0.28)';
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(stylusX, tipY, isHot ? 3.2 : 2.3, 0, Math.PI * 2);
        ctx.fillStyle = isHot ? inkPeak : inkBase;
        ctx.fill();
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
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="seismograph-drum"
      className="relative h-[178px] md:h-[28vh] md:min-h-[205px] md:max-h-[270px] w-full shrink-0 border-t border-[var(--hairline-strong)] overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        data-testid="seismograph-canvas"
        aria-label="Continuous 3-channel scrolling ink seismograph drum"
        className="block h-full w-full"
      />
    </div>
  );
};
