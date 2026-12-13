export type TimeWindow = '1H' | '24H' | '7D' | '30D';

export type MagFilter = 'ALL' | 'M2.5+' | 'M4.5+';

export type SurfaceTheme = 'cotton' | 'obsidian';

export type MapProjectionMode = 'globe' | 'flat';

export type LedgerSort = 'newest' | 'strongest';

export type DepthBand = 'shallow' | 'intermediate' | 'deep';

export type SeismicChannel = 'P' | 'S' | 'SURFACE';

export interface EarthquakeEvent {
  id: string;
  mag: number;
  place: string;
  time: number;
  updated: number;
  url: string;
  felt: number | null;
  tsunami: boolean;
  alert: string | null;
  status: string;
  title: string;
  lon: number;
  lat: number;
  depthKm: number;
  depthBand: DepthBand;
}

export interface SeismicImpulse {
  id: string;
  eventId: string;
  mag: number;
  depthKm: number;
  depthBand: DepthBand;
  place: string;
  triggeredAtMs: number;
}

export interface MapViewport {
  zoom: number;
  panX: number;
  panY: number;
}

export interface CursorCoords {
  lat: number;
  lon: number;
}
