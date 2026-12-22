import assert from 'node:assert/strict';
import test from 'node:test';

import type { AccessEvent } from '../servicios/access.service';
import { accuracyRing, locationSummary, locationText } from './access-location';

const event = (extra: Partial<AccessEvent>) => ({ action: 'INGRESO', origin: 'WEB', at: '2026-12-22T15:00:00Z', location: null, ...extra }) as AccessEvent;

test('el margen de error es un anillo cerrado con el radio pedido', () => {
  const ring = accuracyRing(-12, -77, 111_320);
  assert.deepEqual(ring[0], ring.at(-1));
  assert.ok(Math.abs(Math.max(...ring.map(([, lat]) => lat)) + 11) < 1e-9);
});

test('siempre dice de dónde salió el punto, o por qué no hay', () => {
  const point = { latitude: -12, longitude: -77, at: '2026-12-22T15:04:00Z' };
  assert.match(locationText(event({ location: { ...point, accuracyM: 2500, source: 'NAVEGADOR' } })), /margen de 2\.5 km/);
  assert.match(locationText(event({ origin: 'APP', location: { ...point, accuracyM: null, source: 'GPS_CELULAR' } })), /a 4 min/);
  assert.match(locationText(event({})), /no la compartió/);
  assert.match(locationText(event({ detail: 'Con Google · Sin ubicación: el equipo tardó demasiado en obtenerla' })), /^Sin ubicación: el equipo tardó/);
  assert.match(locationText(event({ origin: 'APP' })), /no envió su GPS/);
});

test('la tabla resume el punto y no muestra lugar en las decisiones del administrador', () => {
  const location = { latitude: -12.0028258, longitude: -76.996296, accuracyM: 60, source: 'NAVEGADOR' as const, at: '2026-12-22T15:00:00Z' };
  assert.deepEqual(locationSummary(event({ location })), { title: '-12.00283, -76.99630', note: 'Margen de 60 m' });
  assert.deepEqual(locationSummary(event({})), { title: 'Sin ubicación', note: 'No se compartió' });
  assert.equal(locationSummary(event({ action: 'APROBADA' })), null);
});
