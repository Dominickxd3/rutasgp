import assert from 'node:assert/strict';
import test from 'node:test';

import { correctFutureClock } from '../../../utilidades/format';
import { groupTripsByPlate, noSignalKilometers, numberTripsByPlate } from './trip-status.utils';

test('numera las salidas de un camión en orden de hora y omite las únicas', () => {
  const labels = numberTripsByPlate([
    { idRecorrido: 21517, placa: 'BWF-790', fechaInicioUtc: '2026-12-19T14:09:17.000Z' },
    { idRecorrido: 21496, placa: 'BWF-790', fechaInicioUtc: '2026-12-19T10:46:47.000Z' },
    { idRecorrido: 21500, placa: 'BLH-779', fechaInicioUtc: '2026-12-19T11:25:20.000Z' },
  ]);
  assert.equal(labels.get(21496), 'Recorrido 1 de 2');
  assert.equal(labels.get(21517), 'Recorrido 2 de 2');
  assert.equal(labels.has(21500), false);
});

test('la última señal de un GPS adelantado 8 horas se muestra en hora real', () => {
  const now = Date.parse('2026-12-19T17:10:00Z');
  const corrected = correctFutureClock(new Date(now + 8 * 3_600_000 - 60_000), now);
  assert.equal(corrected.getTime(), now - 60_000);
  const normal = new Date(now - 30_000);
  assert.equal(correctFutureClock(normal, now), normal);
});

test('junta las salidas de un camión y pone primero los que están en ruta', () => {
  const trip = (placa: string, hora: string, estado: 'EN_CURSO' | 'FINALIZADO') => (
    { placa, fechaInicioUtc: `2026-12-19T${hora}:00.000Z`, estado });
  const ordered = groupTripsByPlate([
    trip('AAA-111', '16:00', 'FINALIZADO'),
    trip('BLH-779', '11:25', 'EN_CURSO'),
    trip('BWF-790', '10:46', 'FINALIZADO'),
    trip('BWF-790', '14:09', 'EN_CURSO'),
  ]);
  assert.deepEqual(ordered.map((t) => `${t.placa} ${t.fechaInicioUtc.slice(11, 16)}`),
    ['BWF-790 14:09', 'BWF-790 10:46', 'BLH-779 11:25', 'AAA-111 16:00']);
});

test('avisa los kilómetros sin señal solo cuando son relevantes', () => {
  assert.equal(noSignalKilometers({ distanciaSinSenalM: 29_480 }), '29.5');
  assert.equal(noSignalKilometers({ distanciaSinSenalM: 120 }), null);
  assert.equal(noSignalKilometers({ distanciaSinSenalM: null }), null);
});
