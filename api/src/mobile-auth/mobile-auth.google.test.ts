import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { ForbiddenException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

import { verificarIdTokenGoogle, type ObtenerLlaves } from '../common/auth/google-id-token';
import { verifyMobileToken } from '../common/auth/mobile-token';
import type { DatabaseService } from '../database/database.service';
import { MobileAuthService } from './mobile-auth.service';
import { parseMobileGoogleLogin } from './mobile-auth.validation';

const CLIENTE = '508188004586-prueba.apps.googleusercontent.com';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const llaves: ObtenerLlaves = async () => [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }];
const ahora = () => Math.floor(Date.now() / 1_000);

function tokenGoogle(datos: Record<string, unknown>, kid = 'k1'): string {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const base = `${b64({ alg: 'RS256', kid, typ: 'JWT' })}.${b64({
    iss: 'https://accounts.google.com', aud: CLIENTE, sub: '123', email: 'Persona@GrupoPecuario.pe',
    email_verified: true, iat: ahora(), exp: ahora() + 3_600, ...datos,
  })}`;
  const firma = createSign('RSA-SHA256').update(base).sign(privateKey).toString('base64url');
  return `${base}.${firma}`;
}

test('acepta un idToken de Google válido y normaliza el correo', async () => {
  const id = await verificarIdTokenGoogle(tokenGoogle({}), [CLIENTE], llaves);
  assert.equal(id.email, 'persona@grupopecuario.pe');
  assert.equal(id.emailVerified, true);
});

test('rechaza firma alterada, otra audiencia, otro emisor y token vencido', async () => {
  const valido = tokenGoogle({});
  const [h, , f] = valido.split('.');
  const alterado = `${h}.${Buffer.from(JSON.stringify({ email: 'otro@x.pe' })).toString('base64url')}.${f}`;
  await assert.rejects(verificarIdTokenGoogle(alterado, [CLIENTE], llaves), /firma/);
  await assert.rejects(verificarIdTokenGoogle(tokenGoogle({ aud: 'otra-app' }), [CLIENTE], llaves), /no corresponde/);
  await assert.rejects(verificarIdTokenGoogle(tokenGoogle({ iss: 'https://evil.example' }), [CLIENTE], llaves), /no fue emitido/);
  await assert.rejects(verificarIdTokenGoogle(tokenGoogle({ exp: ahora() - 600 }), [CLIENTE], llaves), /venció/);
  await assert.rejects(verificarIdTokenGoogle(tokenGoogle({}, 'desconocida'), [CLIENTE], llaves), /no es reconocida/);
});

function servicio(valores: Record<string, unknown>, filas: unknown[], alConsultar: (email: unknown) => void = () => undefined) {
  const config = { get: (k: string, def?: unknown) => (k in valores ? valores[k] : def) };
  const params: Record<string, unknown> = {};
  const request = {
    input(nombre: string, _tipo: unknown, valor: unknown) { params[nombre] = valor; return request; },
    query: async (texto: string) => {
      // Cada parámetro declarado debe aparecer en el SQL y el WHERE no puede quedar incompleto.
      for (const nombre of Object.keys(params)) assert.match(texto, new RegExp(`@${nombre}\\b`));
      assert.doesNotMatch(texto, /=\s*\n\s*AND/);
      alConsultar(params.email); return { recordset: filas };
    },
  };
  const database = { get pool() { return Promise.resolve({ request: () => request }); } };
  return new MobileAuthService(database as unknown as DatabaseService, config as unknown as ConfigService);
}

const base = { 'auth.secret': 'secreto', 'auth.googleClientIds': [CLIENTE], 'auth.tokenTtlHours': 720 };
const usuario = { User_Logon: 'dortiz', User_Fullname: 'Ortiz, Dominick', User_Email: 'persona@grupopecuario.pe', User_EsAdmin: 1, Rol: null };

test('sin GOOGLE_CLIENT_IDS responde 503', async () => {
  await assert.rejects(
    servicio({ 'auth.secret': 'secreto' }, []).loginGoogle({ idToken: tokenGoogle({}), deviceId: null }, llaves),
    (e: unknown) => e instanceof ServiceUnavailableException && /GOOGLE_CLIENT_IDS/.test(e.message),
  );
});

test('un correo de un usuario activo inicia sesión con el mismo token del ERP', async () => {
  let consultado: unknown;
  const r = await servicio(base, [usuario], (e) => { consultado = e; })
    .loginGoogle({ idToken: tokenGoogle({}), deviceId: 'abc123' }, llaves);
  assert.equal(consultado, 'persona@grupopecuario.pe');
  assert.equal(r.user.username, 'dortiz');
  assert.equal(r.user.isAdmin, true);
  assert.equal(verifyMobileToken(r.token, 'secreto')?.deviceId, 'abc123');
});

test('cuenta no registrada, correo repetido o sin verificar: 403 sin token', async () => {
  const pedir = (filas: unknown[], datos = {}) =>
    servicio(base, filas).loginGoogle({ idToken: tokenGoogle(datos), deviceId: null }, llaves);
  await assert.rejects(pedir([]), (e: unknown) => e instanceof ForbiddenException);
  await assert.rejects(pedir([usuario, { ...usuario, User_Logon: 'otro' }]), (e: unknown) => e instanceof ForbiddenException);
  await assert.rejects(pedir([usuario], { email_verified: false }), /no está verificado/);
});

test('con GOOGLE_ALLOWED_DOMAINS solo entran cuentas de ese dominio', async () => {
  const conDominio = { ...base, 'auth.googleAllowedDomains': ['grupopecuario.pe'] };
  await assert.rejects(
    servicio(conDominio, [usuario]).loginGoogle({ idToken: tokenGoogle({}), deviceId: null }, llaves),
    /corporativa/,
  );
  const r = await servicio(conDominio, [usuario]).loginGoogle({ idToken: tokenGoogle({ hd: 'grupopecuario.pe' }), deviceId: null }, llaves);
  assert.equal(r.user.username, 'dortiz');
});

test('un token inválido responde 401', async () => {
  await assert.rejects(
    servicio(base, [usuario]).loginGoogle({ idToken: tokenGoogle({ aud: 'otra' }), deviceId: null }, llaves),
    (e: unknown) => e instanceof UnauthorizedException,
  );
});

test('la validación rechaza cuerpos sin idToken', () => {
  assert.throws(() => parseMobileGoogleLogin({}), /no es válido/);
  assert.throws(() => parseMobileGoogleLogin({ idToken: 'a.b.c', deviceId: 'x' }), /no es válido/);
});
