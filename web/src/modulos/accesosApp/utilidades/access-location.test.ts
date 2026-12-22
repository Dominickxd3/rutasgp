import assert from 'node:assert/strict';
import test from 'node:test';

import type { AccessEvent } from '../servicios/access.service';
import { accuracyRing, locationText } from './access-location';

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
  assert.match(locationText(event({ origin: 'APP' })), /no envió su GPS/);
});
