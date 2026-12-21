import assert from 'node:assert/strict';
import test from 'node:test';

import { signMobileToken } from '../autenticacion/mobile-token';
import { ApiKeyGuard } from './api-key.guard';

const guard = new ApiKeyGuard(
  { get: (key: string) => ({ apiKey: 'clave', 'auth.secret': 'secreto' })[key] } as any,
  { getAllAndOverride: () => false } as any,
);
const allowed = (method: string, url: string, headers: Record<string, string>) => {
  try {
    return guard.canActivate({
      switchToHttp: () => ({ getRequest: () => ({ method, url, headers }) }), getHandler: () => null, getClass: () => null,
    } as any);
  } catch { return false; }
};
const token = signMobileToken({ sub: 'x', name: 'X', deviceId: 'abc', exp: Date.now() + 60_000 }, 'secreto');

test('el token del celular solo abre sus propias rutas, con o sin parámetros', () => {
  const bearer = { authorization: `Bearer ${token}` };
  assert.equal(allowed('POST', '/api/mobile/positions/batch', bearer), true);
  assert.equal(allowed('GET', '/api/mobile/device/config?version=3', bearer), true);
  assert.equal(allowed('GET', '/api/trips', bearer), false);
  assert.equal(allowed('GET', '/api/trips?x=/api/mobile/device/config', bearer), false);
});

test('sin clave no se entra y con la clave correcta sí', () => {
  assert.equal(allowed('GET', '/api/trips', {}), false);
  assert.equal(allowed('GET', '/api/trips', { 'x-api-key': 'otra' }), false);
  assert.equal(allowed('GET', '/api/trips', { 'x-api-key': 'clave' }), true);
});
