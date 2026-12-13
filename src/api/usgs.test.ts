import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUsgsFeature, parseUsgsGeoJson } from './usgs';

test('parseUsgsGeoJson parses valid earthquake features and sorts newest first', () => {
  const result = parseUsgsGeoJson({
    metadata: { title: 'USGS All Earthquakes, Past Day' },
    features: [
      {
        id: 'ev-old',
        properties: {
          mag: 4.2,
          place: '12 km S of Tokyo, Japan',
          time: 1_700_000_000_000,
          updated: 1_700_000_050_000,
          url: 'https://earthquake.usgs.gov/earthquakes/eventpage/ev-old',
          tsunami: 0,
          felt: 18,
          alert: 'green',
          status: 'reviewed',
          title: 'M 4.2 - 12 km S of Tokyo, Japan',
        },
        geometry: { coordinates: [139.7, 35.6, 42.5] },
      },
      {
        id: 'ev-new',
        properties: {
          mag: 6.1,
          place: 'Offshore Valparaiso, Chile',
          time: 1_700_000_500_000,
          updated: 1_700_000_510_000,
          url: 'https://earthquake.usgs.gov/earthquakes/eventpage/ev-new',
          tsunami: 1,
          felt: null,
          alert: 'yellow',
          status: 'reviewed',
          title: 'M 6.1 - Offshore Valparaiso, Chile',
        },
        geometry: { coordinates: [-71.8, -33.0, 18.0] },
      },
    ],
  });

  assert.equal(result.metadataTitle, 'USGS All Earthquakes, Past Day');
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].id, 'ev-new');
  assert.equal(result.events[0].tsunami, true);
  assert.equal(result.events[1].depthBand, 'shallow');
});

test('parseUsgsFeature clamps negative magnitudes/depths and sanitizes non-https URLs', () => {
  const ev = parseUsgsFeature({
    id: 'ev-micro',
    properties: {
      mag: -0.4,
      place: ' ',
      time: 1_700_000_000_000,
      url: 'javascript:alert(1)',
      tsunami: 0,
    },
    geometry: { coordinates: [-122.25, 37.87, -2.0] },
  });

  assert.ok(ev);
  assert.equal(ev.mag, 0);
  assert.equal(ev.depthKm, 0);
  assert.equal(ev.url, 'https://earthquake.usgs.gov/earthquakes/eventpage/ev-micro');
  assert.equal(ev.place, '37.87°, -122.25°');
});

test('parseUsgsGeoJson rejects malformed payloads and invalid coordinates', () => {
  assert.throws(() => parseUsgsGeoJson(null), /Malformed USGS GeoJSON payload/);
  assert.equal(
    parseUsgsFeature({ id: 'bad', properties: {}, geometry: { coordinates: [NaN, 10] } }),
    null
  );
  assert.equal(parseUsgsFeature({ id: 'missing-geom', properties: {} }), null);
});
