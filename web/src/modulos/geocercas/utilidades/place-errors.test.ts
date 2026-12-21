import assert from 'node:assert/strict';
import { test } from 'node:test';

import { placeErrorText } from './place-errors';

test('cuota agotada de Google Places', () => {
  assert.match(placeErrorText(new Error('RESOURCE_EXHAUSTED: Quota exceeded')), /cuota/);
  assert.match(placeErrorText('OVER_QUERY_LIMIT'), /cuota/);
});

test('API de Places no habilitada para la clave', () => {
  assert.match(placeErrorText(new Error('PERMISSION_DENIED: ApiNotActivated')), /Places API \(New\)/);
});

test('cualquier otro error da un mensaje genérico', () => {
  assert.match(placeErrorText(new Error('Failed to fetch')), /No se pudo buscar/);
});
