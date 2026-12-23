import assert from 'node:assert/strict';
import test from 'node:test';
import { hoyEnLima } from './dias-despacho';

test('el día es el de Perú, no el del reloj universal', () => {
  assert.equal(hoyEnLima(Date.parse('2026-12-24T04:59:00Z')), '2026-12-23');
  assert.equal(hoyEnLima(Date.parse('2026-12-24T05:00:00Z')), '2026-12-24');
});
