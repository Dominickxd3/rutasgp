import assert from 'node:assert/strict';
import test from 'node:test';

import type { PedidoLugar, PuntoCliente } from '../tipos/punto-entrega.types';
import { resolverPunto } from './resolver-punto';

const punto = (id: number, cambios: Partial<PuntoCliente> = {}): PuntoCliente => ({
  id, clientId: 7, name: `Punto ${id}`, address: 'Av. Uno 123', district: null, reference: null, schedule: null,
  latitude: -12, longitude: -77, status: 'VALIDADO', localCode: null, ...cambios,
});
const pedido = (localCode: string | null, clientLocals: number): PedidoLugar => ({ orderId: 1, clientId: 7, localCode, clientLocals });
const ver = (...datos: Parameters<typeof resolverPunto>) => { const r = resolverPunto(...datos); return [r.status, r.point?.id ?? null, r.chosen]; };

test('el pedido con local va al punto de ese local', () => {
  const puntos = [punto(1, { localCode: '051' }), punto(2, { localCode: '052' })];
  assert.deepEqual(ver(pedido('052', 54), puntos), ['LISTO', 2, false]);
  assert.deepEqual(ver(pedido('053', 54), puntos), ['FALTA_UBICAR', null, false]);
});

test('un punto sin local no se atribuye a un cliente con varios locales', () => {
  assert.deepEqual(ver(pedido('051', 54), [punto(1)]), ['FALTA_UBICAR', null, false]);
  assert.deepEqual(ver(pedido('001', 1), [punto(1)]), ['LISTO', 1, false]);
  assert.deepEqual(ver(pedido('001', 1), [punto(1, { localCode: '002' })]), ['FALTA_UBICAR', null, false]);
});

test('sin local: usa el único punto y pide elegir si hay varios', () => {
  assert.deepEqual(ver(pedido(null, 0), [punto(1)]), ['LISTO', 1, false]);
  assert.deepEqual(ver(pedido(null, 0), [punto(1), punto(2)]), ['ELEGIR', null, false]);
  assert.deepEqual(ver(pedido(null, 0), [punto(1), punto(2, { status: 'CONFIRMADO' })]), ['ELEGIR', null, false]);
  assert.deepEqual(ver(pedido(null, 0), []), ['FALTA_UBICAR', null, false]);
});

test('lo que el jefe no aprobó no se usa, ni aunque esté elegido', () => {
  const pendiente = punto(1, { status: 'CONFIRMADO', localCode: '051' });
  assert.deepEqual(ver(pedido('051', 54), [pendiente], 1), ['POR_APROBAR', null, true]);
  assert.deepEqual(ver(pedido(null, 0), [pendiente, punto(2, { status: 'BORRADOR' })]), ['POR_APROBAR', null, false]);
});

test('lo elegido a mano manda; si ese punto se retira, vuelve a lo que dice el pedido', () => {
  const puntos = [punto(1, { localCode: '051' }), punto(2, { localCode: '052' })];
  assert.deepEqual(ver(pedido('051', 54), puntos, 2), ['LISTO', 2, true]);
  assert.deepEqual(ver(pedido('051', 54), puntos, 9), ['LISTO', 1, false]);
  assert.deepEqual(ver(pedido('051', 54), [puntos[0], punto(2, { localCode: '052', status: 'CONFIRMADO' })], 2), ['POR_APROBAR', null, true]);
  assert.deepEqual(ver(pedido(null, 0), puntos, 9), ['ELEGIR', null, false]);
});
