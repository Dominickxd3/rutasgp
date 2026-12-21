import test from 'node:test';
import assert from 'node:assert/strict';

import { buildTimeline, orderedStops, positionAt, stopAt, timelinePercent } from './trip-playback';

const at = (minute: number) => `2026-12-19T13:${String(minute).padStart(2, '0')}:00Z`;
const point = (id: number, minute: number, latitude: number) => ({
  id, latitude, longitude: -77, speed: 30, engine: null, heading: 90, gpsDate: at(minute),
});
const stop = (start: number, end: number) => ({ start: at(start), end: at(end), seconds: (end - start) * 60, latitude: 0, longitude: 0 });

const timeline = buildTimeline({
  points: [point(1, 0, -12), point(2, 1, -12.002), point(3, 20, -12.05), point(4, 21, -12.052)],
  gaps: [{ from: at(1), to: at(20), seconds: 1_140 }],
  stops: [stop(21, 30), stop(0, 1)],
})!;

test('entre lecturas normales el vehículo avanza en línea recta', () => {
  const half = positionAt(timeline, Date.parse('2026-12-19T13:00:30Z'));
  assert.equal(half.signal, 'gps');
  assert.ok(Math.abs(half.lat + 12.001) < 1e-9);
});

test('durante un corte GPS no se inventan posiciones', () => {
  const during = positionAt(timeline, Date.parse(at(10)));
  assert.equal(during.signal, 'sin-senal');
  assert.equal(during.lat, -12.002); // última lectura real
  assert.equal(during.speed, null);
});

test('las paradas se numeran en orden cronológico', () => {
  assert.deepEqual(timeline.stops.map((item) => item.number), [1, 2]);
  assert.equal(timeline.stops[0].from, Date.parse(at(0)));
  assert.equal(stopAt(timeline, Date.parse(at(25))), 2);
  assert.equal(orderedStops([stop(5, 6), stop(1, 2)])[0].start, at(1));
});

test('posición en la barra del reproductor', () => {
  assert.equal(timelinePercent(timeline, timeline.start), 0);
  assert.equal(timelinePercent(timeline, timeline.end + 1), 100);
  assert.ok(Math.abs(timelinePercent(timeline, Date.parse(at(1))) - (100 / 21)) < 1e-9);
});
