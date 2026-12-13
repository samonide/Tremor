import test from 'node:test';
import assert from 'node:assert/strict';
import { findCountryAtLonLat } from '../data/plates';
import type { EarthquakeEvent } from '../types/seismic';
import {
  computeCountryFiveYearStats,
  computeCountryFocusCamera,
  formatQuakeHistoryTime,
  getSmartCountryQueryBboxes,
  isPointNearCountry,
  selectCountryLastFive,
} from './countryQuakeMath';

function makeEvent(id: string, lon: number, lat: number, mag: number, time: number): EarthquakeEvent {
  return {
    id,
    mag,
    place: `Test location ${id}`,
    time,
    updated: time,
    lon,
    lat,
    depthKm: 15,
    depthBand: 'shallow',
    url: 'https://earthquake.usgs.gov',
    tsunami: false,
    felt: null,
    alert: null,
    status: 'reviewed',
    title: `M ${mag.toFixed(1)} - Test location ${id}`,
  };
}

test('isPointNearCountry matches interior and coastal offshore quakes without bleeding across distant nations', () => {
  const japan = findCountryAtLonLat(138.2, 36.2);
  assert.ok(japan, 'Japan should resolve');
  assert.equal(isPointNearCountry(139.7, 35.7, japan), true, 'Tokyo interior matches Japan');
  assert.equal(isPointNearCountry(141.6, 37.8, japan), true, 'Offshore Sendai subduction matches Japan');
  assert.equal(isPointNearCountry(-118.2, 34.0, japan), false, 'Los Angeles does not match Japan');
});

test('getSmartCountryQueryBboxes splits antimeridian-crossing Russia instead of querying global span', () => {
  const russia = findCountryAtLonLat(90, 62);
  assert.ok(russia, 'Russia should resolve');
  const boxes = getSmartCountryQueryBboxes(russia);
  assert.ok(boxes.length >= 1 && boxes.length <= 2);
  for (const b of boxes) {
    assert.ok(b.maxLon - b.minLon < 185, `Box longitude span ${b.maxLon - b.minLon} should not be global`);
  }
});

test('computeCountryFocusCamera centers cleanly on Japan and France mainland without overseas skew', () => {
  const japan = findCountryAtLonLat(138.2, 36.2);
  assert.ok(japan);
  const jCam = computeCountryFocusCamera(japan);
  assert.ok(jCam.lon > 128 && jCam.lon < 146, `Japan focus lon ${jCam.lon}`);
  assert.ok(jCam.lat > 30 && jCam.lat < 45, `Japan focus lat ${jCam.lat}`);
  assert.ok(jCam.globeZoom >= 1.8 && jCam.globeZoom <= 3.1);

  const france = findCountryAtLonLat(2.3, 46.8);
  assert.ok(france);
  const fCam = computeCountryFocusCamera(france);
  assert.ok(fCam.lon > -6 && fCam.lon < 10, `France mainland focus lon ${fCam.lon}`);
  assert.ok(fCam.lat > 41 && fCam.lat < 52, `France mainland focus lat ${fCam.lat}`);
});

test('computeCountryFiveYearStats aggregates strongest quake and 5-year annual counts accurately', () => {
  const now = Date.UTC(2026, 11, 13, 12, 0, 0);
  const list = [
    makeEvent('a', 139, 36, 5.2, Date.UTC(2026, 2, 10)),
    makeEvent('b', 139, 36, 7.1, Date.UTC(2024, 0, 1)),
    makeEvent('c', 139, 36, 4.4, Date.UTC(2024, 5, 1)),
  ];
  const stats = computeCountryFiveYearStats(list, now);
  assert.equal(stats.total, 3);
  assert.equal(stats.maxMag, 7.1);
  assert.equal(stats.strongest?.id, 'b');
  assert.equal(stats.yearlyCounts.length, 5);
  assert.equal(stats.yearlyCounts.find((y) => y.year === 2024)?.count, 2);
  assert.equal(stats.yearlyCounts.find((y) => y.year === 2026)?.count, 1);
});

test('selectCountryLastFive deduplicates, filters by country, and returns newest 5', () => {
  const usa = findCountryAtLonLat(-98, 39);
  assert.ok(usa, 'USA should resolve');
  const local = [
    makeEvent('q1', -118.2, 34.0, 4.1, 1000),
    makeEvent('q2', -122.4, 37.7, 3.2, 5000),
    makeEvent('far', 139.7, 35.7, 6.0, 9999),
  ];
  const remote = [
    makeEvent('q2', -122.4, 37.7, 3.2, 5000),
    makeEvent('q3', -115.5, 33.1, 2.8, 3000),
    makeEvent('q4', -105.0, 39.7, 2.1, 4000),
    makeEvent('q5', -97.5, 35.5, 3.5, 6000),
    makeEvent('q6', -149.9, 61.2, 4.7, 7000),
    makeEvent('q7', -117.1, 32.7, 2.5, 2000),
  ];

  const top5 = selectCountryLastFive(usa, local, remote);
  assert.equal(top5.length, 5);
  assert.deepEqual(
    top5.map((e) => e.id),
    ['q6', 'q5', 'q2', 'q4', 'q3']
  );
});

test('formatQuakeHistoryTime produces crisp relative and archival date strings', () => {
  const now = Date.UTC(2026, 11, 13, 18, 0, 0);
  assert.equal(formatQuakeHistoryTime(now - 45_000, now), '45s ago');
  assert.equal(formatQuakeHistoryTime(now - 12 * 60_000, now), '12m ago');
  assert.equal(formatQuakeHistoryTime(now - 5 * 3600_000, now), '5h ago');
  assert.equal(formatQuakeHistoryTime(now - 6 * 86_400_000, now), '6d ago');
  assert.equal(formatQuakeHistoryTime(Date.UTC(2026, 9, 8, 12, 0, 0), now), 'Oct 08');
  assert.equal(formatQuakeHistoryTime(Date.UTC(2025, 2, 14, 12, 0, 0), now), 'Mar 14, 2025');
});
