import assert from 'node:assert/strict';
import test from 'node:test';
import { aProductos, aTitulo, hoyEnLima, moverDia, lunesDe } from './dispatch-format';

test('las rutas se leen con mayúscula inicial y los enlaces en minúscula', () => {
  assert.equal(aTitulo('TRANSBORDOS EN LIMA'), 'Transbordos en Lima');
  assert.equal(aTitulo('SUR 03'), 'Sur 03');
  assert.equal(aTitulo('  CALLAO -  VENTANILLA '), 'Callao - Ventanilla');
});
test('cada producto va aparte, con su código y mayúscula inicial', () => {
  assert.deepEqual(aProductos('GALLINA ENTERA · CHAN-005 CHANFAINITA 1x1x5 KG - PRECOCIDO'), ['Gallina entera', 'CHAN-005 · Chanfainita 1x1x5 kg - precocido']);
  assert.deepEqual(aProductos(''), []);
});

test('moverDia pasa de mes y de año', () => {
  assert.equal(moverDia('2026-12-23', -1), '2026-12-22');
  assert.equal(moverDia('2027-01-01', -1), '2026-12-31');
  assert.equal(moverDia('2028-02-28', 1), '2028-02-29');
  assert.equal(moverDia('', 1), '');
});

test('hoyEnLima usa la hora de Perú y no la universal', () => {
  assert.equal(hoyEnLima(new Date('2026-12-24T04:59:00Z')), '2026-12-23');
  assert.equal(hoyEnLima(new Date('2026-12-24T05:00:00Z')), '2026-12-24');
});

test('la semana empieza el lunes, también para el domingo y al cambiar de año', () => {
  assert.equal(lunesDe('2026-12-21'), '2026-12-21');
  assert.equal(lunesDe('2026-12-27'), '2026-12-21');
  assert.equal(lunesDe('2027-01-02'), '2026-12-28');
});
