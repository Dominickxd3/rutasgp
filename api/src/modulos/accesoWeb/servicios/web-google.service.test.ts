import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import test from 'node:test';

import type { ConfigService } from '@nestjs/config';

import type { ObtenerLlaves } from '../../../comun/autenticacion/google-id-token';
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

function build(known: { status: string; role: string } | null) {
  const registered: string[] = [];
  const account = (data: object) => ({ email: 'juan@correo.pe', name: 'Juan Pérez', ...data });
  const accounts = {
    buscarPorSub: async () => (known ? account(known) : null),
    registrarIntento: async (identity: { email: string }) => {
      registered.push(identity.email);
      return account({ status: 'PENDIENTE', role: 'CONDUCTOR' });
    },
  };
  const values: Record<string, unknown> = { 'auth.secret': 'secreto', 'auth.googleClientIds': [CLIENT] };
  const config = { get: (key: string, fallback: unknown) => values[key] ?? fallback };
  return { registered, google: new WebGoogleService(accounts as unknown as MobileGoogleAccountsService, config as unknown as ConfigService) };
}

test('entra un administrador aprobado, sin escribir en la base', async () => {
  const { google, registered } = build({ status: 'APROBADA', role: 'ADMIN' });
  assert.equal((await google.login(googleToken(), keys)).fullName, 'Juan Pérez');
  assert.deepEqual(registered, []);
});

test('una cuenta nueva queda pendiente y no entra', async () => {
  const { google, registered } = build(null);
  await assert.rejects(google.login(googleToken(), keys), /solicitud de acceso fue enviada/);
  assert.deepEqual(registered, ['juan@correo.pe']);
});

test('no entran un conductor, una cuenta rechazada ni un token de otra aplicación', async () => {
  await assert.rejects(build({ status: 'APROBADA', role: 'CONDUCTOR' }).google.login(googleToken(), keys), /solo para administradores/);
  await assert.rejects(build({ status: 'RECHAZADA', role: 'ADMIN' }).google.login(googleToken(), keys), /no tiene acceso/);
  await assert.rejects(build({ status: 'APROBADA', role: 'ADMIN' }).google.login(googleToken('otra'), keys), /no corresponde/);
});
