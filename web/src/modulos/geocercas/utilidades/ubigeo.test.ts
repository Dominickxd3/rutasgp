import assert from 'node:assert/strict';
import test from 'node:test';

import { cambiarLugar, completarLugar, lugarDeTexto, nombrePropio, opcionesLugar, type Ubigeo } from './ubigeo';

const u = (departamento: string, provincia: string, distrito: string): Ubigeo => ({ departamento, provincia, distrito });
const SJL = u('Lima', 'Lima', 'San Juan de Lurigancho');
const LISTA = [SJL, u('Lima', 'Lima', 'Lima'), u('Lima', 'Lima', 'Miraflores'), u('Arequipa', 'Arequipa', 'Miraflores'),
  u('Lima', 'Huaral', 'Chancay'), u('Cajamarca', 'San Marcos', 'Chancay'), u('Callao', 'Callao', 'Ventanilla'),
  u('Ica', 'Ica', 'Santiago'), u('Cusco', 'Cusco', 'Santiago')];

test('saca el lugar de la dirección ya guardada', () => {
  assert.deepEqual(lugarDeTexto('Los Regadores, San Juan de Lurigancho', LISTA), SJL);
  assert.deepEqual(lugarDeTexto('Av. Próceres 12, San Juan de Lurigancho 15434, Perú', LISTA), SJL);
});

test('con nombres repetidos decide la región escrita y, si no hay, Lima; en la duda no adivina', () => {
  assert.equal(lugarDeTexto('Av. Uno 1, Miraflores', LISTA)?.departamento, 'Lima');
  assert.equal(lugarDeTexto('Av. Uno 1, Miraflores, Arequipa', LISTA)?.departamento, 'Arequipa');
  assert.equal(lugarDeTexto('Calle 1, Santiago', LISTA), null);
});

test('«Lima» a secas es la ciudad; el Cercado sí es distrito', () => {
  assert.equal(lugarDeTexto('Jr. Uno 1, Lima 15001, Perú', LISTA), null);
  assert.equal(lugarDeTexto('Jr. Uno 1, Cercado de Lima', LISTA)?.distrito, 'Lima');
});

test('completa lo que Google no dio y respeta lo que no está en el catálogo', () => {
  assert.deepEqual(completarLugar({ departamento: null, provincia: null, distrito: 'san juan de lurigancho' }, null, LISTA), SJL);
  assert.deepEqual(completarLugar({ departamento: null, provincia: null, distrito: null }, 'X, San Juan de Lurigancho', LISTA), SJL);
  const raro = { departamento: 'Lima', provincia: 'Lima', distrito: 'Nuevo Distrito' };
  assert.deepEqual(completarLugar(raro, null, LISTA), raro);
  assert.deepEqual(completarLugar(raro, null, []), raro);
  assert.equal(completarLugar(null, 'Calle 1', LISTA), null);
});

test('las listas dependen una de otra', () => {
  assert.deepEqual(opcionesLugar(SJL, LISTA).provincia, ['Huaral', 'Lima']);
  assert.deepEqual(opcionesLugar(SJL, LISTA).distrito, ['Lima', 'Miraflores', 'San Juan de Lurigancho']);
  assert.deepEqual(opcionesLugar(null, LISTA).distrito, []);
  assert.deepEqual(cambiarLugar(SJL, 'departamento', 'Callao'), { departamento: 'Callao', provincia: null, distrito: null });
  assert.equal(nombrePropio('SAN JUAN DE LURIGANCHO'), 'San Juan de Lurigancho');
  assert.equal(nombrePropio('LA VICTORIA'), 'La Victoria');
});
