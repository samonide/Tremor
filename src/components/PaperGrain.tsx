import type { SurfaceTheme } from '../types/seismic';

let cachedLightPatternCanvas: HTMLCanvasElement | null = null;
let cachedDarkPatternCanvas: HTMLCanvasElement | null = null;

/**
 * Generates a tileable 128x128 crisp cool mineral / deep matte observatory texture tile.
 */
export function getPaperGrainCanvas(surface: SurfaceTheme): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  if (surface === 'cotton' && cachedLightPatternCanvas) {
    return cachedLightPatternCanvas;
  }
  if (surface === 'obsidian' && cachedDarkPatternCanvas) {
    return cachedDarkPatternCanvas;
  }

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const isLight = surface === 'cotton';
  ctx.fillStyle = isLight ? '#F3F5F8' : '#06080D';
  ctx.fillRect(0, 0, size, size);

  let seed = isLight ? 13379 : 48271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 420; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const a = isLight ? rand() * 0.032 : rand() * 0.024;
    ctx.fillStyle = isLight
      ? `rgba(15, 23, 42, ${a.toFixed(3)})`
      : `rgba(210, 226, 252, ${a.toFixed(3)})`;
    ctx.fillRect(x, y, 1, 1);
  }

  if (isLight) {
    cachedLightPatternCanvas = canvas;
  } else {
    cachedDarkPatternCanvas = canvas;
  }
  return canvas;
}
