import assert from 'node:assert/strict';
import test from 'node:test';

import { firmarEnlace, leerEnlace } from './enlace-apk';

const VENCE = Date.parse('2026-12-24T15:00:00Z');

test('el enlace sirve hasta su hora y ni un instante más', () => {
  const token = firmarEnlace({ version: 19, vence: VENCE }, 'secreto');
  assert.deepEqual(leerEnlace(token, 'secreto', VENCE - 1), { version: 19, vence: VENCE, vigente: true });
  assert.equal(leerEnlace(token, 'secreto', VENCE)?.vigente, false);
});

test('un enlace alterado o de otro servidor no sirve', () => {
  const [version, vence, firma] = firmarEnlace({ version: 19, vence: VENCE }, 'secreto').split('.');
  assert.equal(leerEnlace(`${version}.${(VENCE + 1).toString(36)}.${firma}`, 'secreto', 0), null, 'más tiempo');
  assert.equal(leerEnlace(`20.${vence}.${firma}`, 'secreto', 0), null, 'otra versión');
  assert.equal(leerEnlace(`${version}.${vence}.${firma}`, 'otro', 0), null);
  assert.equal(leerEnlace(`${version}.${vence}.${firma}`, '', 0), null, 'sin clave en el servidor');
  assert.equal(leerEnlace('../../.env', 'secreto', 0), null);
});
