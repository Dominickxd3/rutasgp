import assert from 'node:assert/strict';
import test from 'node:test';

import { MAX_EDAD_MS, sirveSinEsperar } from './respuesta-inmediata';

test('una copia reciente o ya marcada como atrasada no espera al proveedor', () => {
  assert.equal(sirveSinEsperar({ fetchedAt: 0, stale: false }, MAX_EDAD_MS), true);
  assert.equal(sirveSinEsperar({ fetchedAt: 0, stale: true }, MAX_EDAD_MS * 100), true);
});

test('una copia vieja sin marcar espera los datos nuevos', () => {
  assert.equal(sirveSinEsperar({ fetchedAt: 0, stale: false }, MAX_EDAD_MS + 1), false);
});
