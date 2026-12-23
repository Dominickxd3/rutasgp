import assert from 'node:assert/strict';
import test from 'node:test';
import { leerTexto } from './borrador-carga';

const texto = (cambio: object = {}) => JSON.stringify({ saved: '2026-12-23', date: '2026-12-22', orders: [5, 8], truck: '3', ...cambio });

test('recupera lo marcado hoy, aunque los pedidos sean de otro día', () => {
  assert.deepEqual(leerTexto(texto(), '2026-12-23'), { date: '2026-12-22', orders: [5, 8], truck: '3' });
});

test('recupera lo marcado para el día siguiente', () => {
  assert.equal(leerTexto(texto({ date: '2026-12-24' }), '2026-12-23')?.date, '2026-12-24');
});

test('descarta lo de ayer, lo vacío y lo dañado', () => {
  assert.equal(leerTexto(texto(), '2026-12-24'), null);
  assert.equal(leerTexto(texto({ orders: [] }), '2026-12-23'), null);
  assert.equal(leerTexto(texto({ orders: ['x'] }), '2026-12-23'), null);
  assert.equal(leerTexto(texto({ date: '2027-01-31' }), '2026-12-23'), null);
  assert.equal(leerTexto('{', '2026-12-23'), null);
  assert.equal(leerTexto(null, '2026-12-23'), null);
});
