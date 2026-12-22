import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

import { signWebSession, WEB_SESSION_COOKIE } from '../../../comun/autenticacion/web-session';
import type { DatabaseService } from '../../../baseDatos/database.service';
import { AdministradorGuard } from './administrador.guard';

const sesion = (secreto = 'secreto') => `${WEB_SESSION_COOKIE}=${signWebSession(
  { username: 'jperez', name: 'Juan Pérez', expiresAt: Date.now() + 60_000 }, secreto)}`;

function probar(headers: Record<string, string>, nivel: 'ADMIN' | 'CONSULTA' | null) {
  const request = { input: () => request, query: async () => ({ recordset: nivel ? [{ nivel }] : [] }) };
  const guard = new AdministradorGuard({ get: () => 'secreto' } as unknown as ConfigService,
    { pool: Promise.resolve({ request: () => request }) } as unknown as DatabaseService);
  return guard.canActivate({ switchToHttp: () => ({ getRequest: () => ({ headers }) }) } as unknown as ExecutionContext);
}

test('pasa el administrador y su usuario queda como autor, aunque la página envíe otro', async () => {
  const headers: Record<string, string> = { cookie: sesion(), 'x-usuario': 'Otra persona' };
  assert.equal(await probar(headers, 'ADMIN'), true);
  assert.equal(headers['x-usuario'], 'Juan Pérez (jperez)');
});

test('no pasa quien perdió el rol, la clave de la API sola ni una sesión con otra firma', async () => {
  await assert.rejects(probar({ cookie: sesion() }, 'CONSULTA'), /Solo un administrador/);
  await assert.rejects(probar({ cookie: sesion() }, null), /Solo un administrador/);
  await assert.rejects(probar({ 'x-api-key': 'clave' }, 'ADMIN'), /Solo un administrador/);
  await assert.rejects(probar({ cookie: sesion('otro') }, 'ADMIN'), /Solo un administrador/);
});
