import assert from 'node:assert/strict';
import test from 'node:test';

import { leerDni, LimiteConsultas, personaAutorizada, type FilaTrabajador } from './personal';

const fila: FilaTrabajador = {
  dni: '00000001', nombres: ' Juan  Carlos ', apellido_paterno: 'Prueba', apellido_materno: 'Quispe',
  cargo: 'Conductor', area: ' com  Distribución - 2020 ',
};

test('solo acepta DNI de 8 dígitos en texto', () => {
  assert.equal(leerDni({ dni: '00000001' }), '00000001');
  for (const body of [null, undefined, 'x', {}, { dni: 1 }, { dni: '1234567' }, { dni: '123456789' }, { dni: "1' OR 1=1" }]) {
    assert.equal(leerDni(body), null);
  }
});

test('devuelve solo los datos necesarios de la persona de Distribución', () => {
  assert.deepEqual(personaAutorizada([fila]), {
    dni: '00000001', nombres: 'Juan Carlos', apellidos: 'Prueba Quispe', cargo: 'Conductor', area: 'COM DISTRIBUCION - 2020',
  });
});

test('rechaza otras áreas, área vacía, sin resultado y duplicados', () => {
  for (const area of ['COM VENTAS - 2010', 'COM DISTRIBUCION - 2021', 'COM DISTRIBUCION', '', null]) {
    assert.equal(personaAutorizada([{ ...fila, area }]), null);
  }
  assert.equal(personaAutorizada([]), null);
  assert.equal(personaAutorizada([fila, fila]), null);
});

test('limita las consultas por celular y se libera al pasar la ventana', () => {
  let t = 0;
  const limite = new LimiteConsultas(2, 1_000, () => t);
  assert.equal(limite.permitir('a'), true);
  assert.equal(limite.permitir('a'), true);
  assert.equal(limite.permitir('a'), false);
  assert.equal(limite.permitir('b'), true);
  t = 1_000;
  assert.equal(limite.permitir('a'), true);
});
