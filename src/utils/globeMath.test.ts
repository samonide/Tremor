import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGreatCircleRing,
  computeSubsolarPoint,
  projectSphere,
  shortestLonDelta,
  unprojectSphere,
} from './globeMath';
import { findCountryAtLonLat } from '../data/plates';

test('3D spherical orthographic projection round-trips cleanly across front hemisphere', () => {
  const center = { lon: 140, lat: 20 };
  const samples = [
    { lon: 140, lat: 20 },
    { lon: 135.5, lat: 35.0 },
    { lon: 120.0, lat: -5.0 },
    { lon: 170.0, lat: 40.0 },
  ];
  for (const pt of samples) {
    const p = projectSphere(pt.lon, pt.lat, center.lon, center.lat);
    assert.equal(p.visible, true);
    const back = unprojectSphere(p.x, p.y, center.lon, center.lat);
    assert.ok(back !== null);
    assert.ok(Math.abs(back.lon - pt.lon) < 1e-4);
    assert.ok(Math.abs(back.lat - pt.lat) < 1e-4);
  }
});

test('points outside the globe limb return null on unprojectSphere', () => {
  assert.equal(unprojectSphere(1.1, 0, 0, 0), null);
  assert.equal(unprojectSphere(0.8, 0.8, 0, 0), null);
});

test('great-circle shockwave ring produces closed spherical loop around epicenter', () => {
  const ring = computeGreatCircleRing(140, 35, 0.1, 16);
  assert.equal(ring.length, 17);
  assert.ok(Math.abs(ring[0][0] - ring[16][0]) < 1e-4);
  assert.ok(Math.abs(ring[0][1] - ring[16][1]) < 1e-4);
});

test('shortestLonDelta crosses antimeridian cleanly', () => {
  assert.equal(shortestLonDelta(170, -170), 20);
  assert.equal(shortestLonDelta(-170, 170), -20);
});

test('subsolar point returns valid geographic coordinates', () => {
  const sun = computeSubsolarPoint(Date.UTC(2026, 5, 21, 12, 0, 0));
  assert.ok(sun.lat > 20 && sun.lat <= 24);
  assert.ok(Math.abs(sun.lon) < 1);
});

test('country polygon lookup resolves real world nations accurately', () => {
  const japan = findCountryAtLonLat(138.25, 36.2);
  const usa = findCountryAtLonLat(-98.5, 39.8);
  const france = findCountryAtLonLat(2.2, 46.2);
  const brazil = findCountryAtLonLat(-51.9, -14.2);
  const ocean = findCountryAtLonLat(-140.0, 0.0);

  assert.equal(japan?.name, 'Japan');
  assert.equal(usa?.name, 'United States of America');
  assert.equal(france?.name, 'France');
  assert.equal(brazil?.name, 'Brazil');
  assert.equal(ocean, null);
});
