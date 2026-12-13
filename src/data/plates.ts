import { feature, mesh } from 'topojson-client';
import type { FeatureCollection, MultiLineString, MultiPolygon, Polygon, Position } from 'geojson';
import landAtlas from 'world-atlas/land-110m.json';
import countriesAtlas from 'world-atlas/countries-110m.json';

export interface TectonicArc {
  id: string;
  name: string;
  points: [number, number][]; // [lon, lat]
}

export interface CountryBBox {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

export interface CountryGeometry {
  id: string;
  name: string;
  polygons: Position[][][]; // Array of polygons -> array of rings -> [lon, lat][]
  bbox: CountryBBox;
  centroid: { lon: number; lat: number };
}

export const TECTONIC_PLATE_ARCS: TectonicArc[] = [
  {
    id: 'pacific-west',
    name: 'Western Pacific Subduction Arc',
    points: [
      [179.5, 51.8],
      [172.0, 52.8],
      [163.5, 55.2],
      [158.0, 50.8],
      [150.2, 45.2],
      [144.8, 41.2],
      [142.8, 36.2],
      [142.0, 30.5],
      [146.0, 22.0],
      [144.8, 13.5],
      [137.0, 8.2],
      [127.8, 6.2],
      [127.0, 12.8],
      [122.4, 21.5],
      [127.5, 27.0],
      [135.2, 33.2],
      [141.5, 35.8],
    ],
  },
  {
    id: 'aleutian-alaska-cascadia',
    name: 'Aleutian–Cascadia–San Andreas Margin',
    points: [
      [-179.5, 51.8],
      [-171.0, 52.0],
      [-160.0, 54.4],
      [-151.0, 58.2],
      [-141.0, 59.8],
      [-134.5, 55.8],
      [-129.8, 50.0],
      [-126.2, 44.5],
      [-124.5, 40.2],
      [-121.6, 36.4],
      [-116.5, 32.8],
      [-110.2, 24.5],
      [-105.5, 19.2],
      [-98.2, 15.8],
      [-90.8, 13.4],
      [-84.0, 9.2],
      [-79.5, 6.5],
    ],
  },
  {
    id: 'peru-chile-trench',
    name: 'Andean Peru–Chile Trench',
    points: [
      [-79.5, 6.5],
      [-81.2, 0.0],
      [-81.8, -6.2],
      [-78.0, -13.5],
      [-72.0, -18.5],
      [-71.8, -26.5],
      [-72.6, -34.0],
      [-75.2, -42.5],
      [-75.5, -51.5],
      [-68.0, -56.5],
    ],
  },
  {
    id: 'sunda-banda-tonga',
    name: 'Sunda–Java–Tonga–Kermadec Trench',
    points: [
      [92.5, 14.5],
      [94.2, 6.2],
      [98.8, -1.5],
      [104.5, -7.2],
      [113.5, -9.8],
      [123.5, -10.2],
      [131.5, -7.2],
      [139.0, -3.5],
      [149.5, -5.2],
      [158.0, -8.8],
      [166.5, -15.5],
      [172.0, -22.2],
      [-179.5, -24.5],
    ],
  },
  {
    id: 'tonga-kermadec-nz',
    name: 'Tonga–Kermadec–Alpine Fault',
    points: [
      [-173.2, -15.2],
      [-174.5, -21.5],
      [-176.2, -29.0],
      [-179.5, -35.8],
      [178.0, -38.0],
      [172.5, -42.6],
      [166.5, -46.8],
      [161.2, -53.5],
    ],
  },
  {
    id: 'mid-atlantic-ridge',
    name: 'Mid-Atlantic Ridge',
    points: [
      [-12.0, 72.0],
      [-18.5, 65.0],
      [-23.5, 63.5],
      [-31.2, 54.5],
      [-29.5, 45.0],
      [-31.0, 38.2],
      [-41.5, 30.2],
      [-45.0, 21.5],
      [-44.5, 12.0],
      [-36.0, 4.5],
      [-22.0, 0.2],
      [-13.5, -5.5],
      [-13.8, -16.0],
      [-13.5, -27.5],
      [-15.2, -39.5],
      [-10.5, -51.0],
    ],
  },
  {
    id: 'alpine-himalayan-belt',
    name: 'Alpine–Himalayan Collision Belt',
    points: [
      [-28.0, 38.0],
      [-12.0, 36.2],
      [-3.5, 36.0],
      [6.5, 37.5],
      [14.5, 38.5],
      [21.5, 37.2],
      [27.5, 38.8],
      [35.8, 39.2],
      [43.8, 38.2],
      [51.5, 32.5],
      [58.5, 27.5],
      [67.2, 30.2],
      [73.5, 35.8],
      [81.5, 30.8],
      [88.5, 27.8],
      [94.5, 28.2],
      [96.2, 22.0],
      [93.2, 15.2],
    ],
  },
  {
    id: 'east-pacific-rise',
    name: 'East Pacific Rise',
    points: [
      [-105.5, 19.2],
      [-104.2, 11.5],
      [-103.2, 2.0],
      [-107.5, -8.5],
      [-113.0, -20.5],
      [-112.5, -34.0],
      [-118.0, -45.5],
      [-138.0, -55.0],
    ],
  },
  {
    id: 'indian-ocean-ridge',
    name: 'Carlsberg & Southwest Indian Ridge',
    points: [
      [43.2, 12.2],
      [54.0, 13.0],
      [64.2, 6.2],
      [68.0, -4.5],
      [69.5, -18.0],
      [70.0, -25.2],
      [56.0, -34.5],
      [38.0, -44.0],
      [15.0, -52.0],
    ],
  },
];

export interface WorldCartography {
  landPolygons: Position[][][];
  countryBorders: Position[][];
  countries: CountryGeometry[];
}

type TopoInput = Parameters<typeof feature>[0];
type TopoObject = Parameters<typeof feature>[1];

let cachedCartography: WorldCartography | null = null;

function computePolygonsBBox(polygons: Position[][][]): {
  bbox: CountryBBox;
  centroid: { lon: number; lat: number };
} {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  let bestArea = -1;
  let bestCx = 0;
  let bestCy = 0;

  for (const poly of polygons) {
    const outer = poly[0];
    if (!outer || outer.length < 3) continue;
    let pMinLon = Infinity;
    let pMaxLon = -Infinity;
    let pMinLat = Infinity;
    let pMaxLat = -Infinity;
    let sumLon = 0;
    let sumLat = 0;

    for (const pt of outer) {
      const lon = pt[0];
      const lat = pt[1];
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;

      if (lon < pMinLon) pMinLon = lon;
      if (lon > pMaxLon) pMaxLon = lon;
      if (lat < pMinLat) pMinLat = lat;
      if (lat > pMaxLat) pMaxLat = lat;
      sumLon += lon;
      sumLat += lat;
    }

    const approxArea = (pMaxLon - pMinLon) * (pMaxLat - pMinLat);
    if (approxArea > bestArea) {
      bestArea = approxArea;
      bestCx = sumLon / outer.length;
      bestCy = sumLat / outer.length;
    }
  }

  return {
    bbox: { minLon, maxLon, minLat, maxLat },
    centroid: { lon: bestCx, lat: bestCy },
  };
}

export function pointInRing(lon: number, lat: number, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    // Skip antimeridian jump edges
    if (Math.abs(xi - xj) > 180) continue;

    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(lon: number, lat: number, polygon: Position[][]): boolean {
  if (polygon.length === 0) return false;
  if (!pointInRing(lon, lat, polygon[0])) return false;
  // Exclude interior holes
  for (let h = 1; h < polygon.length; h++) {
    if (pointInRing(lon, lat, polygon[h])) return false;
  }
  return true;
}

export function getWorldCartography(): WorldCartography {
  if (cachedCartography) return cachedCartography;

  const landTopology = landAtlas as unknown as TopoInput & {
    objects: { land: TopoObject };
  };
  const landGeo = feature(landTopology, landTopology.objects.land) as unknown as FeatureCollection<
    Polygon | MultiPolygon
  >;

  const landPolygons: Position[][][] = [];
  for (const f of landGeo.features) {
    if (!f.geometry) continue;
    if (f.geometry.type === 'Polygon') {
      landPolygons.push(f.geometry.coordinates);
    } else if (f.geometry.type === 'MultiPolygon') {
      for (const poly of f.geometry.coordinates) {
        landPolygons.push(poly);
      }
    }
  }

  const countriesTopology = countriesAtlas as unknown as TopoInput & {
    objects: { countries: TopoObject };
  };
  const borderMesh = mesh(
    countriesTopology,
    countriesTopology.objects.countries as Parameters<typeof mesh>[1],
    (a, b) => a !== b
  ) as unknown as MultiLineString;

  const countriesGeo = feature(
    countriesTopology,
    countriesTopology.objects.countries
  ) as unknown as FeatureCollection<Polygon | MultiPolygon, { name?: string }>;

  const countries: CountryGeometry[] = [];
  for (let i = 0; i < countriesGeo.features.length; i++) {
    const f = countriesGeo.features[i];
    if (!f.geometry) continue;
    const rawName = f.properties && typeof f.properties.name === 'string' ? f.properties.name : '';
    if (!rawName) continue;

    const polygons: Position[][][] =
      f.geometry.type === 'Polygon'
        ? [f.geometry.coordinates]
        : f.geometry.type === 'MultiPolygon'
          ? f.geometry.coordinates
          : [];
    if (polygons.length === 0) continue;

    const { bbox, centroid } = computePolygonsBBox(polygons);
    countries.push({
      id: f.id !== undefined ? String(f.id) : `country-${i}`,
      name: rawName,
      polygons,
      bbox,
      centroid,
    });
  }

  cachedCartography = {
    landPolygons,
    countryBorders: borderMesh.coordinates,
    countries,
  };

  return cachedCartography;
}

/**
 * Finds the exact named country under geographic (lon, lat) using bbox rejection + ray casting.
 */
export function findCountryAtLonLat(lon: number, lat: number): CountryGeometry | null {
  const { countries } = getWorldCartography();
  for (let i = 0; i < countries.length; i++) {
    const c = countries[i];
    if (
      lat < c.bbox.minLat ||
      lat > c.bbox.maxLat ||
      lon < c.bbox.minLon ||
      lon > c.bbox.maxLon
    ) {
      continue;
    }
    for (let p = 0; p < c.polygons.length; p++) {
      if (pointInPolygon(lon, lat, c.polygons[p])) {
        return c;
      }
    }
  }
  return null;
}
