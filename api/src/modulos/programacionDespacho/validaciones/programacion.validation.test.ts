import assert from 'node:assert/strict';
import test from 'node:test';
import { leerFecha, leerSalida } from './programacion.validation';

const salida = { date: '2026-12-23', vehicleId: 3, departureId: null, time: '06:00', driverId: 8 };

test('acepta una salida con o sin auxiliar', () => {
  assert.deepEqual(leerSalida(salida), { ...salida, returnTime: null, assistantId: null });
  assert.equal(leerSalida({ ...salida, assistantId: 9 }).assistantId, 9);
  assert.equal(leerSalida({ ...salida, returnTime: '13:00' }).returnTime, '13:00');
});

test('rechaza fechas, horas y personas inválidas', () => {
  for (const cambio of [{ date: '2026-02-30' }, { time: '24:00' }, { time: '6:00' }, { returnTime: '25:00' }, { returnTime: '06:00' }, { vehicleId: '3' }, { departureId: undefined }, { departureId: 0 }, { driverId: null }, { assistantId: 'x' }]) {
    assert.throws(() => leerSalida({ ...salida, ...cambio }));
  }
  assert.throws(() => leerSalida(undefined));
  assert.throws(() => leerFecha(undefined));
});
