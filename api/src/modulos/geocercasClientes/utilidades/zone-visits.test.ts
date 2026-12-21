import assert from 'node:assert/strict';
import test from 'node:test';

import { insideZone, zoneBounds, zoneVisits } from './zone-visits';

const circle = { shape: 'circle' as const, latitude: -12, longitude: -77, radius: 100 };
const at = (minute: number, lat = -12) => ({ vehicleId: 7, plate: 'AFT-758', latitude: lat, longitude: -77,
  time: new Date(Date.UTC(2026, 11, 20, 15, minute)) });

test('una lectura a 200 m de un círculo de 100 m está fuera', () => {
  assert.equal(insideZone(circle, { latitude: -12, longitude: -77 }), true);
  assert.equal(insideZone(circle, { latitude: -12.0018, longitude: -77 }), false);
  const box = zoneBounds(circle);
  assert.ok(box.minLat < -12.0008 && box.maxLat > -11.9992);
});

test('agrupa lecturas en visitas y separa por huecos de más de 20 minutos', () => {
  const visits = zoneVisits(circle, [at(0), at(5), at(9), at(30), at(32), at(20, -12.01)], new Date(Date.UTC(2026, 11, 21, 5)));
  assert.equal(visits.length, 2);
  assert.deepEqual(visits.map((v) => v.dwellSeconds), [120, 540]);
  assert.equal(visits[1].readings, 3);
  assert.equal(visits[0].open, false);
});

test('si la última lectura es reciente, la visita sigue abierta', () => {
  const [visit] = zoneVisits(circle, [at(0), at(2)], new Date(Date.UTC(2026, 11, 20, 15, 6)));
  assert.equal(visit.open, true);
});
