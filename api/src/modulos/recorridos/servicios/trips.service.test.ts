import assert from 'node:assert/strict';
import test from 'node:test';

import { detectTripStops, summarizeTripPoints } from '../utilidades/trip-metrics';
import type { PositionPoint } from '../tipos/trip.types';
import { TripsService } from './trips.service';

test('detectStops identifica una parada de más de 180 segundos en radio menor a 40 metros', () => {

  const baseDate = new Date('2026-10-30T18:00:00Z');
  const points: PositionPoint[] = [
    // Movimiento inicial
    { id: 1, latitude: -12.000, longitude: -77.000, speed: 30, engine: 'Encendido', heading: 0, gpsDate: new Date(baseDate.getTime()) },
    { id: 2, latitude: -12.010, longitude: -77.010, speed: 25, engine: 'Encendido', heading: 0, gpsDate: new Date(baseDate.getTime() + 60_000) },
    // Parada: 4 minutos estacionado en el mismo punto (velocidad 0)
    { id: 3, latitude: -12.015, longitude: -77.015, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date(baseDate.getTime() + 120_000) },
    { id: 4, latitude: -12.01501, longitude: -77.01501, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date(baseDate.getTime() + 240_000) },
    { id: 5, latitude: -12.01502, longitude: -77.01501, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date(baseDate.getTime() + 360_000) },
    // Reanuda marcha
    { id: 6, latitude: -12.025, longitude: -77.025, speed: 35, engine: 'Encendido', heading: 0, gpsDate: new Date(baseDate.getTime() + 420_000) },
  ];

  const stops = detectTripStops(points, 40, 180);
  assert.equal(stops.length, 1);
  assert.equal(stops[0].durationSeconds, 240); // 360s - 120s = 240s
  assert.ok(stops[0].radiusMeters <= 40);
});

test('detectStops agrupa latidos periódicos de 5 min con motor detenido como una parada continua', () => {

  const baseDate = new Date('2026-10-30T18:30:00Z');
  const points: PositionPoint[] = [
    { id: 1, latitude: -12.09105, longitude: -77.03666, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date(baseDate.getTime()) },
    { id: 2, latitude: -12.09105, longitude: -77.03666, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date(baseDate.getTime() + 300_000) }, // +5 min
    { id: 3, latitude: -12.09105, longitude: -77.03666, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date(baseDate.getTime() + 600_000) }, // +10 min
    { id: 4, latitude: -12.09105, longitude: -77.03666, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date(baseDate.getTime() + 900_000) }, // +15 min
  ];

  const stops = detectTripStops(points, 40, 180);
  assert.equal(stops.length, 1);
  assert.equal(stops[0].durationSeconds, 900); // 15 minutos en el mismo lugar
});

test('detectStops no inventa una parada durante dos horas sin cobertura', () => {
  const points: PositionPoint[] = [
    { id: 1, latitude: -12.09, longitude: -77.03, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date('2026-10-30T10:00:00Z') },
    { id: 2, latitude: -12.09, longitude: -77.03, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date('2026-10-30T12:00:00Z') },
  ];
  assert.equal(detectTripStops(points, 40, 180).length, 0);
});

test('detectStops rechaza una lectura detenida aislada', () => {
  const points: PositionPoint[] = [
    { id: 1, latitude: -12, longitude: -77, speed: 25, engine: 'Encendido', heading: 0, gpsDate: new Date('2026-10-30T10:00:00Z') },
    { id: 2, latitude: -12.01, longitude: -77.01, speed: 0, engine: 'Encendido', heading: 0, gpsDate: new Date('2026-10-30T10:01:00Z') },
    { id: 3, latitude: -12.02, longitude: -77.02, speed: 30, engine: 'Encendido', heading: 0, gpsDate: new Date('2026-10-30T10:02:00Z') },
  ];
  assert.equal(detectTripStops(points, 40, 180).length, 0);
});

test('detectStops evalúa evidencia técnica y confianza para Machine Learning', () => {
  const base = new Date('2026-10-30T10:00:00Z');

  // Caso 1: Parada con lecturas continuas cada 30 segundos (Confianza Alta, PARADA_OBSERVADA)
  const continuousPoints: PositionPoint[] = Array.from({ length: 10 }, (_, i) => ({
    id: i + 1,
    latitude: -12.015,
    longitude: -77.015,
    speed: 0,
    engine: 'Detenido',
    heading: 0,
    gpsDate: new Date(base.getTime() + i * 30_000), // cada 30s
  }));

  const stopObs = detectTripStops(continuousPoints, 40, 180);
  assert.equal(stopObs.length, 1);
  assert.equal(stopObs[0].confidence, 'ALTA');
  assert.equal(stopObs[0].detectionType, 'OBSERVADA');
  assert.equal(stopObs[0].locationType, 'OTRA');
  assert.equal(stopObs[0].distinctCoordinates, 1);
  assert.equal(stopObs[0].hasRepeatedCoordinates, true);
  assert.equal(stopObs[0].distinctGpsTimestamps, 10);
  assert.equal(stopObs[0].maxGapSeconds, 30);
  assert.equal(stopObs[0].coverageRatioPct, 100);
  assert.equal(stopObs[0].engineState, 'Detenido');

  // Caso 2: Parada con intervalo prolongado de 5 min (Confianza Baja, PARADA_PROBABLE)
  const heartbeatPoints: PositionPoint[] = [
    { id: 1, latitude: -12.015, longitude: -77.015, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date(base.getTime()) },
    { id: 2, latitude: -12.015, longitude: -77.015, speed: 0, engine: 'Detenido', heading: 0, gpsDate: new Date(base.getTime() + 301_000) },
  ];
  const stopProb = detectTripStops(heartbeatPoints, 40, 180);
  assert.equal(stopProb.length, 1);
  assert.equal(stopProb[0].confidence, 'BAJA');
  assert.equal(stopProb[0].detectionType, 'PROBABLE');
  assert.equal(stopProb[0].maxGapSeconds, 301);
});

