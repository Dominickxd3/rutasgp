import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { ForbiddenException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

import { verificarIdTokenGoogle, type GoogleIdentity, type ObtenerLlaves } from '../../../comun/autenticacion/google-id-token';
import { verifyMobileToken } from '../../../comun/autenticacion/mobile-token';
import type { DatabaseService } from '../../../baseDatos/database.service';
import { MobileAuthService } from './mobile-auth.service';
import { parseMobileGoogleLogin } from '../validaciones/mobile-auth.validation';
import type { MobileGoogleAccountsService } from './mobile-google-accounts.service';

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

type Estado = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';

/** Servicio con una tabla de cuentas falsa en memoria. */
function servicio(valores: Record<string, unknown>, estado: Estado = 'PENDIENTE', rol = 'CONDUCTOR', celularVinculado?: string, retirado = false) {
  const config = { get: (k: string, def?: unknown) => (k in valores ? valores[k] : def) };
  const registros: Array<{ sub: string; email: string; deviceId: string | null; modelo: string | null }> = [];
  const auditados: Array<{ accion: string; cuenta: string }> = [];
  const cuentas = {
    async registrarIntento(id: GoogleIdentity, deviceId: string | null, modelo: string | null) {
      registros.push({ sub: id.subject, email: id.email, deviceId, modelo });
      return { id: 1, email: id.email, name: id.name, status: estado, role: rol };
    },
    async estaAprobada() { return estado === 'APROBADA'; },
  };
  const database = { get pool() { return Promise.reject(new Error('no debe consultar el ERP')); } };
  const svc = new MobileAuthService(
    database as unknown as DatabaseService,
    config as unknown as ConfigService,
    cuentas as unknown as MobileGoogleAccountsService,
    { async vincular(_c: string, deviceId: string) { return { deviceId: celularVinculado ?? deviceId }; } } as never,
    { async registrarIngreso(accion: string, cuenta: string) { auditados.push({ accion, cuenta }); } } as never,
    { async celularRetirado() { return retirado; } } as never,
  );
  return { svc, registros, auditados };
}

const base = { 'auth.secret': 'secreto', 'auth.googleClientIds': [CLIENTE], 'auth.tokenTtlHours': 720 };
const entrar = (valores: Record<string, unknown>, estado?: Estado, datos = {}) =>
  servicio(valores, estado).svc.loginGoogle({ idToken: tokenGoogle(datos), deviceId: 'abc123', deviceModel: 'Samsung A15' }, llaves);

test('sin GOOGLE_CLIENT_IDS responde 503', async () => {
  await assert.rejects(entrar({ 'auth.secret': 'secreto' }),
    (e: unknown) => e instanceof ServiceUnavailableException && /GOOGLE_CLIENT_IDS/.test(e.message));
});

test('la primera vez la cuenta queda pendiente: 403 con aviso y sin consultar el ERP', async () => {
  const { svc, registros } = servicio(base, 'PENDIENTE');
  await assert.rejects(
    svc.loginGoogle({ idToken: tokenGoogle({}), deviceId: 'abc123', deviceModel: 'Samsung A15' }, llaves),
    (e: unknown) => e instanceof ForbiddenException && /solicitud de acceso fue enviada/.test(e.message),
  );
  assert.deepEqual(registros, [{ sub: '123', email: 'persona@grupopecuario.pe', deviceId: 'abc123', modelo: 'Samsung A15' }]);
});

test('una cuenta aprobada recibe token de Google vinculado al celular', async () => {
  const r = await entrar(base, 'APROBADA');
  const token = verifyMobileToken(r.token, 'secreto');
  assert.equal(token?.sub, 'persona@grupopecuario.pe');
  assert.equal(token?.src, 'google');
  assert.equal(token?.deviceId, 'abc123');
  assert.equal(r.user.isAdmin, false);
  assert.equal(r.user.role, 'conductor');
});

test('el rol elegido al aprobar la cuenta llega a la app', async () => {
  const token = { idToken: tokenGoogle({}), deviceId: 'abc123', deviceModel: 'Samsung A15' };
  const admin = await servicio(base, 'APROBADA', 'ADMIN').svc.loginGoogle(token, llaves);
  assert.equal(admin.user.role, 'admin');
  assert.equal(admin.user.isAdmin, true);
  const supervisor = await servicio(base, 'APROBADA', 'SUPERVISOR').svc.loginGoogle(token, llaves);
  assert.equal(supervisor.user.role, 'supervisor');
  assert.equal(supervisor.user.isAdmin, false);
});

test('una cuenta rechazada o sin correo verificado no entra', async () => {
  await assert.rejects(entrar(base, 'RECHAZADA'), /no tiene acceso/);
  await assert.rejects(entrar(base, 'APROBADA', { email_verified: false }), /no está verificado/);
});

test('con GOOGLE_ALLOWED_DOMAINS solo entran cuentas de ese dominio', async () => {
  const conDominio = { ...base, 'auth.googleAllowedDomains': ['grupopecuario.pe'] };
  await assert.rejects(entrar(conDominio, 'APROBADA'), /corporativa/);
  const r = await entrar(conDominio, 'APROBADA', { hd: 'grupopecuario.pe' });
  assert.equal(r.user.email, 'persona@grupopecuario.pe');
});

test('un token inválido responde 401', async () => {
  await assert.rejects(entrar(base, 'APROBADA', { aud: 'otra' }), (e: unknown) => e instanceof UnauthorizedException);
});

test('renovar una sesión de Google exige que la cuenta siga aprobada', async () => {
  const token = (await entrar(base, 'APROBADA')).token;
  await assert.rejects(servicio(base, 'RECHAZADA').svc.refresh(token), /ya no está aprobada/);
});

test('la validación rechaza cuerpos sin idToken', () => {
  assert.throws(() => parseMobileGoogleLogin({}), /no es válido/);
  assert.throws(() => parseMobileGoogleLogin({ idToken: 'a.b.c', deviceId: 'x' }), /no es válido/);
});

test('una cuenta registrada en otro celular no entra; un administrador sí', async () => {
  const token = { idToken: tokenGoogle({}), deviceId: 'abc123', deviceModel: 'Samsung A15' };
  await assert.rejects(
    servicio(base, 'APROBADA', 'CONDUCTOR', 'otro-celular').svc.loginGoogle(token, llaves),
    (e: unknown) => e instanceof ForbiddenException && /registrada en otro celular/.test(e.message),
  );
  const admin = await servicio(base, 'APROBADA', 'ADMIN', 'otro-celular').svc.loginGoogle(token, llaves);
  assert.equal(admin.user.isAdmin, true);
});

test('la auditoría anota el ingreso aprobado y el rechazado, no la espera de aprobación', async () => {
  const intento = async (estado: Estado, vinculado?: string) => {
    const { svc, auditados } = servicio(base, estado, 'CONDUCTOR', vinculado);
    await svc.loginGoogle({ idToken: tokenGoogle({}), deviceId: 'abc123', deviceModel: null }, llaves).catch(() => undefined);
    return auditados.map((item) => item.accion);
  };
  assert.deepEqual(await intento('APROBADA'), ['INGRESO']);
  assert.deepEqual(await intento('RECHAZADA'), ['INGRESO_RECHAZADO']);
  assert.deepEqual(await intento('APROBADA', 'otro'), ['INGRESO_RECHAZADO']);
  assert.deepEqual(await intento('PENDIENTE'), []);
});

test('un celular retirado no puede volver a ingresar, ni siquiera un administrador', async () => {
  const { svc, auditados } = servicio(base, 'APROBADA', 'ADMIN', undefined, true);
  await assert.rejects(svc.loginGoogle({ idToken: tokenGoogle({}), deviceId: 'abc123', deviceModel: null }, llaves), /celular fue retirado/);
  assert.deepEqual(auditados.map((item) => item.accion), ['INGRESO_RECHAZADO']);
});
