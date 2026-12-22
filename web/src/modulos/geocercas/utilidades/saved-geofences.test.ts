import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { GeofenceRecord } from '../tipos/geofence.types';
import { savedGeofences } from './saved-geofences';

const circle = (id: string, radius: number): GeofenceRecord =>
  ({ id, name: id, geometry: { shape: 'circle', latitude: -12, longitude: -77, radius } });

test('una geocerca nueva sin guardar no se escribe en el navegador', () => {
  assert.deepEqual(savedGeofences([circle('a', 50), circle('nueva', 50)], { id: 'nueva', original: null }), [circle('a', 50)]);
});

test('al editar se conserva la versión guardada hasta pulsar guardar', () => {
  assert.deepEqual(savedGeofences([circle('a', 90)], { id: 'a', original: circle('a', 50) }), [circle('a', 50)]);
  assert.deepEqual(savedGeofences([circle('a', 90)], null), [circle('a', 90)]);
});
