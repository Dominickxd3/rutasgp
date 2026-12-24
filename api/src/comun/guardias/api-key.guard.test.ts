import assert from 'node:assert/strict';
import test from 'node:test';

import { signMobileToken } from '../autenticacion/mobile-token';
import { signWebSession, WEB_SESSION_COOKIE } from '../autenticacion/web-session';
import { ApiKeyGuard } from './api-key.guard';

const guard = new ApiKeyGuard(
  { get: (key: string) => ({ apiKey: 'clave', 'auth.secret': 'secreto' })[key] } as any,
  { getAllAndOverride: () => false } as any,
);
const allowed = (method: string, url: string, headers: Record<string, string>) => {
  try {
    return guard.canActivate({
      switchToHttp: () => ({ getRequest: () => ({ method, url, headers }) }), getHandler: () => null, getClass: () => null,
    } as any);
  } catch { return false; }
};
const token = signMobileToken({ sub: 'x', name: 'X', deviceId: 'abc', exp: Date.now() + 60_000 }, 'secreto');

test('el token del celular solo abre sus propias rutas, con o sin parámetros', () => {
  const bearer = { authorization: `Bearer ${token}` };
  assert.equal(allowed('POST', '/api/mobile/positions/batch', bearer), true);
  assert.equal(allowed('POST', '/api/mobile/device/diagnostics', bearer), true);
  assert.equal(allowed('POST', '/api/mobile/device/diagnostics', {}), false);
  assert.equal(allowed('GET', '/api/mobile/device/config?version=3', bearer), true);
  assert.equal(allowed('GET', '/api/trips', bearer), false);
  assert.equal(allowed('GET', '/api/trips?x=/api/mobile/device/config', bearer), false);
});

test('están permitidas todas las rutas que llama la app con su token', () => {
  const bearer = { authorization: `Bearer ${token}` };
  for (const ruta of [
    'POST /api/mobile/positions/batch', 'POST /api/mobile/events/batch',
    'POST /api/mobile/deliveries/batch', 'POST /api/mobile/deliveries/photos?entrega=a&foto=b&tipo=FIRMA',
    'POST /api/mobile/stops/batch',
    'GET /api/mobile/device/config?deviceId=a', 'GET /api/mobile/device/changes?deviceId=a&since=1',
    'POST /api/mobile/device/diagnostics', 'POST /api/mobile/device/location-states',
    'POST /api/mobile/checklist/personal', 'POST /api/mobile/checklist/inspecciones', 'POST /api/mobile/checklist/fotos',
    'GET /api/mobile/checklist/supervision', 'GET /api/mobile/checklist/supervision/detalle',
    'GET /api/mobile/checklist/supervision/foto', 'POST /api/mobile/checklist/supervision/conformidad',
  ]) {
    const [metodo, url] = ruta.split(' ');
    assert.equal(allowed(metodo, url, bearer), true, ruta);
    assert.equal(allowed(metodo, url, {}), false, `${ruta} sin sesión`);
  }
  // Ver las entregas es de la web, no del celular
  assert.equal(allowed('GET', '/api/deliveries', bearer), false);
  assert.equal(allowed('GET', '/api/long-stops', bearer), false);
});

test('la sesión de la web abre la API y pone el nombre real en la auditoría', () => {
  const session = signWebSession({ username: 'jperez', name: 'Pérez, Juan', expiresAt: Date.now() + 60_000 }, 'secreto');
  const headers: Record<string, string> = { cookie: `${WEB_SESSION_COOKIE}=${session}`, 'x-usuario': 'Otra persona' };
  assert.equal(allowed('GET', '/api/trips', headers), true);
  assert.equal(headers['x-usuario'], 'Pérez, Juan');
  assert.equal(allowed('GET', '/api/trips', { cookie: `${WEB_SESSION_COOKIE}=falsa.firma` }), false);
  assert.equal(allowed('GET', '/api/trips', { cookie: `${WEB_SESSION_COOKIE}=${token}` }), false);
});

test('sin clave no se entra y con la clave correcta sí', () => {
  assert.equal(allowed('GET', '/api/trips', {}), false);
  assert.equal(allowed('GET', '/api/trips', { 'x-api-key': 'otra' }), false);
  assert.equal(allowed('GET', '/api/trips', { 'x-api-key': 'clave' }), true);
});
