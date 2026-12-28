import assert from 'node:assert/strict';
import test from 'node:test';

import type { OrderPlace } from '../tipos/punto.types';
import { coincideLugar, contarLugares, lugarDe, mismoLocal } from './puntos';

const place = (orderId: number, localCode: string | null, cambios: Partial<OrderPlace> = {}): OrderPlace => ({
  orderId, clientId: 7, localCode, clientLocals: 54, clientPoints: 0, status: 'FALTA_UBICAR', chosen: false, point: null,
  address: 'Av. Uno 123', district: 'COMAS', notes: null, ...cambios,
});
const mapa = (...lista: OrderPlace[]) => new Map(lista.map((uno) => [uno.orderId, uno]));

test('cuenta lugares, no pedidos', () => {
  const places = mapa(place(1, '051'), place(2, '051'), place(3, '052'), place(4, '051', { clientId: 8 }));
  assert.equal(contarLugares([1, 2, 3, 4, 99], places), 3);
  assert.deepEqual(mismoLocal(places.get(1)!, places), [2]);
});

test('muestra el punto aprobado y, si falta, la dirección del pedido', () => {
  const point = { id: 3, name: 'Local Norte', address: 'Av. Dos', district: null, reference: null, schedule: null, latitude: -12, longitude: -77, status: 'VALIDADO', localCode: '051' };
  assert.equal(lugarDe(place(1, '051', { point, status: 'LISTO' })), 'Local Norte');
  assert.equal(lugarDe(place(1, '051')), 'Av. Uno 123, COMAS');
  assert.equal(lugarDe(place(1, null, { address: null, district: null })), 'Sin dirección');
  assert.equal(coincideLugar(place(1, '051', { point }), 'norte'), true);
  assert.equal(coincideLugar(undefined, 'norte'), false);
});
