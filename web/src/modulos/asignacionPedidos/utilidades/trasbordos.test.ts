import assert from 'node:assert/strict';
import test from 'node:test';
import type { Delivery } from '../tipos/delivery.types';
import type { Order } from '../tipos/dispatch.types';
import type { Transfer } from '../tipos/trasbordo.types';
import { repartos } from './entregas';
import { etiquetaDe, historialDe, porTrasbordar, previstoDe } from './trasbordos';

const camion = (vehicleId: number, plate: string) => ({ orderId: vehicleId, number: 'OD', vehicleId, plate, driver: 'X', assistant: null, position: null });
const A = camion(1, 'AAA-001'), B = camion(2, 'BBB-002'), C = camion(3, 'CCC-003');
const paso = (id: number, from: typeof A, to: typeof A | null, ids: number[], extra: Partial<Transfer> = {}): Transfer => ({
  id, type: to ? 'PROPIO' : 'CLIENTE', reason: 'NO_LLEGA', note: null, date: '2026-12-28', at: `2026-12-28T1${id}:00:00.000Z`, registeredBy: 'x', registeredAt: '', from, to,
  plate: to ? null : 'XYZ-1', receiver: null, document: null, agency: null, voucher: null, meters: null,
  orders: ids.map(orderId => ({ id: orderId, number: null, client: null, zone: 'ATE', weightKg: null })), photos: [], missing: [], received: null, cancelled: null, ...extra,
});
const pedido = (id: number, truck: typeof A | null, ruta = '001') => ({ id_pedido: id, numero: String(id), id_vehiculo: truck?.vehicleId ?? null, placa: truck?.plate ?? null, ruta_entrega: null, ruta_cliente: ruta }) as Order;
const entrega = (orderId: number, plate: string) => ({ id: 'e' + orderId, orderId, plate, order: '', customer: '', confirmedAt: '2026-12-28T20:00:00Z', result: 'COMPLETA' }) as Delivery;

test('el historial sigue la cadena A → B → C y olvida lo anulado', () => {
  const lista = [paso(3, B, C, [10]), paso(1, A, B, [10, 11]), paso(2, A, C, [10], { cancelled: { by: 'x', at: '', reason: 'error' } })];
  assert.deepEqual(historialDe(lista, 10).map(({ id }) => id), [1, 3]);
  assert.deepEqual(etiquetaDe(pedido(10, C), lista, []), { label: 'Pedido con trasbordo', title: 'Ya se pasó: vino de BBB-002, 08:00' });
});

test('va a trasbordo por su ruta o porque lo marcaron; «ninguno» manda sobre la ruta', () => {
  assert.equal(previstoDe(pedido(1, A), []), null);
  assert.equal(previstoDe(pedido(1, A, '017'), [])?.to, null);
  assert.equal(previstoDe(pedido(1, A, '017'), [{ orderId: 1, to: 'NINGUNO', agency: null, place: null }]), null);
  assert.equal(etiquetaDe(pedido(1, A), [], [{ orderId: 1, to: 'AGENCIA', agency: 'Ejemplo', place: 'Km 20' }])?.title, 'Falta pasarlo: a la agencia Ejemplo · Km 20');
  assert.equal(etiquetaDe(pedido(1, A, '017'), [], [])?.label, 'Pedido con trasbordo');
  assert.match(etiquetaDe(pedido(1, A, '017'), [paso(1, A, null, [1])], [])!.title, /^Ya se pasó: AAA-001 lo entregó a/);
  assert.equal(etiquetaDe(pedido(1, A), [], []), null);
});

test('cada camión responde por lo suyo: entregó, trasbordó o le pasaron', () => {
  const lista = [paso(1, A, B, [10, 11]), paso(2, A, null, [12])];
  const [a, b] = repartos([pedido(10, B), pedido(11, B), pedido(12, A), pedido(13, A)], [entrega(13, 'AAA-001'), entrega(10, 'BBB-002')], lista);
  assert.deepEqual([a.plate, a.stops.length, a.attended, a.complete, a.handed, a.passed.length, a.status], ['AAA-001', 2, 2, 1, 1, 2, 'FINALIZADO']);
  assert.deepEqual([b.plate, b.stops.length, b.attended, b.handed, b.passed.length, b.status], ['BBB-002', 2, 1, 0, 0, 'EN_REPARTO']);
  // Si pasó todo lo que llevaba, igual queda a la vista
  assert.deepEqual(repartos([pedido(10, B)], [], [paso(1, A, B, [10])]).map(({ plate, passed, status }) => [plate, passed.length, status]), [['AAA-001', 1, 'FINALIZADO'], ['BBB-002', 0, 'SIN_INICIAR']]);
});

test('por trasbordar: agrupa por camión y orden, cuenta los sin camión y olvida lo ya registrado', () => {
  const orden = { id: 7, number: 'OD-7', vehicleId: 1, departureId: 1, orderIds: [10, 11, 12], confirmedBy: '', confirmedAt: '' };
  const { groups, unassigned } = porTrasbordar([pedido(10, A, '017'), pedido(11, A, '017'), pedido(12, A, '017'), pedido(13, A), pedido(14, B, '017'), pedido(15, null, '017')], [orden], [paso(1, A, null, [12])], []);
  assert.deepEqual(groups.map(({ vehicleId, orderId, orders }) => [vehicleId, orderId, orders.map(({ id_pedido: id }) => id)]), [[1, 7, [10, 11]], [2, null, [14]]]);
  assert.deepEqual(unassigned.map(({ id_pedido: id }) => id), [15]);
});
