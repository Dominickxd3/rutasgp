import assert from 'node:assert/strict';
import test from 'node:test';

import { limpiarUbigeos, ubigeosQuery } from './ubigeos';

test('el catálogo de distritos solo se lee', () => {
  assert.match(ubigeosQuery(), /^SELECT/);
  assert.doesNotMatch(ubigeosQuery(), /\b(INSERT|UPDATE|DELETE|MERGE|EXEC)\b/i);
});

test('quita espacios, filas incompletas y repetidas', () => {
  const ate = { departamento: 'LIMA', provincia: 'LIMA', distrito: 'ATE' };
  assert.deepEqual(limpiarUbigeos([{ ...ate, distrito: ' ATE  ' }, ate, { ...ate, distrito: null }]), [ate]);
});
