import assert from 'node:assert/strict';
import test from 'node:test';
import type { Delivery } from '../tipos/delivery.types';
import type { Order } from '../tipos/dispatch.types';
import { geocercaDelCliente, repartos, textoUbicacion } from './entregas';

const pedido = (id: number, placa: string | null) => ({ id_pedido: id, id_vehiculo: placa ? 1 : null, placa }) as Order;
const entrega = (orderId: number | null, plate: string, hora: string, result: Delivery['result'] = 'COMPLETA') =>
  ({ id: orderId + hora, orderId, plate, confirmedAt: `2026-12-23T${hora}:00Z`, result }) as Delivery;

test('el estado del camión sale de sus pedidos atendidos', () => {
  const lista = repartos([pedido(1, 'AAA-111'), pedido(2, 'AAA-111'), pedido(3, 'BBB-222'), pedido(4, 'CCC-333'), pedido(5, null)],
    [entrega(2, 'AAA-111', '14:00', 'PARCIAL'), entrega(3, 'BBB-222', '15:00')]);
  assert.deepEqual(lista.map(({ plate, attended, status }) => [plate, attended, status]),
    [['AAA-111', 1, 'EN_REPARTO'], ['BBB-222', 1, 'FINALIZADO'], ['CCC-333', 0, 'SIN_INICIAR']]);
  assert.equal(lista[0].partial, 1);
  assert.deepEqual(lista[0].stops.map(({ order }) => order?.id_pedido), [2, 1]);
});
test('si un pedido se cerró dos veces cuenta una sola, la última', () => {
  const [camion] = repartos([pedido(1, 'AAA-111')], [entrega(1, 'AAA-111', '16:00'), entrega(1, 'AAA-111', '14:00', 'NO_REALIZADA')]);
  assert.deepEqual([camion.attended, camion.complete, camion.failed], [1, 1, 0]);
});
test('lo entregado hoy de otro día se suma a su camión y las demostraciones no cuentan', () => {
  const lista = repartos([], [entrega(9, 'AAA-111', '14:00'), entrega(null, 'ZZZ-999', '14:00')]);
  assert.deepEqual(lista.map(({ plate, stops }) => [plate, stops.length]), [['AAA-111', 1]]);
});
test('la distancia se lee en metros o kilómetros', () => {
  assert.equal(textoUbicacion({ status: 'FUERA', meters: 180, name: null }).label, 'A 180 m de la geocerca');
  assert.equal(textoUbicacion({ status: 'FUERA', meters: 2340, name: null }).label, 'A 2.3 km de la geocerca');
});
test('la geocerca se busca por el cliente y el nombre que usó el servidor', () => {
  const lista = [{ name: 'Mercado', clienteId: 1, otherCustomers: [{ id: 7 }] }, { name: 'Local', clienteId: 7 }] as Parameters<typeof geocercaDelCliente>[0];
  assert.equal(geocercaDelCliente(lista, 7, 'Mercado'), lista[0]);
  assert.equal(geocercaDelCliente(lista, 8, 'Mercado'), undefined);
  assert.equal(geocercaDelCliente(lista, 7, null), undefined);
});
