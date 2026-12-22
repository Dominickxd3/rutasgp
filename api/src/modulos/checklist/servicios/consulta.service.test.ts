import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { ConfigService } from '@nestjs/config';

import type { DatabaseService } from '../../../baseDatos/database.service';
import { LOGO } from '../utilidades/logo';
import { ConsultaService, type InspeccionGuardada } from './consulta.service';

const ID = '11111111-1111-4111-8111-111111111111';
const FOTO = '22222222-2222-4222-8222-222222222222';
const PENDIENTE = '33333333-3333-4333-8333-333333333333';
const estado = (codigo: number) => (e: { getStatus(): number }) => e.getStatus() === codigo;

class ConsultaPrueba extends ConsultaService {
  constructor(carpeta: string, private readonly firmada = false) {
    super({} as DatabaseService, { get: () => carpeta } as unknown as ConfigService);
  }
  protected override async buscarLista() { return []; }
  protected override async camiones() { return ['AFT-758']; }
  protected override async buscar(id: string): Promise<InspeccionGuardada | null> {
    return id !== ID ? null : {
      date: '2026-12-21', plate: 'AFT-758', receivedAt: new Date(0), received: [FOTO.toUpperCase()], supervisor: null, note: null, signedAt: null,
      supervisorUser: null, signature: null,
      ...(this.firmada ? { supervisor: 'Supervisor Prueba', note: 'Conforme', signedAt: new Date(0), supervisorUser: 's', signature: '[[[0,0],[1,1]]]' } : {}),
      json: JSON.stringify({ id, plate: 'AFT-758', operationalDate: '2026-12-21', startedAt: 1, completedAt: 2, userId: 'c',
        inspector: { dni: '00000001', nombres: 'Ana', apellidos: 'Prueba' }, answers: { 7: { answer: 'NO', photos: [FOTO, PENDIENTE] } } }),
    };
  }
}

test('entrega solo las fotos registradas y recibidas de ese checklist', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'consulta-'));
  try {
    await mkdir(join(carpeta, '2026-12-21', ID), { recursive: true });
    await writeFile(join(carpeta, '2026-12-21', ID, `${FOTO}.jpg`), 'foto');
    const servicio = new ConsultaPrueba(carpeta);
    assert.equal((await servicio.foto(ID, FOTO)).toString(), 'foto');
    await assert.rejects(servicio.foto(ID, PENDIENTE), estado(404));
    await assert.rejects(servicio.foto(FOTO, FOTO), estado(404));
    await assert.rejects(servicio.foto(ID, '../../secreto'), estado(400));
  } finally { await rm(carpeta, { recursive: true }); }
});

test('el detalle y el PDF salen del registro guardado', async () => {
  const servicio = new ConsultaPrueba('');
  const detalle = await servicio.detalle(ID);
  assert.deepEqual([detalle.plate, detalle.conformity, detalle.controls[0]!.photos.map((f) => f.received)], ['AFT-758', null, [true, false]]);
  const pdf = await servicio.pdf(ID);
  assert.match(pdf.name, /^AFT-758 2026-12-21 Checklist .*\.pdf$/);
  assert.equal(pdf.content.subarray(0, 5).toString(), '%PDF-');
});

test('entrega la flota junto con las inspecciones y rechaza placas raras', async () => {
  const servicio = new ConsultaPrueba('');
  assert.deepEqual((await servicio.listar('2026-12-21', '2026-12-21')).vehicles, ['AFT-758']);
  await assert.doesNotReject(servicio.listar('2026-12-01', '2026-12-21', 'AFT-758'));
  await assert.rejects(servicio.listar('2026-12-01', '2026-12-21', "A' OR 1=1"), estado(400));
});

test('el PDF descargado lleva las fotos recibidas y la conformidad del supervisor', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'consulta-'));
  try {
    const sinFirma = (await new ConsultaPrueba(carpeta).pdf(ID)).content.toString('latin1');
    const imagenes = (texto: string) => texto.match(/DCTDecode/g)?.length ?? 0;
    assert.doesNotMatch(sinFirma, /Supervisor Prueba/);
    await mkdir(join(carpeta, '2026-12-21', ID), { recursive: true });
    await writeFile(join(carpeta, '2026-12-21', ID, `${FOTO}.jpg`), LOGO);
    const servicio = new ConsultaPrueba(carpeta, true);
    const pdf = (await servicio.pdf(ID)).content.toString('latin1');
    assert.match(pdf, /Supervisor Prueba/);
    assert.equal(imagenes(pdf), imagenes(sinFirma) + 1);
    assert.deepEqual((await servicio.detalle(ID)).conformity?.signature, [[[0, 0], [1, 1]]]);
  } finally { await rm(carpeta, { recursive: true }); }
});
