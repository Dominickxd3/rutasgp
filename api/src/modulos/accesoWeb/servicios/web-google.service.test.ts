import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import test from 'node:test';

import type { ConfigService } from '@nestjs/config';

import type { ObtenerLlaves } from '../../../comun/autenticacion/google-id-token';
import type { AccessAuditService } from '../../accesoMovil/servicios/access-audit.service';
import type { MobileGoogleAccountsService } from '../../accesoMovil/servicios/mobile-google-accounts.service';
import { WebGoogleService } from './web-google.service';

const CLIENT = 'cliente-prueba.apps.googleusercontent.com';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const keys: ObtenerLlaves = async () => [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }];

function googleToken(aud = CLIENT): string {
  const now = Math.floor(Date.now() / 1_000);
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const base = `${encode({ alg: 'RS256', kid: 'k1' })}.${encode({
    iss: 'https://accounts.google.com', aud, sub: '1', email: 'juan@correo.pe', email_verified: true, iat: now, exp: now + 600,
  })}`;
  return `${base}.${createSign('RSA-SHA256').update(base).sign(privateKey).toString('base64url')}`;
}

function build(known: { status: string; webAccess: string } | null) {
  const registered: string[] = [];
  const rejected: string[] = [];
  const audit = { registrarIngreso: async (_action: string, _account: string, _device: null, _ip: null, reason: string) => { rejected.push(reason); } };
  const account = (data: object) => ({ email: 'juan@correo.pe', name: 'Juan Pérez', ...data });
  const accounts = {
    buscarPorSub: async () => (known ? account(known) : null),
    registrarIntento: async (identity: { email: string }, _device: null, _model: null, _ip: null, origin: string) => {
      registered.push(`${identity.email} ${origin}`);
      return account({ status: 'PENDIENTE', webAccess: 'NO' });
    },
  };
  const values: Record<string, unknown> = { 'auth.secret': 'secreto', 'auth.googleClientIds': [CLIENT] };
  const config = { get: (key: string, fallback: unknown) => values[key] ?? fallback };
  return { registered, rejected, google: new WebGoogleService(accounts as unknown as MobileGoogleAccountsService, config as unknown as ConfigService, audit as unknown as AccessAuditService) };
}

test('entra un administrador aprobado, sin escribir en la base', async () => {
  const { google, registered } = build({ status: 'APROBADA', webAccess: 'ADMIN' });
  const user = await google.login(googleToken(), keys);
  assert.equal(user.fullName, 'Juan Pérez');
  assert.equal(user.canEdit, true);
  assert.deepEqual(registered, []);
});

test('una cuenta nueva queda pendiente y no entra', async () => {
  const { google, registered, rejected } = build(null);
  await assert.rejects(google.login(googleToken(), keys), /solicitud de acceso fue enviada/);
  assert.deepEqual(registered, ['juan@correo.pe WEB']);
  assert.deepEqual(rejected, [], 'ya quedó como solicitud');
});

test('con permiso de consulta entra, pero sin poder cambiar nada', async () => {
  const user = await build({ status: 'APROBADA', webAccess: 'CONSULTA' }).google.login(googleToken(), keys);
  assert.deepEqual([user.role, user.canEdit], ['Solo consulta', false]);
});

test('no entran quien solo usa la app, una cuenta rechazada ni un token de otra aplicación', async () => {
  const app = build({ status: 'APROBADA', webAccess: 'NO' });
  await assert.rejects(app.google.login(googleToken(), keys), /no tiene permiso para la web/);
  assert.deepEqual(app.rejected, ['Sin permiso para la web']);
  await assert.rejects(build({ status: 'RECHAZADA', webAccess: 'ADMIN' }).google.login(googleToken(), keys), /no tiene acceso/);
  await assert.rejects(build({ status: 'APROBADA', webAccess: 'ADMIN' }).google.login(googleToken('otra'), keys), /no corresponde/);
});
