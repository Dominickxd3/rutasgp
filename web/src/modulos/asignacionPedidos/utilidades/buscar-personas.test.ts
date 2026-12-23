import assert from 'node:assert/strict';
import test from 'node:test';
import { buscarPersonas } from './buscar-personas';

const personas = [{ id: 1, name: 'JUAN CARLOS QUISPE NÚÑEZ' }, { id: 2, name: 'Pedro Quispe Rojas' }, { id: 3, name: 'Ana Rojas' }];
const ids = (texto: string) => buscarPersonas(personas, texto).map(({ id }) => id);

test('busca por nombre o apellido en cualquier orden y sin tildes', () => {
  assert.deepEqual(ids('quispe'), [1, 2]);
  assert.deepEqual(ids('quispe ju'), [1]);
  assert.deepEqual(ids('nunez'), [1]);
  assert.deepEqual(ids(' ROJ '), [2, 3]);
  assert.deepEqual(ids(''), [1, 2, 3]);
  assert.deepEqual(ids('xyz'), []);
});
