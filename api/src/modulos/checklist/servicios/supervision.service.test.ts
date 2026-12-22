import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { ConfigService } from '@nestjs/config';

import type { DatabaseService } from '../../../baseDatos/database.service';
import { signMobileToken } from '../../../comun/autenticacion/mobile-token';
import type { SesionCelular } from '../utilidades/sesion';
import { SupervisionService } from './supervision.service';

const secret = 'secreto-de-prueba';
const auth = (sub: string) => `Bearer ${signMobileToken({ sub, name: sub.toUpperCase(), deviceId: 'cel9', exp: Date.now() + 60_000 }, secret)}`;
const ID = '11111111-1111-4111-8111-111111111111';
const FOTO = '22222222-2222-4222-8222-222222222222';
const OTRA = '33333333-3333-4333-8333-333333333333';
const firma = { firma: [[[0.1, 0.2], [0.5, 0.6]]] };
const estado = (codigo: number) => (e: { getStatus(): number }) => e.getStatus() === codigo;

class ServicioPrueba extends SupervisionService {
  firmadoPor: { usuario: string; nombre: string } | null = null;
  constructor(carpeta = '') {
    super({} as DatabaseService, {
      get: (clave: string) => clave === 'auth.secret' ? secret : carpeta,
    } as unknown as ConfigService);
  }
  protected override async esSupervisor(s: SesionCelular) { return s.sub.startsWith('super'); }
  protected override async buscarLista(firmados: boolean) {
    return firmados ? [] : [{ celular: 'cel1', id: ID, fecha: '2026-12-22', placa: 'ABC-123', inspector: 'Ana', cerrada: new Date(5), hallazgos: 1, riesgos: 0, supervisor: null, firmada: null }];
  }
  protected override async buscarDetalle(c: { celular: string; id: string }) {
    return c.celular === 'cel1' && c.id === ID
      ? { fecha: '2026-12-22', json: '{"plate":"ABC-123"}', recibidas: [FOTO.toUpperCase()], supervisor: null, observacion: null, firmada: null } : null;
  }
  protected override async guardar(_: unknown, s: SesionCelular) { return this.firmadoPor ??= { usuario: s.sub, nombre: s.name }; }
}

test('un conductor no puede ver ni firmar; sin sesión tampoco', async () => {
  const s = new ServicioPrueba();
  for (const tarea of [
    () => s.listar('pendientes', auth('chofer')), () => s.detalle('cel1', ID, auth('chofer')),
    () => s.foto('cel1', ID, FOTO, auth('chofer')), () => s.firmar('cel1', ID, firma, auth('chofer')),
  ]) await assert.rejects(tarea, estado(403));
  await assert.rejects(() => s.listar('pendientes'), estado(401));
  assert.equal(s.firmadoPor, null);
});

test('el supervisor ve la lista, el detalle y solo fotos registradas', async () => {
  const base = await mkdtemp(join(tmpdir(), 'supervision-'));
  try {
    await mkdir(join(base, '2026-12-22', ID), { recursive: true });
    await writeFile(join(base, '2026-12-22', ID, `${FOTO}.jpg`), 'foto');
    const s = new ServicioPrueba(base);
    assert.deepEqual((await s.listar('pendientes', auth('super'))).checklists.map((c) => [c.placa, c.cerrada]), [['ABC-123', 5]]);
    assert.deepEqual((await s.detalle('cel1', ID, auth('super'))).fotosRecibidas, [FOTO]);
    assert.equal((await s.foto('cel1', ID, FOTO, auth('super'))).toString(), 'foto');
    await assert.rejects(() => s.foto('cel1', ID, OTRA, auth('super')), estado(404));
    await assert.rejects(() => s.foto('cel1', ID, '../../x', auth('super')), estado(400));
    await assert.rejects(() => s.listar('otro', auth('super')), estado(400));
  } finally { await rm(base, { recursive: true }); }
});

test('una sola conformidad: repetir no duplica y otro supervisor no la reemplaza', async () => {
  const s = new ServicioPrueba();
  assert.deepEqual(await s.firmar('cel1', ID, firma, auth('super')), { supervisor: 'SUPER' });
  assert.deepEqual(await s.firmar('cel1', ID, firma, auth('super')), { supervisor: 'SUPER' });
  await assert.rejects(() => s.firmar('cel1', ID, firma, auth('super2')), estado(409));
  await assert.rejects(() => s.firmar('cel1', OTRA, firma, auth('super')), estado(404));
});

test('sin una firma dibujada no hay conformidad', async () => {
  const s = new ServicioPrueba();
  for (const body of [null, {}, { firma: [] }, { firma: [[[0.1, 0.1]]] }, { firma: [[[0, 0], [2, 0]]] }, { ...firma, observacion: 'x'.repeat(501) }]) {
    await assert.rejects(() => s.firmar('cel1', ID, body, auth('super')), estado(400));
  }
  assert.equal(s.firmadoPor, null);
});
