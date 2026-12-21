import assert from 'node:assert/strict';
import test from 'node:test';

import { buildTimeline, followRoad, positionAt } from './trip-playback';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 21, 13, minute)).toISOString();
const timelineOf = (places: Array<[number, number]>) => buildTimeline({
  points: places.map(([longitude, latitude], index) => ({
    id: index, latitude, longitude, speed: 30, engine: null, heading: null, gpsDate: at(index) })),
  gaps: [], stops: [],
})!;
const half = (minute: number) => Date.parse(at(minute)) + 30_000;
const road = (coordinates: Array<[number, number]>) => [{ coordinates, kind: 'matched' as const, confidence: 1 }];

test('en una esquina el camión sigue la calle y no corta camino', () => {
  // Va al este y dobla al norte; las lecturas quedan a ambos lados de la esquina
  const street: Array<[number, number]> = [[0, 0], [0.004, 0], [0.004, 0.004]];
  const timeline = timelineOf([[0.001, 0.0001], [0.004, 0.003]]);
  const straight = positionAt(timeline, half(0));
  const followed = positionAt(followRoad(timeline, road(street)), half(0));
  assert.ok(straight.lng < 0.003 && straight.lat > 0.001); // cruzando la manzana
  assert.ok(Math.abs(followed.lng - 0.004) < 1e-5 || Math.abs(followed.lat) < 1e-5);
});

test('ida y vuelta por la misma calle: avanza en orden y no salta entre pasadas', () => {
  const timeline = followRoad(timelineOf([[0.001, 0], [0.003, 0], [0.005, 0], [0.003, 0], [0.001, 0]]),
    road([[0, 0], [0.005, 0], [0, 0]]));
  const along = timeline.road!.readings.map((reading) => reading!.along);
  assert.deepEqual([...along].sort((a, b) => a - b), along);
  assert.ok(Math.abs(positionAt(timeline, half(2)).lng - 0.004) < 1e-5);
});

test('una lectura lejos de la línea se muestra donde se midió', () => {
  const timeline = followRoad(timelineOf([[0.001, 0], [0.002, 0.01]]), road([[0, 0], [0.005, 0]]));
  assert.equal(timeline.road!.readings[1], null);
  assert.equal(positionAt(timeline, Date.parse(at(1))).lat, 0.01);
});

test('sin línea ajustada se usa la línea recta entre lecturas', () => {
  const timeline = followRoad(timelineOf([[0, 0], [0.002, 0]]), undefined);
  assert.ok(Math.abs(positionAt(timeline, half(0)).lng - 0.001) < 1e-9);
});
