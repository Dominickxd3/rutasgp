import assert from 'node:assert/strict';
import test from 'node:test';
import { movimientosDelViaje, type Movimiento } from './viajes';

const en = (tipo: Movimiento['tipo'], lima: string): Movimiento => ({ tipo, at: new Date(`${lima}:00-05:00`) });

test('cada viaje se queda solo con sus movimientos', () => {
  const lista = [en('SALIDA', '2026-12-21T06:00'), en('ENTRADA', '2026-12-21T17:00'), en('SALIDA', '2026-12-22T06:10'), en('ENTRADA', '2026-12-22T18:00')];
  assert.deepEqual(movimientosDelViaje('2026-12-21', lista), { exits: ['2026-12-21T11:00:00.000Z'], entries: ['2026-12-21T22:00:00.000Z'] });
});

test('un regreso de madrugada es del viaje del día anterior', () => {
  const lista = [en('SALIDA', '2026-12-21T20:00'), en('ENTRADA', '2026-12-22T02:00'), en('ENTRADA', '2026-12-22T13:00')];
  assert.deepEqual(movimientosDelViaje('2026-12-21', lista).entries, ['2026-12-22T07:00:00.000Z']);
});
