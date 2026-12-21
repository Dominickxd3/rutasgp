import assert from 'node:assert/strict';
import test from 'node:test';

import { signMobileToken, verifyMobileToken } from './mobile-token';
import { readWebSession, signWebSession, webSessionCookie, WEB_SESSION_COOKIE } from './web-session';

const session = { username: 'jperez', name: 'Pérez, Juan', expiresAt: 2_000 };
const cookie = (token: string) => `otra=1; ${WEB_SESSION_COOKIE}=${token}`;

test('lee la sesión firmada y rechaza la vencida, la alterada y la de otra clave', () => {
  const token = signWebSession(session, 'secreto');
  assert.deepEqual(readWebSession(cookie(token), 'secreto', 1_000), session);
  assert.equal(readWebSession(cookie(token), 'secreto', 2_000), null);
  assert.equal(readWebSession(cookie(`x${token}`), 'secreto', 1_000), null);
  assert.equal(readWebSession(cookie(token), 'otro', 1_000), null);
  assert.equal(readWebSession(cookie(token), '', 1_000), null);
  assert.equal(readWebSession(undefined, 'secreto'), null);
});

test('el token del celular no sirve en la web, ni el de la web en el celular', () => {
  const mobile = signMobileToken({ sub: 'jperez', name: 'Juan', exp: 2_000 }, 'secreto');
  assert.equal(readWebSession(cookie(mobile), 'secreto', 1_000), null);
  assert.equal(verifyMobileToken(signWebSession(session, 'secreto'), 'secreto', 1_000), null);
});

test('la cookie no es legible por la página y en producción exige HTTPS', () => {
  assert.match(webSessionCookie('t', 60, true), /HttpOnly; SameSite=Strict; Secure$/);
  assert.doesNotMatch(webSessionCookie('t', 60, false), /Secure/);
});
