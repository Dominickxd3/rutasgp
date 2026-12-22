import assert from 'node:assert/strict';
import test from 'node:test';

import { clasificacionComun } from './clientes-lugar';
import { findRegistered } from './geofence-overlap';

const otro = (classification: 'directo' | 'tercero' | null) => ({ id: 2, name: 'Otro', classification });

test('un mercado toma el tipo que comparten sus clientes; si son distintos queda sin tipo', () => {
  assert.equal(clasificacionComun('directo'), 'directo');
  assert.equal(clasificacionComun('directo', [otro('directo')]), 'directo');
  assert.equal(clasificacionComun('directo', [otro('tercero')]), null);
});

test('un cliente que ya está en un mercado se reconoce como registrado ahí', () => {
  const geometry = { shape: 'circle' as const, latitude: -11.93, longitude: -76.69, radius: 60 };
  const mercado = { id: 'm', active: true, clienteId: 1, otros: [{ id: 2, name: 'Otro', classification: null }], geometry };
  const [found] = findRegistered({ id: null, clienteIds: [2], geometry: null, point: { latitude: -11.93, longitude: -76.69 } }, [mercado]);
  assert.deepEqual([found.sameClient, found.samePlace], [true, true]);
});
