import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { ConfigService } from '@nestjs/config';

import type { DatabaseService } from '../../../baseDatos/database.service';
import { signMobileToken } from '../../../comun/autenticacion/mobile-token';
import type { Inspeccion } from '../utilidades/inspeccion';
import { InspeccionesService } from './inspecciones.service';

const secret = 'secreto-de-prueba';
const auth = (deviceId?: string) =>
  `Bearer ${signMobileToken({ sub: 'chofer', name: 'A', deviceId, exp: Date.now() + 60_000 }, secret)}`;
const ID = '11111111-1111-4111-8111-111111111111';
const FOTO = '22222222-2222-4222-8222-222222222222';
const FOTO_2 = '33333333-3333-4333-8333-333333333333';
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const cuerpo = (extra: object = {}) => ({
  id: ID, deviceId: 'cel1', operationalDate: '2026-12-21', plate: 'ABC-123', unitId: 7, userId: 'chofer',
  startedAt: Date.UTC(2026, 11, 22, 4, 50), completedAt: Date.UTC(2026, 11, 22, 5, 10),
  inspector: { dni: '00000001', nombres: 'Ana', apellidos: 'Prueba Quispe' },
  answers: {
    7: { answer: 'NO', risk: true, photos: [FOTO] },
    16: { answer: 'NO', risk: false, photos: [FOTO_2] },
    1: { answer: 'YES', photos: [] },
  },
  ...extra,
});
const estado = (codigo: number) => (e: { getStatus(): number }) => e.getStatus() === codigo;

class ServicioPrueba extends InspeccionesService {
  guardadas = new Map<string, Inspeccion>();
  recibidas = new Map<string, number>();
  caida = false;
  constructor(carpeta: string) {
    super({} as DatabaseService, {
      get: (clave: string) => clave === 'auth.secret' ? secret : carpeta,
    } as unknown as ConfigService);
  }
  protected override async guardar(deviceId: string, _sync: string, i: Inspeccion) {
    if (this.caida) throw new Error('sin base de datos');
    const clave = `${deviceId}|${i.id}`;
    if (!this.guardadas.has(clave)) this.guardadas.set(clave, i);
    return this.guardadas.get(clave)!.fotos.map((f) => f.id.toUpperCase()).filter((id) => !this.recibidas.has(id.toLowerCase()));
  }
  protected override async buscarFoto(deviceId: string, inspeccion: string, foto: string) {
    const i = this.guardadas.get(`${deviceId}|${inspeccion}`);
    return i?.fotos.some((f) => f.id === foto)
      ? { fechaOperativa: i.fechaOperativa, recibida: this.recibidas.has(foto) } : null;
  }
  protected override async confirmarFoto(_d: string, _i: string, foto: string, tamano: number) {
    this.recibidas.set(foto, tamano);
  }
}
async function conCarpeta(prueba: (servicio: ServicioPrueba, carpeta: string) => Promise<void>) {
  const carpeta = await mkdtemp(join(tmpdir(), 'checklist-'));
  try { await prueba(new ServicioPrueba(carpeta), carpeta); } finally { await rm(carpeta, { recursive: true }); }
}

test('guarda la inspección una sola vez y pide las fotos que faltan', () => conCarpeta(async (servicio, carpeta) => {
  assert.deepEqual((await servicio.recibir(cuerpo(), auth('cel1'))).fotosPendientes.sort(), [FOTO, FOTO_2]);
  const guardada = [...servicio.guardadas.values()][0];
  assert.deepEqual([guardada.hallazgos, guardada.riesgos], [2, 1]);
  assert.equal(guardada.fechaOperativa, '2026-12-21');

  await servicio.recibirFoto(ID, FOTO, jpeg, auth('cel1'));
  await servicio.recibirFoto(ID, FOTO, jpeg, auth('cel1'));
  const carpetaFotos = join(carpeta, '2026-12-21', ID);
  assert.deepEqual(await readdir(carpetaFotos), [`${FOTO}.jpg`]);
  assert.deepEqual(await readFile(join(carpetaFotos, `${FOTO}.jpg`)), jpeg);

  assert.deepEqual((await servicio.recibir(cuerpo(), auth('cel1'))).fotosPendientes, [FOTO_2]);
  assert.equal(servicio.guardadas.size, 1);
}));

test('rechaza sesiones sin celular, datos de otro celular y fotos ajenas', () => conCarpeta(async (servicio) => {
  await assert.rejects(servicio.recibir(cuerpo(), undefined), estado(401));
  await assert.rejects(servicio.recibir(cuerpo(), auth()), estado(401));
  await assert.rejects(servicio.recibir(cuerpo(), auth('cel2')), estado(400));
  await servicio.recibir(cuerpo(), auth('cel1'));
  await assert.rejects(servicio.recibirFoto(ID, ID, jpeg, auth('cel1')), estado(409));
  await assert.rejects(servicio.recibirFoto(ID, FOTO, jpeg, auth('cel2')), estado(409));
  await assert.rejects(servicio.recibirFoto('../../x', FOTO, jpeg, auth('cel1')), estado(400));
  await assert.rejects(servicio.recibirFoto(ID, FOTO, Buffer.from('<html>'), auth('cel1')), estado(400));
}));

test('rechaza inspecciones incompletas', () => conCarpeta(async (servicio) => {
  for (const extra of [
    { completedAt: null }, { inspector: null }, { operationalDate: '2026-02-31' }, { unitId: 0 }, { plate: '' },
    { answers: { 25: { answer: 'YES' } } }, { answers: { 1: { answer: 'QUIZÁ' } } },
    { answers: { 1: { answer: 'NO', photos: ['C:/ruta.jpg'] } } },
    { answers: { 1: { answer: 'NO', photos: [FOTO] }, 2: { answer: 'NO', photos: [FOTO] } } },
  ]) await assert.rejects(servicio.recibir(cuerpo(extra), auth('cel1')), estado(400), JSON.stringify(extra));
}));

test('responde 503 para que el celular reintente si falla la base o falta la carpeta', async () => {
  const servicio = new ServicioPrueba('');
  await servicio.recibir(cuerpo(), auth('cel1'));
  await assert.rejects(servicio.recibirFoto(ID, FOTO, jpeg, auth('cel1')), estado(503));
  servicio.caida = true;
  await assert.rejects(servicio.recibir(cuerpo(), auth('cel1')), estado(503));
});
