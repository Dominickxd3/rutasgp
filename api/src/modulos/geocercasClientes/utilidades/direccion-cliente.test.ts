import assert from 'node:assert/strict';
import { test } from 'node:test';

import { direccionesQuery, elegirDirecciones, type FilaDireccion } from './direccion-cliente';

const fila = (cambios: Partial<FilaDireccion>): FilaDireccion => ({
  origen: 'ENTREGA', direccion: 'Calle Alemania 3', distrito: 'ATE', provincia: 'LIMA', departamento: 'LIMA', ...cambios });

test('usa las direcciones de entrega, sin repetir, antes que la ficha', () => {
  const lugares = elegirDirecciones([fila({}), fila({ direccion: 'calle  alemania 3 ' }), fila({ direccion: 'Av. Lima 1' }),
    fila({ origen: 'MAESTRO', direccion: 'Oficina' })]);
  assert.deepEqual(lugares.map((lugar) => lugar.direccion), ['Calle Alemania 3', 'Av. Lima 1']);
});

test('no cree en Chachapoyas si la dirección no lo menciona', () => {
  const puesto = { origen: 'MAESTRO', distrito: 'CHACHAPOYAS', provincia: 'AMAZONAS', departamento: 'AMAZONAS' } as const;
  assert.deepEqual(elegirDirecciones([fila({ ...puesto, direccion: 'SAN JUAN DE LURIGANCHO' })]),
    [{ direccion: 'SAN JUAN DE LURIGANCHO', distrito: null, provincia: null, departamento: null }]);
  assert.equal(elegirDirecciones([fila({ ...puesto, direccion: 'Jr. Lima 2, Chachapoyas' })])[0].distrito, 'CHACHAPOYAS');
});

test('sin ningún dato no devuelve nada', () => {
  assert.deepEqual(elegirDirecciones([fila({ origen: 'MAESTRO', direccion: ' ', distrito: null, provincia: null, departamento: null })]), []);
});

test('solo acepta un id de cliente válido', () => {
  assert.throws(() => direccionesQuery(Number('1;DROP')));
  assert.match(direccionesQuery(145807), /Id_analit=145807/);
});
