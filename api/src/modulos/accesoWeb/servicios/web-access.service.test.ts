import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { ConfigService } from '@nestjs/config';

import type { AccessAuditService } from '../../accesoMovil/mobile-auth.module';
import { parseMotivo, parsePuntoOpcional, parseUbicacion, parseUbicacionDeIngreso, parseWebLogin } from '../validaciones/web-access.validation';
import { WebAccessService } from './web-access.service';
import type { WebGoogleService } from './web-google.service';
import type { WebUsersService } from './web-users.service';

const user = { username: 'jperez', fullName: 'Pérez, Juan', email: '', role: 'Administrador', canEdit: true };

function build(secret = 'secreto') {
  const state = { active: true };
  const audited: string[] = [];
  const audit = { registrarIngreso: async (action: string, account: string, _device: null, ip: string | null, _detail: string, origin: string) => { audited.push([action, account, ip, origin].join(' ')); },
    guardarUbicacion: async (action: string, account: string, point: { latitude: number }) => { audited.push(`PUNTO ${action} ${account} ${point.latitude}`); return true; },
    anotarSinUbicacion: async (action: string, account: string, motivo: string) => { audited.push(`SIN PUNTO ${action} ${account} ${motivo}`); return true; } };
  const users = {
    findByCredentials: async (name: string, password: string) => (name === 'jperez' && password === 'buena' ? user : null),
    findActive: async () => (state.active ? user : null),
  };
  const google = {
    login: async () => ({ ...user, username: 'juan@correo.pe' }),
    findActive: async (email: string) => (email === 'juan@correo.pe' ? { ...user, username: email } : null),
  };
  const config = { get: (key: string, fallback: unknown) => (key === 'auth.secret' ? secret : fallback) };
  return { state, audited, access: new WebAccessService(
    users as unknown as WebUsersService, google as unknown as WebGoogleService, config as unknown as ConfigService, audit as unknown as AccessAuditService) };
}
const PUNTO = { latitude: -12, longitude: -77, accuracyM: 20 };
const status = (code: number) => (error: { getStatus(): number }) => error.getStatus() === code;

test('con la contraseña correcta abre una sesión que luego se reconoce', async () => {
  const { access, state } = build();
  const { cookie } = await access.login({ username: 'jperez', password: 'buena' }, PUNTO);
  assert.deepEqual(await access.current(cookie), user);
  assert.equal(await access.current(undefined), null);
  assert.equal(await access.current(access.logoutCookie()), null);
  state.active = false;
  assert.equal(await access.current(cookie), null, 'un usuario dado de baja pierde la sesión');
});

test('la sesión de Google se revisa contra las cuentas de Google, no contra el ERP', async () => {
  const { access, state } = build();
  const { cookie } = await access.loginGoogle('a.b.c', PUNTO);
  state.active = false;
  assert.equal((await access.current(cookie))?.username, 'juan@correo.pe');
});

test('cinco contraseñas incorrectas bloquean el usuario, aunque después acierte', async () => {
  const { access } = build();
  for (let i = 0; i < 5; i += 1) {
    await assert.rejects(access.login({ username: 'jperez', password: 'mala' }, PUNTO), status(401));
  }
  await assert.rejects(access.login({ username: 'jperez', password: 'buena' }, PUNTO), status(429));
});

test('cada ingreso y cada rechazo de la web queda en la auditoría con su IP', async () => {
  const { access, audited } = build();
  await assert.rejects(access.login({ username: 'jperez', password: 'mala' }, PUNTO, '1.2.3.4'), status(401));
  await access.login({ username: 'jperez', password: 'buena' }, PUNTO, '1.2.3.4');
  await access.loginGoogle('a.b.c', PUNTO, '5.6.7.8');
  assert.deepEqual(audited, ['INGRESO_RECHAZADO jperez 1.2.3.4 WEB', 'INGRESO jperez 1.2.3.4 WEB', 'PUNTO INGRESO jperez -12',
    'INGRESO juan@correo.pe 5.6.7.8 WEB', 'PUNTO INGRESO juan@correo.pe -12']);
});

test('sin AUTH_SECRET no se emiten sesiones', async () => {
  await assert.rejects(build('').access.login({ username: 'jperez', password: 'buena' }, PUNTO), status(503));
});

test('rechaza datos vacíos o con formato raro antes de consultar la base', () => {
  for (const body of [null, {}, { username: 'a', password: '' }, { username: "a' OR 1=1", password: 'x' }, { username: { a: 1 }, password: 'x' }]) {
    assert.throws(() => parseWebLogin(body), status(400));
  }
  assert.deepEqual(parseWebLogin({ username: ' jperez ', password: ' x ' }), { username: 'jperez', password: ' x ' });
});

test('la salida y el punto del ingreso se anotan solo con una sesión válida', async () => {
  const { access, audited } = build();
  const { cookie } = await access.login({ username: 'jperez', password: 'buena' }, PUNTO, '1.2.3.4');
  const point = parseUbicacion({ latitude: -12.04, longitude: -77.03, accuracy: 35.6 });
  assert.equal(point.accuracyM, 36);
  await access.saveLocation(cookie, point);
  await assert.rejects(access.saveLocation(undefined, point), status(401));
  await access.recordLogout(cookie, '1.2.3.4', point);
  await access.recordLogout(undefined, '1.2.3.4');
  assert.deepEqual(audited, ['INGRESO jperez 1.2.3.4 WEB', 'PUNTO INGRESO jperez -12', 'PUNTO INGRESO jperez -12.04', 'SALIDA jperez 1.2.3.4 WEB', 'PUNTO SALIDA jperez -12.04']);
  for (const bad of [null, {}, { latitude: 91, longitude: 0 }, { latitude: '-12', longitude: -77 }, { latitude: NaN, longitude: 0 }]) {
    assert.throws(() => parseUbicacion(bad), status(400));
    assert.equal(parsePuntoOpcional(bad), null);
  }
});

test('si el navegador no da el punto se anota el motivo, solo de los conocidos', async () => {
  const { access, audited } = build();
  const { cookie } = await access.login({ username: 'jperez', password: 'buena' }, PUNTO, '1.2.3.4');
  const motivo = parseMotivo({ motivo: 'BLOQUEADA' });
  assert.match(motivo ?? '', /bloqueado/);
  await access.saveNoLocation(cookie, motivo!);
  await assert.rejects(access.saveNoLocation(undefined, motivo!), status(401));
  assert.equal(audited.at(-1), `SIN PUNTO INGRESO jperez ${motivo}`);
  await access.recordLogout(cookie, '1.2.3.4', null, motivo);
  assert.equal(audited.at(-1), `SIN PUNTO SALIDA jperez ${motivo}`);
  for (const bad of [null, {}, { motivo: 'toString' }, { motivo: '<b>' }, { motivo: 1 }]) assert.equal(parseMotivo(bad), null);
});

test('sin ubicación no se puede ingresar', () => {
  for (const body of [null, {}, { ubicacion: null }, { ubicacion: { motivo: 'BLOQUEADA' } }, { ubicacion: { latitude: 200, longitude: 0 } }]) {
    assert.throws(() => parseUbicacionDeIngreso(body), status(400));
  }
  assert.deepEqual(parseUbicacionDeIngreso({ ubicacion: { latitude: -12, longitude: -77, accuracy: 20 } }), PUNTO);
});
