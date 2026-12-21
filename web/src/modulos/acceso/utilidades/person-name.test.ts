import assert from 'node:assert/strict';
import test from 'node:test';

import { displayName, firstName } from './person-name';

test('ordena el nombre del ERP y toma el primero para saludar', () => {
  assert.equal(displayName('Pérez Soto, Juan Luis'), 'Juan Luis Pérez Soto');
  assert.equal(displayName('Administrador'), 'Administrador');
  assert.equal(firstName('PÉREZ SOTO, JUAN LUIS'), 'Juan');
  assert.equal(firstName('Administrador'), 'Administrador');
  assert.equal(firstName(''), '');
});
