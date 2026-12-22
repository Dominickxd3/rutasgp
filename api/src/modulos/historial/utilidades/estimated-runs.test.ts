import assert from 'node:assert/strict';
import test from 'node:test';

import type { RoadSegment } from '../../ajusteVial/servicios/osrm.service';
import type { TrackPoint } from '../../dispositivosMoviles/utilidades/track-comparison';
import { estimatedRuns, replaceRuns, splitRun, travelsWithTruck } from './estimated-runs';

const part = (kind: RoadSegment['kind'], from?: number, to?: number): RoadSegment =>
  ({ kind, from, to, confidence: null, coordinates: [[-77, -12], [-77.001, -12]] });
const at = (seconds: number, longitude = -77): TrackPoint =>
  ({ latitude: -12 - seconds * 0.0001, longitude, time: seconds * 1_000, speedKmh: 30 });

test('agrupa los estimados seguidos con sus empalmes y no cruza un corte de señal', () => {
  const runs = estimatedRuns([
    part('matched', 0, 10), part('estimated', 10, 10), part('estimated', 10, 20),
    part('estimated', 500, 600), part('matched', 600, 700), part('estimated', 700, 700), part('estimated'),
  ]);
  assert.deepEqual(runs, [{ first: 1, last: 2, from: 10, to: 20 }, { first: 3, last: 3, from: 500, to: 600 }]);
});

test('un grupo se puede cubrir por partes', () => {
  const segments = [part('estimated', 10, 20), part('estimated', 20, 20), part('estimated', 20, 30)];
  const [run] = estimatedRuns(segments);
  assert.deepEqual(splitRun(run, segments).map((item) => item.first), [0, 2]);
});

test('solo reemplaza los grupos que el celular pudo cubrir', () => {
  const segments = [part('matched', 0, 10), part('estimated', 10, 20), part('estimated', 20, 30), part('estimated', 90, 99)];
  const [covered] = estimatedRuns(segments);
  const phone = { ...part('matched', 10, 30), role: 'phone-cover' as const };
  assert.deepEqual(replaceRuns(segments, new Map([[covered, [phone]]])), [segments[0], phone, segments[3]]);
});

test('el celular debe acompañar al camión dentro del tramo, no solo en los extremos', () => {
  const truck = [0, 30, 60, 90].map((seconds) => at(seconds));
  const phone = Array.from({ length: 10 }, (_, index) => at(index * 10));
  assert.equal(travelsWithTruck(truck, phone), true);
  assert.equal(travelsWithTruck(truck, phone.map((point) => ({ ...point, longitude: -77.01 }))), false);
  assert.equal(travelsWithTruck(truck, []), false);
});
