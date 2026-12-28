import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pedidosXml } from '../utilidades/pedidos-xml';
import { leerDias, leerMarcas, leerRecepcion, leerTrasbordo } from './trasbordo.validation';

const AHORA = Date.parse('2026-12-28T18:00:00Z');
const base = { orderId: 5, date: '2026-12-28', orders: [1, 2], reason: 'NO_LLEGA' };
const leer = (extra: object) => leerTrasbordo({ ...base, ...extra }, AHORA);

test('entre camiones propios basta la orden del que recibe; sin orden hacen falta hora y chofer', () => {
  assert.deepEqual(leer({ type: 'PROPIO', truck: { orderId: 9 } }).truck, { orderId: 9 });
  assert.throws(() => leer({ type: 'PROPIO', truck: { vehicleId: 3 } }), /hora y su chofer/);
  assert.deepEqual(leer({ type: 'PROPIO', truck: { vehicleId: 3, time: '10:30', driverId: 4 } }).truck, { vehicleId: 3, time: '10:30', driverId: 4, assistantId: null, departureId: null });
});

test('al camión del cliente exige placa, nombre y DNI; a la agencia, su nombre', () => {
  assert.throws(() => leer({ type: 'CLIENTE', plate: 'abc-123', receiver: 'Persona' }), /DNI/);
  assert.equal(leer({ type: 'CLIENTE', plate: 'abc-123', receiver: 'Persona', document: '1' }).plate, 'ABC-123');
  assert.throws(() => leer({ type: 'AGENCIA' }), /agencia/);
  assert.deepEqual([leer({ type: 'AGENCIA', agency: ' Transportes ', voucher: '001-5' }).agency, leer({ type: 'AGENCIA', agency: 'T' }).truck], ['Transportes', null]);
});

test('rechaza lo que no cuadra', () => {
  assert.throws(() => leer({ type: 'PROPIO', truck: { orderId: 9 }, reason: 'OTRO' }), /detalle/);
  assert.throws(() => leer({ type: 'PROPIO', truck: { orderId: 9 }, orders: [1, 1] }), /pedidos/);
  assert.throws(() => leer({ type: 'PROPIO', truck: { orderId: 9 }, at: '2026-12-28T19:00:00Z' }), /hora/);
  assert.throws(() => leerDias('2026-12-28', '2026-12-01'), /periodo/);
  assert.throws(() => leerRecepcion({ transferId: 1, ok: false }), /faltó/);
  assert.deepEqual(leerMarcas({ orders: [1], to: 'NINGUNO', place: 'x' }), { orders: [1], to: 'NINGUNO', agency: null, place: null });
});

test('los nombres con signos no rompen el XML', () => {
  assert.equal(pedidosXml([{ id: 1, cliente: 'A & B "C" <D>', zona: null }]), '<pedidos><p id="1" c="A &amp; B &quot;C&quot; &lt;D&gt;"/></pedidos>');
});
