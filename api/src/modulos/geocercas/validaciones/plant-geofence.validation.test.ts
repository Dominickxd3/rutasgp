import assert from 'node:assert/strict';
import { test } from 'node:test';

import { circleToPolygon, parsePlantGeofence } from './plant-geofence.validation';

const square = [
  { latitude: -11.98, longitude: -77.014 }, { latitude: -11.98, longitude: -77.013 },
  { latitude: -11.979, longitude: -77.013 },
];

test('acepta un polígono de sede y limpia el nombre', () => {
  const input = parsePlantGeofence({ name: '  Patio 3 ', sedeId: 1, geometry: { shape: 'polygon', vertices: square } });
  assert.equal(input.name, 'Patio 3');
  assert.equal(input.vertices.length, 3);
});

test('un círculo se guarda como polígono de 48 lados a la distancia del radio', () => {
  const center = { latitude: -11.98, longitude: -77.0137 };
  const vertices = circleToPolygon(center, 100);
  assert.equal(vertices.length, 48);
  const dLat = (vertices[0].latitude - center.latitude) * 111_195;
  assert.ok(Math.abs(dLat - 100) < 1, `distancia al norte ${dLat}`);
  const input = parsePlantGeofence({ name: 'Zona', sedeId: 1, geometry: { shape: 'circle', ...center, radius: 100 } });
  assert.equal(input.vertices.length, 48);
});

test('rechaza datos incompletos o fuera de rango', () => {
  assert.throws(() => parsePlantGeofence({ name: '', sedeId: 1, geometry: { shape: 'polygon', vertices: square } }));
  assert.throws(() => parsePlantGeofence({ name: 'A', sedeId: 0, geometry: { shape: 'polygon', vertices: square } }));
  assert.throws(() => parsePlantGeofence({ name: 'A', sedeId: 1, geometry: { shape: 'polygon', vertices: square.slice(0, 2) } }));
  assert.throws(() => parsePlantGeofence({ name: 'A', sedeId: 1, geometry: { shape: 'polygon', vertices: [...square, { latitude: 99, longitude: 0 }] } }));
  assert.throws(() => parsePlantGeofence({ name: 'A', sedeId: 1, geometry: { shape: 'circle', latitude: -12, longitude: -77, radius: 2 } }));
});
