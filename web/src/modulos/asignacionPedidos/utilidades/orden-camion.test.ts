import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order } from '../tipos/dispatch.types';
import type { Departure, TruckOrder } from '../tipos/schedule.types';
import { camionesCerrados, camionesSinOrden, pedidosPorViaje } from './orden-camion';

const viaje = (id: number, vehicleId = 1) => ({ id, vehicleId } as Departure);
const pedidos = [1, 2, 3].map(id => ({ id_pedido: id } as Order));
const orden = { id: 9, number: 'OD-2026-0001-01', vehicleId: 1, departureId: 10, orderIds: [1, 2], confirmedBy: 'A' } as TruckOrder;
const ids = (list?: Order[]) => list?.map(({ id_pedido: id }) => id);

test('el viaje confirmado conserva sus pedidos y los demás van en el siguiente', () => {
  const { byTrip, loose } = pedidosPorViaje([viaje(10), viaje(11), viaje(12)], pedidos, [orden]);
  assert.deepEqual([ids(byTrip.get(10)), ids(byTrip.get(11)), ids(byTrip.get(12)), ids(loose)], [[1, 2], [3], [], []]);
});

test('sin viaje por confirmar, un pedido fuera de la orden queda suelto', () => {
  assert.deepEqual(ids(pedidosPorViaje([viaje(10)], pedidos, [orden]).loose), [3]);
});

test('señala los camiones con pedidos fuera de toda orden', () => {
  const cargados = [...pedidos.map(item => ({ ...item, id_vehiculo: 1 })), { id_pedido: 4, id_vehiculo: 2 }, { id_pedido: 5, id_vehiculo: null }] as Order[];
  assert.deepEqual([...camionesSinOrden(cargados, [orden])], [[1, 1], [2, 1]]);
  assert.equal(camionesSinOrden(cargados.slice(0, 2), [orden]).size, 0);
});

test('el camión se cierra al confirmar y se abre si se le programa otro viaje', () => {
  assert.deepEqual([...camionesCerrados({ departures: [viaje(10), viaje(20, 2)], truckOrders: [orden] })], [[1, 'OD-2026-0001-01']]);
  assert.equal(camionesCerrados({ departures: [viaje(10), viaje(11)], truckOrders: [orden] }).size, 0);
});
