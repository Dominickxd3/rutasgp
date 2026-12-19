import assert from 'node:assert/strict';
import test from 'node:test';

import { findCompanion, travelTogetherPct, type TruckTrack } from './phone-companion';
import type { TrackPoint } from './track-comparison';

/** Lecturas cada `step` segundos; `north` da los metros al norte en cada instante. */
const track = (step: number, until: number, north: (seconds: number) => number, east = 0): TrackPoint[] =>
  Array.from({ length: until / step + 1 }, (_, i) => ({
    latitude: -12 + north(i * step) / 111_320,
    longitude: -77 + east / 108_900,
    time: 1_763_450_000_000 + i * step * 1_000,
    speedKmh: null,
  }));
const leavesAt = (start: number) => (seconds: number) => Math.max(0, seconds - start) * 10;
const still = () => 0;
const truck = (vehicleId: number, plate: string, points: TrackPoint[]): TruckTrack => ({ vehicleId, plate, points });

test('el camión salió y su celular se quedó en la base', () => {
  // Caso real CJT-915, 19/12/2026: juntos toda la mañana y separados desde la salida
  const result = findCompanion(track(120, 7_200, still), [
    truck(19, 'CJT-915', track(30, 7_200, leavesAt(6_000))), truck(5, 'CNK-742', track(30, 7_200, still)),
  ], 19);
  assert.equal(result.status, 'SE_QUEDO');
  assert.equal(result.vehicleId, null);
  assert.ok(Date.parse(result.separatedAt!) - 1_763_450_000_000 <= 6_180_000);
});

test('el celular salió con un camión distinto del asignado', () => {
  const result = findCompanion(track(10, 3_600, leavesAt(1_200)), [
    truck(19, 'CJT-915', track(30, 3_600, still)), truck(5, 'CNK-742', track(60, 3_600, leavesAt(1_200), 20)),
  ], 19);
  assert.equal(result.status, 'OTRO_CAMION');
  assert.equal(result.plate, 'CNK-742');
  assert.ok(result.matchPct! > 90);
});

test('el celular viaja con su camión', () => {
  const result = findCompanion(track(10, 3_600, leavesAt(600)), [
    truck(19, 'CJT-915', track(120, 3_600, leavesAt(600))),
  ], 19);
  assert.equal(result.status, 'CON_ASIGNADO');
  assert.equal(travelTogetherPct(track(10, 3_600, leavesAt(600)), track(120, 3_600, leavesAt(600))), 100);
  assert.equal(travelTogetherPct(track(120, 3_600, still), track(30, 3_600, leavesAt(1_800)))! < 15, true);
});

test('no afirma nada si dos camiones van en caravana o si nadie salió', () => {
  const caravan = [truck(1, 'AAA-111', track(30, 3_600, leavesAt(600))), truck(2, 'BBB-222', track(30, 3_600, leavesAt(600), 30))];
  assert.equal(findCompanion(track(10, 3_600, leavesAt(600)), caravan, null).status, 'SIN_EVIDENCIA');
  const parked = [truck(19, 'CJT-915', track(30, 3_600, still))];
  assert.equal(findCompanion(track(120, 3_600, still), parked, 19).status, 'SIN_EVIDENCIA');
});

test('los saltos de señal de un celular bajo techo no son un viaje', () => {
  // Caso real ABM-745, 14/12/2026: saltos de 200 m en la base mientras BWF-790 maniobraba allí
  const jumping = track(60, 3_600, (seconds) => (Math.floor(seconds / 180) % 2) * 220);
  const result = findCompanion(jumping, [truck(9, 'BWF-790', jumping)], 2);
  assert.equal(result.status, 'SIN_EVIDENCIA');
  assert.equal(result.plate, null);
});
