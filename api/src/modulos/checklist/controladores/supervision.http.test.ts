import assert from 'node:assert/strict';
import test from 'node:test';
import { Reflector } from '@nestjs/core';
import type { ConfigService } from '@nestjs/config';
import type { ExecutionContext } from '@nestjs/common';

import { signMobileToken } from '../../../comun/autenticacion/mobile-token';
import { ApiKeyGuard } from '../../../comun/guardias/api-key.guard';

const secret = 'secreto-de-prueba';
const guard = new ApiKeyGuard({
  get: (clave: string) => ({ apiKey: 'clave', 'auth.secret': secret } as Record<string, string>)[clave],
} as unknown as ConfigService, new Reflector());
const contexto = (method: string, url: string, authorization?: string) => ({
  switchToHttp: () => ({ getRequest: () => ({ method, url, headers: { authorization } }) }),
  getHandler: () => contexto, getClass: () => ApiKeyGuard,
}) as unknown as ExecutionContext;

test('el celular llega con su sesión a las rutas del supervisor; sin sesión no', () => {
  const token = `Bearer ${signMobileToken({ sub: 'super', name: 'S', deviceId: 'c', exp: Date.now() + 60_000 }, secret)}`;
  for (const [metodo, ruta] of [
    ['GET', '?estado=pendientes'], ['GET', '/detalle?celular=c&inspeccion=i'], ['GET', '/foto?foto=f'], ['POST', '/conformidad?celular=c'],
  ]) {
    const url = `/api/mobile/checklist/supervision${ruta}`;
    assert.equal(guard.canActivate(contexto(metodo, url, token)), true, url);
    assert.throws(() => guard.canActivate(contexto(metodo, url)), url);
  }
  assert.throws(() => guard.canActivate(contexto('DELETE', '/api/mobile/checklist/supervision', token)));
});
