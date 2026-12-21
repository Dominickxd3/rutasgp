import assert from 'node:assert/strict';
import test from 'node:test';

import { findOverlaps, geofencesOverlap } from './geofence-overlap';

const square = (lat: number, lon: number, d = 0.001) => ({ shape: 'polygon' as const, vertices: [
  { latitude: lat, longitude: lon }, { latitude: lat, longitude: lon + d },
  { latitude: lat + d, longitude: lon + d }, { latitude: lat + d, longitude: lon }] });

test('detecta cruces entre polígonos y círculos, y uno dentro de otro', () => {
  assert.equal(geofencesOverlap(square(-12, -77), square(-11.9995, -76.9995)), true);
  assert.equal(geofencesOverlap(square(-12, -77), square(-11.99, -76.99)), false);
  assert.equal(geofencesOverlap(square(-12, -77, 0.01), square(-11.996, -76.996, 0.001)), true);
  const circle = { shape: 'circle' as const, latitude: -11.9995, longitude: -76.9995, radius: 30 };
  assert.equal(geofencesOverlap(square(-12, -77), circle), true);
  // Centros a 111 m con radios de 30 m: no se tocan; a 44 m sí
  assert.equal(geofencesOverlap(circle, { ...circle, latitude: -11.9985 }), false);
  assert.equal(geofencesOverlap(circle, { ...circle, latitude: -11.9991 }), true);
});

test('solo avisa de ubicaciones activas distintas', () => {
  const a = { id: 'a', active: true, geometry: square(-12, -77) };
  const b = { id: 'b', active: true, geometry: square(-11.9995, -76.9995) };
  const c = { id: 'c', active: false, geometry: square(-11.9995, -76.9995) };
  assert.deepEqual(findOverlaps(a, [a, b, c]).map((x) => x.id), ['b']);
});
