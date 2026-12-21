import assert from 'node:assert/strict';
import test from 'node:test';

import type { Geofence } from '../tipos/geofence.types';
import { sedeOf, unitsBySede } from './units-by-area';

// 0.00001° de latitud ≈ 1,1 m
const sede = (latitude: number, radius = 50): Geofence => ({ shape: 'circle', latitude, longitude: -77, radius });
const unit = (latitud: number, velocidad = 0) => ({ latitud, longitud: -77, velocidad });

test('estacionado a pocos metros del borde sigue en la sede; lejos o en movimiento, no', () => {
  const a = sede(-12);
  assert.equal(sedeOf(unit(-12.0005), [a]), a); // a unos 6 m del borde
  assert.equal(sedeOf(unit(-12.0005, 20), [a]), null); // pasa por la calle
  assert.equal(sedeOf(unit(-12, 20), [a]), a); // dentro, aunque se mueva
  assert.equal(sedeOf(unit(-12.001), [a]), null); // a unos 60 m del borde
});

test('entre dos sedes vecinas cuenta solo en la más cercana', () => {
  const [a, b] = [sede(-12), sede(-12.0012)];
  const groups = unitsBySede([unit(-12), unit(-12.0005), unit(-12.0007)], [a, b]);
  assert.equal(groups.get(a)?.length, 2);
  assert.equal(groups.get(b)?.length, 1);
});
