import assert from 'node:assert/strict';
import test from 'node:test';
import { resumenRutas } from './resumen-rutas';

test('resume las rutas de un camión', () => {
  assert.equal(resumenRutas([]), 'Sin pedidos');
  assert.equal(resumenRutas(['Chosica', 'Chosica']), 'Chosica');
  assert.equal(resumenRutas(['Sur 03', 'Chosica', 'Chosica']), 'Chosica y 1 ruta más');
  assert.equal(resumenRutas(['A', 'B', 'C', 'C']), 'C y 2 rutas más');
});
