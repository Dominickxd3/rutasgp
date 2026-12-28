import assert from 'node:assert/strict';
import test from 'node:test';

import { agruparSinOrden, type FilaSinOrden } from './cargas-sin-orden';

const fila = (orderId: number, hora: string, cambios: Partial<FilaSinOrden> = {}): FilaSinOrden => ({
  vehicleId: 3, unitId: 'u3', plate: 'EJE-003', orderId, since: new Date(`2026-12-28T${hora}:00Z`), orderedAt: null, waiting: true, ...cambios,
});
const ver = (filas: FilaSinOrden[]) => agruparSinOrden(filas).map((c) => [c.vehicleId, c.since.toISOString().slice(11, 16), c.orders, c.status, c.orderedAt?.toISOString().slice(11, 16) ?? null]);

test('varias cargas seguidas de un camión son un solo aviso, contado desde la primera', () => {
  assert.deepEqual(ver([fila(2, '13:20'), fila(1, '13:00'), fila(3, '19:00'), fila(4, '13:10', { vehicleId: 5 })]),
    [[3, '13:00', 2, 'ESPERA', null], [3, '19:00', 1, 'ESPERA', null], [5, '13:10', 1, 'ESPERA', null]]);
});

test('dice si ya tiene su orden o si le retiraron los pedidos', () => {
  const orden = { waiting: false, orderedAt: new Date('2026-12-28T14:30:00Z') };
  assert.deepEqual(ver([fila(1, '13:00', orden), fila(2, '13:05', { waiting: false })]), [[3, '13:00', 2, 'CON_ORDEN', '14:30']]);
  assert.deepEqual(ver([fila(1, '13:00', orden), fila(2, '13:05')]), [[3, '13:00', 2, 'ESPERA', null]]);
  assert.deepEqual(ver([fila(1, '13:00', { waiting: false })]), [[3, '13:00', 1, 'SIN_CARGA', null]]);
});
