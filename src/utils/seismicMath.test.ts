import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDepth,
  computeShockwaveParams,
  computeWaveformSample,
  filterEarthquakes,
  formatCoordinates,
  formatTimeAgo,
  formatUtcTimestamp,
  projectNormalized,
  sortEarthquakes,
  unprojectNormalized,
} from './seismicMath';
import type { EarthquakeEvent } from '../types/seismic';

const sampleQuakes: EarthquakeEvent[] = [
  {
    id: 'q1',
    mag: 2.1,
    place: '12 km W of Hilo, Hawaii',
    time: 1_700_000_100_000,
    updated: 1_700_000_120_000,
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/q1',
    felt: 2,
    tsunami: false,
    alert: null,
    status: 'reviewed',
    title: 'M 2.1 - 12 km W of Hilo, Hawaii',
    lon: -155.2,
    lat: 19.7,
    depthKm: 12.4,
    depthBand: 'shallow',
  },
  {
    id: 'q2',
    mag: 5.8,
    place: 'Fiji region',
    time: 1_700_000_500_000,
    updated: 1_700_000_520_000,
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/q2',
    felt: 18,
    tsunami: true,
    alert: 'green',
    status: 'reviewed',
    title: 'M 5.8 - Fiji region',
    lon: -178.4,
    lat: -18.2,
    depthKm: 540.2,
    depthBand: 'deep',
  },
  {
    id: 'q3',
    mag: 3.9,
    place: '45 km E of Tokyo, Japan',
    time: 1_700_000_300_000,
    updated: 1_700_000_320_000,
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/q3',
    felt: null,
    tsunami: false,
    alert: null,
    status: 'automatic',
    title: 'M 3.9 - 45 km E of Tokyo, Japan',
    lon: 140.2,
    lat: 35.7,
    depthKm: 120.0,
    depthBand: 'intermediate',
  },
];

test('Miller Cylindrical projection round-trips accurately', () => {
  const coords = [
    { lon: 0, lat: 0 },
    { lon: 139.6917, lat: 35.6895 },
    { lon: -122.4194, lat: 37.7749 },
    { lon: -70.6693, lat: -33.4489 },
  ];
  for (const pt of coords) {
    const { nx, ny } = projectNormalized(pt.lon, pt.lat);
    const back = unprojectNormalized(nx, ny);
    assert.ok(Math.abs(back.lon - pt.lon) < 1e-6);
    assert.ok(Math.abs(back.lat - pt.lat) < 1e-6);
  }
});

test('depth classification follows 70 km and 300 km seismic thresholds', () => {
  assert.equal(classifyDepth(0), 'shallow');
  assert.equal(classifyDepth(69.9), 'shallow');
  assert.equal(classifyDepth(70), 'intermediate');
  assert.equal(classifyDepth(300), 'intermediate');
  assert.equal(classifyDepth(300.1), 'deep');
});

test('shockwave parameters scale monotonically with magnitude', () => {
  const small = computeShockwaveParams(2.0);
  const medium = computeShockwaveParams(4.5);
  const large = computeShockwaveParams(7.0);
  assert.ok(small.maxRadius < medium.maxRadius && medium.maxRadius < large.maxRadius);
  assert.ok(small.strokeWidth < medium.strokeWidth && medium.strokeWidth < large.strokeWidth);
  assert.ok(small.ringCount <= medium.ringCount && medium.ringCount <= large.ringCount);
});

test('filtering and sorting work deterministically', () => {
  assert.equal(filterEarthquakes(sampleQuakes, 'ALL').length, 3);
  assert.equal(filterEarthquakes(sampleQuakes, 'M2.5+').length, 2);
  assert.equal(filterEarthquakes(sampleQuakes, 'M4.5+').length, 1);

  const byNewest = sortEarthquakes(sampleQuakes, 'newest');
  assert.deepEqual(
    byNewest.map((q) => q.id),
    ['q2', 'q3', 'q1']
  );

  const byStrongest = sortEarthquakes(sampleQuakes, 'strongest');
  assert.deepEqual(
    byStrongest.map((q) => q.id),
    ['q2', 'q3', 'q1']
  );
});

test('coordinate and time formatters produce clean archival strings', () => {
  assert.equal(formatCoordinates(35.6895, 139.6917), '35.690° N · 139.692° E');
  assert.equal(formatCoordinates(-18.2, -178.4), '18.200° S · 178.400° W');
  assert.equal(formatTimeAgo(1_700_000_000_000, 1_700_000_045_000), '45s ago');
  assert.equal(formatTimeAgo(1_700_000_000_000, 1_700_000_900_000), '15m ago');
  assert.equal(formatUtcTimestamp(0), '1970-01-01 00:00:00 UTC');
});

test('waveform synthesis exhibits P-wave arrival before S-wave and Surface wave', () => {
  // At t = 0.1s, P-wave is active while S-wave and Surface wave have not yet arrived
  const pEarly = Math.abs(computeWaveformSample(0.1, 5.5, 25, 'P'));
  const sEarly = Math.abs(computeWaveformSample(0.1, 5.5, 25, 'S'));
  const surfEarly = Math.abs(computeWaveformSample(0.1, 5.5, 25, 'SURFACE'));

  assert.ok(pEarly > 0.05, 'P-wave should be active at 0.1s');
  assert.equal(sEarly, 0, 'S-wave should wait for S-P lag');
  assert.equal(surfEarly, 0, 'Surface wave should arrive after S-wave');

  // Later at t = 1.6s, Surface wave is active
  let surfPeak = 0;
  for (let t = 1.0; t <= 2.4; t += 0.05) {
    surfPeak = Math.max(surfPeak, Math.abs(computeWaveformSample(t, 6.0, 20, 'SURFACE')));
  }
  assert.ok(surfPeak > 0.25, 'Surface wave should develop substantial energy');
});
