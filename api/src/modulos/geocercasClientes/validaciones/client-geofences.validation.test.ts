import assert from 'node:assert/strict';
import test from 'node:test';

import { parseClientGeofence, parseGeofenceId } from './client-geofences.validation';

const circle = { shape: 'circle', latitude: -12.0461, longitude: -77.0428, radius: 60 };
const polygon = {
  shape: 'polygon',
  vertices: [
    { latitude: -12.051, longitude: -77.041 },
    { latitude: -12.051, longitude: -77.039 },
    { latitude: -12.053, longitude: -77.039 },
  ],
};

test('acepta un círculo de cliente vinculado al ERP', () => {
  const parsed = parseClientGeofence({ name: ' Bodega Don Lucho ', color: '#8b5cf6', clienteId: 1520, geometry: circle });
  assert.equal(parsed.name, 'Bodega Don Lucho');
  assert.equal(parsed.clienteId, 1520);
  assert.deepEqual(parsed.geometry, circle);
});

test('una geocerca de cliente exige su cliente del ERP; una zona no', () => {
  assert.throws(() => parseClientGeofence({ name: 'Jr. Las Margaritas 1653', geometry: polygon }), /cliente del ERP/);
  const parsed = parseClientGeofence({ name: 'Mercado', kind: 'zona', geometry: polygon });
  assert.equal(parsed.clienteId, null);
  assert.equal(parsed.color, null);
  assert.equal(parsed.geometry.shape, 'polygon');
});

test('rechaza radios fuera de 10 a 20000 m y polígonos de menos de 3 vértices', () => {
  assert.throws(() => parseClientGeofence({ name: 'X', clienteId: 1, geometry: { ...circle, radius: 5 } }), /radius/);
  assert.throws(() => parseClientGeofence({ name: 'X', clienteId: 1, geometry: { ...circle, radius: 25_000 } }), /radius/);
  assert.throws(() => parseClientGeofence({ name: 'X', clienteId: 1, geometry: { shape: 'polygon', vertices: polygon.vertices.slice(0, 2) } }), /entre 3/);
});

test('rechaza nombre vacío, coordenadas 0,0 e ids inválidos', () => {
  assert.throws(() => parseClientGeofence({ name: '  ', clienteId: 1, geometry: circle }), /nombre/);
  assert.throws(() => parseClientGeofence({ name: 'X', clienteId: 1, geometry: { ...circle, latitude: 0, longitude: 0 } }), /no es válido/);
  assert.throws(() => parseGeofenceId('../etc'), /no válido/);
  assert.equal(parseGeofenceId('b78a83d4-5901-4287-8fa8-e71ff0e2aa5e'), 'b78a83d4-5901-4287-8fa8-e71ff0e2aa5e');
});
