import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lugarDeGoogle } from './lugar-google';

test('separa departamento, provincia y distrito', () => {
  assert.deepEqual(lugarDeGoogle([
    { longText: 'Jirón Ejemplo', types: ['route'] },
    { longText: 'San Juan de Lurigancho', types: ['locality', 'political'] },
    { longText: 'Provincia de Lima', types: ['administrative_area_level_2', 'political'] },
    { longText: 'Lima', types: ['administrative_area_level_1', 'political'] },
  ]), { departamento: 'Lima', provincia: 'Lima', distrito: 'San Juan de Lurigancho' });
});

test('lo que Google no da queda vacío', () => {
  assert.deepEqual(lugarDeGoogle([{ longText: 'Callao Region', types: ['administrative_area_level_1'] }]),
    { departamento: 'Callao', provincia: null, distrito: null });
});
