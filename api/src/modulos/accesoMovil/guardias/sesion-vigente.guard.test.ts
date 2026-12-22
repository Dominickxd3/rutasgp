import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Reflector } from '@nestjs/core';

import { signWebSession, WEB_SESSION_COOKIE } from '../../../comun/autenticacion/web-session';
import type { DatabaseService } from '../../../baseDatos/database.service';
import { AccessValidityService } from '../servicios/access-validity.service';
import { SesionVigenteGuard } from './sesion-vigente.guard';

const cookie = `${WEB_SESSION_COOKIE}=${signWebSession(
  { username: 'ana@example.com', name: 'Ana', expiresAt: Date.now() + 60_000, source: 'google' }, 'secreto')}`;

function preparar(inicial: string | null) {
  const base = { nivel: inicial, caida: false };
  const request = { input: () => request, query: async (sql: string) => {
    if (base.caida) throw new Error('sin conexión');
    return { recordset: sql.includes('AS listas') ? [{ listas: 1 }] : base.nivel ? [{ nivel: base.nivel }] : [] };
  } };
  const vigencia = new AccessValidityService({ pool: Promise.resolve({ request: () => request }) } as unknown as DatabaseService);
  const guard = new SesionVigenteGuard({ get: () => 'secreto' } as unknown as ConfigService,
    { getAllAndOverride: () => false } as unknown as Reflector, vigencia);
  const pedir = (method: string) => guard.canActivate({ getHandler: () => null, getClass: () => null,
    switchToHttp: () => ({ getRequest: () => ({ method, headers: { cookie } }) }) } as unknown as ExecutionContext);
  return { base, vigencia, pedir };
}

test('al bloquear a la persona, su web abierta deja de responder en la siguiente petición', async () => {
  const { base, vigencia, pedir } = preparar('ADMIN');
  assert.equal(await pedir('PUT'), true);
  base.nivel = null;
  vigencia.olvidar();
  await assert.rejects(pedir('GET'), /fue retirado/);
});

test('«Solo consulta» mira pero no cambia nada, y «sin acceso a la web» no pasa', async () => {
  const { pedir } = preparar('CONSULTA');
  assert.equal(await pedir('GET'), true);
  for (const method of ['POST', 'PUT', 'DELETE']) await assert.rejects(pedir(method), /solo consulta/);
  await assert.rejects(preparar('NO').pedir('GET'), /fue retirado/);
});

test('si la base no responde nadie pierde la sesión, pero no se puede cambiar nada', async () => {
  const { base, pedir } = preparar('ADMIN');
  base.caida = true;
  assert.equal(await pedir('GET'), true);
  await assert.rejects(pedir('PUT'), /solo consulta/);
});
