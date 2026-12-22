import assert from 'node:assert/strict';
import test from 'node:test';

import type { DatabaseService } from '../../../baseDatos/database.service';
import { AccessValidityService } from './access-validity.service';

function servicio(responder: () => number) {
  let consultas = 0;
  const request = { input: () => request, query: async () => { consultas += 1; return { recordset: [{ vigente: responder() }] }; } };
  const database = { pool: Promise.resolve({ request: () => request }) } as unknown as DatabaseService;
  return { svc: new AccessValidityService(database), consultas: () => consultas };
}
const sesion = { sub: 'ana@example.com', src: 'google' as const, deviceId: 'cel1' };

test('al quitar el acceso la sesión abierta deja de valer en la siguiente petición', async () => {
  let vigente = 1;
  const { svc, consultas } = servicio(() => vigente);
  assert.equal(await svc.sesionVigente(sesion), true);
  assert.equal(await svc.sesionVigente(sesion), true);
  assert.equal(consultas(), 1, 'no consulta la base en cada posición');
  vigente = 0;
  svc.olvidar();
  assert.equal(await svc.sesionVigente(sesion), false);
});

test('si la base no responde no cierra la sesión de los celulares', async () => {
  const { svc } = servicio(() => { throw new Error('sin conexión'); });
  assert.equal(await svc.sesionVigente(sesion), true);
});