const openTripRow = {
  idRecorrido: '1', idVehiculo: 7, placa: 'BLH-779', fechaInicioUtc: new Date(), fechaFinUtc: null, estado: 'EN_CURSO',
  distanciaObservadaM: 109.97, cantidadPuntos: 4, cantidadParadas: 0, coberturaGpsPct: 100, fechaProcesamientoUtc: new Date(),
};

function serviceWith(points: object[], trip: object = {}) {
  const queries: string[] = [];
  const request = { input: () => request, query: async (text: string) => {
    queries.push(text);
    return { recordset: queries.length === 1 ? [{ ...openTripRow, ...trip }] : points };
  } };
  return { queries, service: new TripsService({ pool: Promise.resolve({ request: () => request }) } as any) };
}

const reading = (secondsAgo: number, latitude: number, speed: number) => ({
  tripId: '1', id: 9_999 - secondsAgo, latitude, longitude: -77, speed, engine: 'Encendido', heading: 0,
  gpsDate: new Date(Date.now() - secondsAgo * 1_000),
});

test('un recorrido abierto se calcula con todas sus lecturas y sin escribir en la base', async () => {
  const { service, queries } = serviceWith([
    reading(600, -12, 40), reading(570, -12.01, 40),
    reading(540, -12.02, 0), reading(420, -12.02, 0), reading(300, -12.02, 0),
    reading(270, -12.03, 40),
  ]);
  const [trip] = await service.getTrips();
  assert.equal(trip.cantidadPuntos, 6);
  assert.equal(trip.cantidadParadas, 1);
  assert.equal(trip.duracionParadasSeg, 240);
  assert.ok(Math.abs(trip.distanciaObservadaM! - 3_336) < 5);
  assert.equal(trip.estado, 'EN_CURSO');
  assert.equal(trip.desfaseRelojMin, null);
  assert.ok(queries.every((text) => !/\b(INSERT|UPDATE|DELETE|MERGE)\b/i.test(text)));
});

test('un recorrido abierto sin señal por más de dos horas deja de figurar en ruta', async () => {
  const points = [reading(9_000, -12, 40), reading(8_970, -12.01, 40)];
  assert.equal((await serviceWith(points).service.getTrips())[0].estado, 'INCOMPLETO');
  assert.equal((await serviceWith(points).service.getTrips({ estado: 'EN_CURSO' })).length, 0);
});

test('corrige la salida y el día de un GPS adelantado 8 horas', async () => {
  // Salida real 18:00 de Lima del 19/12; guardada como 02:00 del 20/12
  const { service } = serviceWith([], { fechaInicioUtc: new Date('2026-12-20T07:00:00Z'), adelantoSeg: 28_847 });
  const [trip] = await service.getTrips({ date: '2026-12-19' });
  assert.equal(trip.fechaInicioUtc, '2026-12-19T23:00:00.000Z');
  assert.equal(trip.desfaseRelojMin, 480);
  const other = serviceWith([], { fechaInicioUtc: new Date('2026-12-20T07:00:00Z'), adelantoSeg: 28_847 });
  assert.equal((await other.service.getTrips({ date: '2026-12-20' })).length, 0);
});

test('un GPS adelantado sin señal por más de dos horas tampoco figura en ruta', async () => {
  const { service } = serviceWith([reading(-19_800, -12, 40), reading(-19_770, -12, 40)], { adelantoSeg: 28_800 });
  assert.equal((await service.getTrips())[0].estado, 'INCOMPLETO');
});

test('summarizeTripPoints descuenta los cortes en movimiento, no los latidos en reposo', () => {
  const at = (seconds: number, latitude: number, speed: number): PositionPoint =>
    ({ id: seconds, latitude, longitude: -77, speed, engine: null, heading: 0, gpsDate: new Date(seconds * 1_000) });
  const summary = summarizeTripPoints([at(0, -12, 0), at(300, -12, 0), at(600, -12.02, 40)]);
  assert.equal(summary.gapCount, 1);
  assert.equal(summary.coveragePct, 50);
  assert.ok(Math.abs(summary.gapDistanceMeters - 2_224) < 5);
});
