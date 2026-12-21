import assert from 'node:assert/strict';
import test from 'node:test';

import type { PlantMovement } from '../../geocercas/tipos/plant-movement.types';
import type { TripRecord } from '../tipos/trip.types';
import {
  addFleetTrucks,
  buildTruckDays, countByPlace, filterTruckDays, tripDurationSeconds, truckDayMetrics, truckSubtitle,
  type TruckTrip,
} from './truck-day.utils';

function trip(overrides: Partial<TripRecord>): TripRecord {
  return {
    idRecorrido: 1, idVehiculo: 10, placa: 'BXV-786', idSede: 1, sedeNombre: 'Planta Huachipa',
    fechaInicioUtc: '2026-12-19T12:39:00.000Z', fechaFinUtc: '2026-12-19T15:41:00.000Z',
    duracionSegundos: 10_920, distanciaObservadaM: 14_300, cantidadPuntos: 300, cantidadGaps: 0,
    coberturaGpsPct: 96.9, cantidadParadas: 8, duracionParadasSeg: 1_800, estado: 'FINALIZADO',
    versionAlgoritmo: 'v', fechaProcesamientoUtc: '2026-12-19T16:00:00.000Z', origenObservado: true,
    ...overrides,
  };
}

function movement(plate: string, place: PlantMovement['place'], kind: PlantMovement['kind'] = 'CAMION'): PlantMovement {
  return {
    vehicleId: 99, plate, kind, model: null, assignedPlate: null, sedeId: 1, sedeName: 'Planta Huachipa',
    place, lastReadingAt: '2026-12-19T20:00:00.000Z', trips: [],
  };
}

const time = (iso: string | null) => (iso ? iso.slice(11, 16) : '--:--');

const bxv = [
  trip({ idRecorrido: 1 }),
  trip({ idRecorrido: 2, fechaInicioUtc: '2026-12-19T16:02:00.000Z', fechaFinUtc: '2026-12-19T17:40:00.000Z', distanciaObservadaM: 19_800, cantidadParadas: 2 }),
  trip({ idRecorrido: 3, fechaInicioUtc: '2026-12-19T20:07:00.000Z', fechaFinUtc: null, duracionSegundos: null, distanciaObservadaM: 1_300, cantidadParadas: 0, estado: 'EN_CURSO' }),
];

test('una tarjeta por camión con sus recorridos numerados, el más reciente primero', () => {
  const [day] = buildTruckDays(bxv, []);
  assert.equal(day.plate, 'BXV-786');
  assert.deepEqual(day.trips.map((t) => [t.trip.idRecorrido, t.number]), [[3, 3], [2, 2], [1, 1]]);
  assert.equal(day.totalKm.toFixed(1), '35.4');
  assert.equal(day.totalStops, 10);
  assert.equal(day.lastDeparture, '2026-12-19T20:07:00.000Z');
  assert.equal(day.lastReturn, '2026-12-19T17:40:00.000Z');
  assert.equal(day.place, 'FUERA');
  assert.equal(day.phase, 'EN_RECORRIDO');
  assert.equal(truckSubtitle(day, time), 'Salida 20:07 · 3 recorridos');
});

test('la geocerca decide si está en planta; incluye camiones que no salieron y excluye celulares', () => {
  const days = buildTruckDays(
    [trip({ placa: 'BPK-838', idRecorrido: 7 }), trip({ placa: 'CEL-123', idRecorrido: 8 })],
    [movement('BPK-838', 'CERCA'), movement('ABC-111', 'PLANTA'), movement('CEL-123', 'RUTA', 'CELULAR'), movement('ZZZ-999', 'RUTA')],
  );
  assert.deepEqual(days.map((d) => [d.plate, d.place, d.phase]), [
    ['ZZZ-999', 'FUERA', 'EN_RECORRIDO'],
    ['BPK-838', 'PLANTA', 'RETORNO'],
    ['ABC-111', 'PLANTA', 'EN_PLANTA'],
  ]);
  assert.deepEqual(countByPlace(days), { total: 3, outside: 1, plant: 2 });
  assert.equal(truckSubtitle(days[1], time), 'Retorno 15:41 · 1 recorrido');
  assert.equal(truckSubtitle(days[2], time), 'Sin salidas');
});

test('filtra por ubicación y por placa o sede', () => {
  const days = buildTruckDays(bxv, [movement('BXV-786', 'RUTA'), movement('ABC-111', 'PLANTA')]);
  assert.deepEqual(filterTruckDays(days, 'outside', '').map((d) => d.plate), ['BXV-786']);
  assert.deepEqual(filterTruckDays(days, 'plant', '').map((d) => d.plate), ['ABC-111']);
  assert.deepEqual(filterTruckDays(days, 'all', 'abc').map((d) => d.plate), ['ABC-111']);
  assert.equal(filterTruckDays(days, 'all', 'huachipa').length, 2);
});

test('la duración de un recorrido en curso se cuenta hasta ahora', () => {
  const now = Date.parse('2026-12-19T20:37:00.000Z');
  assert.equal(tripDurationSeconds(bxv[2], now), 1_800);
  assert.equal(tripDurationSeconds(bxv[0], now), 10_920);
});

test('métricas del día: tiempo fuera de planta y cobertura ponderada', () => {
  const trip = (seconds: number, coberturaGpsPct: number) => ({
    trip: { duracionSegundos: seconds, fechaFinUtc: '2026-12-19T15:00:00Z', fechaInicioUtc: '2026-12-19T08:00:00Z', coberturaGpsPct },
    number: 1,
  }) as unknown as TruckTrip;
  const metrics = truckDayMetrics({ trips: [trip(3_600, 100), trip(10_800, 90)], totalKm: 64.4, totalStops: 14 }, Date.now());
  assert.equal(metrics.outsideSeconds, 14_400);
  assert.equal(metrics.coveragePct, 92.5);
  assert.equal(truckDayMetrics({ trips: [], totalKm: 0, totalStops: 0 }, Date.now()).coveragePct, null);
});

test('agrega los camiones del GPS sin actividad en la fecha; sin ubicación no cuentan como en planta', () => {
  const base = addFleetTrucks([], [{ plate: 'ZZZ-111', place: 'PLANTA' }]);
  const days = addFleetTrucks(base, [
    { plate: 'zzz-111 ', place: 'FUERA' },
    { plate: 'BBB-222', place: null },
    { plate: 'CEL-0001', place: 'PLANTA' },
  ]);
  assert.deepEqual(days.map((day) => day.plate), ['ZZZ-111', 'BBB-222']);
  assert.deepEqual(countByPlace(days), { total: 2, outside: 0, plant: 1 });
  assert.deepEqual(filterTruckDays(days, 'plant', '').map((day) => day.plate), ['ZZZ-111']);
});
