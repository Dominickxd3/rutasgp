import assert from 'node:assert/strict';
import test from 'node:test';

import type { TrackPoint } from '../utilidades/track-comparison';
import { MobileTrackingService } from './mobile-tracking.service';
import { limaTodayStart } from '../utilidades/lima-day';

type Road = { road: Array<{ kind: string }> | null; roadPending: boolean };
type RoadFor = (vehicleId: number, points: TrackPoint[], matchRoads: boolean) => Promise<Road>;

/** Recorrido en línea recta hacia el norte: una lectura cada 30 s, unos 110 m entre cada una. */
function drive(startMs: number, count: number, startLat = -12.1): TrackPoint[] {
  return Array.from({ length: count }, (_, i) => ({
    latitude: startLat + i * 0.001,
    longitude: -77.0,
    time: startMs + i * 30_000,
    speedKmh: 40,
  }));
}

function service(osrm: { matchSegments: (segments: unknown[][]) => Promise<unknown[]> }) {
  const tracking = new MobileTrackingService({} as never, osrm as never);
  const roadFor = (tracking as unknown as { roadFor: RoadFor }).roadFor.bind(tracking);
  return roadFor;
}

const T0 = Date.UTC(2026, 11, 20, 13, 0);

test('un tramo terminado se ajusta una sola vez; solo se vuelve a ajustar el que crece', async () => {
  const calls: number[] = [];
  const roadFor = service({
    matchSegments: async (segments) => {
      calls.push(segments[0].length);
      return [{ coordinates: [[0, 0], [1, 1]], kind: 'matched', confidence: 0.9 }];
    },
  });
  // Dos tramos separados por 10 minutos sin lecturas
  const first = drive(T0, 10);
  const second = drive(T0 + 20 * 60_000, 5, -12.0);

  const a = await roadFor(7, [...first, ...second], true);
  assert.equal(calls.length, 2);
  assert.equal(a.roadPending, false);

  // Llega una lectura más: solo el segundo tramo cambia
  const b = await roadFor(7, [...first, ...second, ...drive(T0 + 20 * 60_000 + 150_000, 1, -11.995)], true);
  assert.equal(calls.length, 3);
  assert.equal(b.roadPending, false);
  assert.ok(b.road!.every((part) => part.kind === 'matched'));

  // Las mismas lecturas otra vez: nada que ajustar
  await roadFor(7, [...first, ...second, ...drive(T0 + 20 * 60_000 + 150_000, 1, -11.995)], true);
  assert.equal(calls.length, 3);
});

test('sin pedir ajuste responde con lo ya ajustado y marca pendiente lo que falta', async () => {
  const roadFor = service({ matchSegments: async () => [{ coordinates: [[0, 0], [1, 1]], kind: 'matched', confidence: 1 }] });
  const points = drive(T0, 10);
  const before = await roadFor(3, points, false);
  assert.equal(before.roadPending, true);
  assert.ok(before.road!.every((part) => part.kind === 'estimated'));

  await roadFor(3, points, true);
  const after = await roadFor(3, points, false);
  assert.equal(after.roadPending, false);
  assert.equal(after.road![0].kind, 'matched');
});

test('si OSRM no ajusta un tramo, queda estimado y no se queda «pendiente» para siempre', async () => {
  let calls = 0;
  const roadFor = service({ matchSegments: async () => { calls += 1; return []; } });
  const points = drive(T0, 10);
  const first = await roadFor(5, points, true);
  assert.equal(first.roadPending, false);
  assert.equal(first.road![0].kind, 'estimated');
  // No se reintenta en cada consulta
  await roadFor(5, points, true);
  assert.equal(calls, 1);
});

test('el día de hoy empieza a las 00:00 de Lima', () => {
  // 20/12 03:00 UTC = 19/12 22:00 en Lima
  assert.equal(limaTodayStart(new Date('2026-12-20T03:00:00Z')).toISOString(), '2026-12-19T05:00:00.000Z');
  assert.equal(limaTodayStart(new Date('2026-12-20T05:00:00Z')).toISOString(), '2026-12-20T05:00:00.000Z');
  assert.equal(limaTodayStart(new Date('2026-12-20T23:59:00Z')).toISOString(), '2026-12-20T05:00:00.000Z');
});
