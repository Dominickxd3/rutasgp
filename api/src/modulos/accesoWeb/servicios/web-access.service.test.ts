import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { ConfigService } from '@nestjs/config';

import { parseWebLogin } from '../validaciones/web-access.validation';
import { WebAccessService } from './web-access.service';
import type { WebGoogleService } from './web-google.service';
import type { WebUsersService } from './web-users.service';

const user = { username: 'jperez', fullName: 'Pérez, Juan', email: '', role: 'Administrador' };

function build(secret = 'secreto') {
  const state = { active: true };
  const users = {
    findByCredentials: async (name: string, password: string) => (name === 'jperez' && password === 'buena' ? user : null),
    findActive: async () => (state.active ? user : null),
  };
  const google = {
    login: async () => ({ ...user, username: 'juan@correo.pe' }),
    findActive: async (email: string) => (email === 'juan@correo.pe' ? { ...user, username: email } : null),
  };
  const config = { get: (key: string, fallback: unknown) => (key === 'auth.secret' ? secret : fallback) };
  return { state, access: new WebAccessService(
    users as unknown as WebUsersService, google as unknown as WebGoogleService, config as unknown as ConfigService) };
}
const status = (code: number) => (error: { getStatus(): number }) => error.getStatus() === code;

test('con la contraseña correcta abre una sesión que luego se reconoce', async () => {
  const { access, state } = build();
  const { cookie } = await access.login({ username: 'jperez', password: 'buena' });
  assert.deepEqual(await access.current(cookie), user);
  assert.equal(await access.current(undefined), null);
  assert.equal(await access.current(access.logoutCookie()), null);
  state.active = false;
  assert.equal(await access.current(cookie), null, 'un usuario dado de baja pierde la sesión');
});

test('la sesión de Google se revisa contra las cuentas de Google, no contra el ERP', async () => {
  const { access, state } = build();
  const { cookie } = await access.loginGoogle('a.b.c');
  state.active = false;
  assert.equal((await access.current(cookie))?.username, 'juan@correo.pe');
});

test('cinco contraseñas incorrectas bloquean el usuario, aunque después acierte', async () => {
  const { access } = build();
  for (let i = 0; i < 5; i += 1) {
    await assert.rejects(access.login({ username: 'jperez', password: 'mala' }), status(401));
  }
  await assert.rejects(access.login({ username: 'jperez', password: 'buena' }), status(429));
});

test('sin AUTH_SECRET no se emiten sesiones', async () => {
  await assert.rejects(build('').access.login({ username: 'jperez', password: 'buena' }), status(503));
});

test('rechaza datos vacíos o con formato raro antes de consultar la base', () => {
  for (const body of [null, {}, { username: 'a', password: '' }, { username: "a' OR 1=1", password: 'x' }, { username: { a: 1 }, password: 'x' }]) {
    assert.throws(() => parseWebLogin(body), status(400));
  }
  assert.deepEqual(parseWebLogin({ username: ' jperez ', password: ' x ' }), { username: 'jperez', password: ' x ' });
});
