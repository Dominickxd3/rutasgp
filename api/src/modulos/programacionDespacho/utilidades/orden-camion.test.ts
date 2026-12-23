import assert from 'node:assert/strict';
import test from 'node:test';
import { leerConfirmacion } from '../validaciones/programacion.validation';
import { camionesXml, numeroDeOrden } from './orden-camion';

test('la orden lleva su número y los pedidos de cada salida', () => {
  assert.equal(numeroDeOrden(2026, 12), 'OD-2026-0012');
  assert.equal(camionesXml([{ vehicleId: 3, departureId: 9, orders: [7, 8] }]), '<camiones><c v="3" s="9"><p>7</p><p>8</p></c></camiones>');
});

test('confirmar exige camiones con pedidos y no acepta repetidos', () => {
  const camion = { vehicleId: 3, departureId: 9, orders: [7, 8] };
  assert.deepEqual(leerConfirmacion({ date: '2026-12-24', trucks: [camion] }), { date: '2026-12-24', trucks: [camion] });
  for (const trucks of [undefined, [], [{ ...camion, orders: [] }], [{ ...camion, orders: ['7'] }], [camion, camion], [camion, { vehicleId: 4, departureId: 10, orders: [8] }]]) {
    assert.throws(() => leerConfirmacion({ date: '2026-12-24', trucks }));
  }
});
