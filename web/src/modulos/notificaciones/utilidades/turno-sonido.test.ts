import assert from 'node:assert/strict';
import test from 'node:test';
import { puedeSonar } from './turno-sonido';

test('el mismo aviso no suena dos veces seguidas', () => {
  assert.equal(puedeSonar(null, 100_000), true);
  assert.equal(puedeSonar('99000', 100_000), false);
  assert.equal(puedeSonar('95000', 100_000), true);
});

test('un valor dañado o futuro no deja muda la web', () => {
  assert.equal(puedeSonar('x', 100_000), true);
  assert.equal(puedeSonar('900000', 100_000), true);
});
