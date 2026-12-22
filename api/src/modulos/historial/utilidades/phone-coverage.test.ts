import assert from 'node:assert/strict';
import test from 'node:test';

import type { TrackPoint } from '../../dispositivosMoviles/utilidades/track-comparison';
import { phoneReadingsForGap, summarizeCoverage } from './phone-coverage';

/** 0,001° de latitud ≈ 111 m. */
const at = (seconds: number, latitude: number, speedKmh = 30): TrackPoint =>
  ({ latitude, longitude: -77, time: seconds * 1_000, speedKmh });
const phoneTrack = (from: number, to: number, step = 10) =>
  Array.from({ length: (to - from) / step + 1 }, (_, i) => at(from + i * step, -12 - (from + i * step) * 0.00001));

const before = at(0, -12);
const after = at(600, -12.006);

test('el celular que iba en el camión cubre el corte', () => {
  const readings = phoneReadingsForGap(before, after, phoneTrack(-60, 660));
  assert.equal(readings?.length, 61);
  assert.equal(readings?.[0].time, 0);
});

test('no cubre si el celular estaba lejos, sin datos o con su propio corte', () => {
  const away = phoneTrack(0, 600).map((point) => ({ ...point, longitude: -77.003 }));
  assert.equal(phoneReadingsForGap(before, after, away), null);
  assert.equal(phoneReadingsForGap(before, after, []), null);
  assert.equal(phoneReadingsForGap(before, after, phoneTrack(0, 300)), null);
  const cut = phoneTrack(0, 600).filter((point) => point.time < 100_000 || point.time > 400_000);
  assert.equal(phoneReadingsForGap(before, after, cut), null);
});

test('un celular quieto que reporta poco no se toma como un corte', () => {
  const parked = [at(0, -12, 0), at(10, -12, 0), at(900, -12, 0), at(910, -12, 0)];
  assert.equal(phoneReadingsForGap(before, at(910, -12, 0), parked)?.length, 4);
});

test('la cobertura separa la señal del camión de la que aporta el celular', () => {
  const points = [before, after, at(700, -12.007), at(1_000, -12.02)];
  const covered = new Map([[before.time, phoneTrack(0, 600)]]);
  const summary = summarizeCoverage(points, covered, 180);
  assert.equal(summary?.cuts, 2);
  assert.equal(summary?.coveredCuts, 1);
  assert.equal(summary?.truckPct, 10);
  assert.equal(summary?.withPhonePct, 70);
  assert.ok(Math.abs(summary!.phoneMeters - 667) < 15);
});
