import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PlacePin } from '../tipos/locations-map.types';
import { movePin, resetPin, undoPin } from './place-pin';

const google: PlacePin = { name: 'Lugar', address: '', latitude: -12, longitude: -77, previous: [] };
const once = movePin(google, { latitude: -12.1, longitude: -77.1 });
const twice = movePin(once, { latitude: -12.2, longitude: -77.2 });

test('deshacer vuelve un movimiento a la vez hasta el punto de Google', () => {
  assert.deepEqual(undoPin(twice), once);
  assert.deepEqual(undoPin(once), google);
  assert.deepEqual(undoPin(google), google);
});

test('volver al punto de Google deshace todos los movimientos', () => {
  assert.deepEqual(resetPin(twice), google);
  assert.deepEqual(resetPin(google), google);
});
