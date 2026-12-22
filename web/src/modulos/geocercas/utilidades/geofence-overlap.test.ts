import assert from 'node:assert/strict';
import test from 'node:test';

import { findOverlaps, findRegistered, geofencesOverlap } from './geofence-overlap';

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

test('avisa la geocerca ya creada del mismo cliente o lugar, también si está anulada', () => {
  const at = (id: string, latitude: number, clienteId: number | null, active = true) =>
    ({ id, active, clienteId, geometry: { shape: 'circle' as const, latitude, longitude: -77, radius: 50 } });
  // 0.0009° de latitud son unos 100 m
  const rows = [at('anulada', -12, 7, false), at('vecina', -12.0008, 8), at('otra-sede', -12.05, 7)];
  const found = findRegistered({ id: null, clienteIds: [7], geometry: null, point: { latitude: -12.0001, longitude: -77 } }, rows);
  assert.deepEqual(found.map(({ location, sameClient, samePlace }) => [location.id, location.active, sameClient, samePlace]),
    [['anulada', false, true, true], ['otra-sede', true, true, false]]);
  assert.deepEqual(findRegistered({ id: 'vecina', clienteIds: [8], geometry: rows[1]!.geometry, point: null }, rows), [], 'dos vecinas que se rozan no son el mismo lugar');
});
