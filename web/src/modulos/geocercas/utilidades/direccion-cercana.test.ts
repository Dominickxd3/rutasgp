import assert from 'node:assert/strict';
import { test } from 'node:test';

import { direccionCercana } from './direccion-cercana';

const lugar = (route: string | null, street_number: string | null, locality: string) =>
  Object.entries({ route, street_number, locality, administrative_area_level_2: 'Lima', administrative_area_level_1: 'Provincia de Lima' })
    .filter(([, texto]) => texto).map(([tipo, longText]) => ({ longText, types: [tipo] }));

test('usa la calle más cercana y no presenta el número del vecino como exacto', () => {
  assert.deepEqual(direccionCercana([
    lugar('Jirón las Marganitas', '1632', 'San Juan de Lurigancho'), lugar('Piedra Del Sol', '1640', 'San Juan de Lurigancho'),
  ]), { address: 'Jirón las Marganitas, cerca del 1632, San Juan de Lurigancho',
    lugar: { departamento: 'Lima', provincia: 'Lima', distrito: 'San Juan de Lurigancho' } });
});

test('ignora manzanas como número y un distrito mal escrito', () => {
  assert.equal(direccionCercana([
    lugar('Nevado Alcoy', 'Mz A', 'Interior'), lugar('Nevado Alcoy', null, 'San Juan de Lurigancho'), lugar('Otra', '5', 'San Juan de Lurigancho'),
  ])?.address, 'Nevado Alcoy, San Juan de Lurigancho');
});

test('sin calles cerca no inventa una dirección', () => {
  assert.equal(direccionCercana([]), null);
  assert.equal(direccionCercana([lugar(null, null, 'Lima')]), null);
});
