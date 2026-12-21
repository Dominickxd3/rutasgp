import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { ConfigService } from '@nestjs/config';

import type { DatabaseService } from '../../../baseDatos/database.service';
import { carpetaDelDia, nombreSeguro, pdfInspeccion, type Registro } from '../utilidades/carpeta';
import { CarpetaService, type FotoPendiente, type InspeccionPendiente } from './carpeta.service';

const ID = '11111111-1111-4111-8111-111111111111';
const FOTO = '22222222-2222-4222-8222-222222222222';
const registro: Registro = {
  id: ID, plate: 'AFT-456', operationalDate: '2026-12-31', userId: 'chofer',
  // Cerrada a las 00:10 del 1 de enero en Lima: pertenece al 31 de diciembre.
  startedAt: Date.UTC(2027, 0, 1, 4, 40), completedAt: Date.UTC(2027, 0, 1, 5, 10),
  departure: '01:00', padlocks: '2', notes: 'Todo (casi) bien \\ ok',
  inspector: { dni: '00000001', nombres: 'Ana', apellidos: 'Núñez Peña', cargo: 'Conductora', area: 'COM DISTRIBUCION - 2020' },
  catalog: [
    { number: 7, section: 'Neumáticos', name: 'Estado de neumáticos', criticality: 'ALTA' },
    { number: 16, section: 'Carga', name: 'Cantidad de candados al salir', criticality: 'MEDIA' },
  ],
  answers: { 7: { answer: 'NO', risk: true, reasons: ['Corte'], observation: 'Llanta posterior', photos: [FOTO] }, 16: { answer: '' } },
  signature: [[[0.1, 0.8], [0.5, 0.2], [0.9, 0.7]]],
};

class ServicioPrueba extends CarpetaService {
  readonly guardada: InspeccionPendiente = {
    deviceId: 'cel1', id: ID, fecha: '2026-12-31', placa: 'AFT-456', json: JSON.stringify(registro),
  };
  inspecciones = [this.guardada];
  fotos: FotoPendiente[] = [{ deviceId: 'cel1', id: ID, foto: FOTO.toUpperCase(), control: 7 }];
  constructor(raiz: string, locales: string) {
    super({} as DatabaseService, {
      get: (clave: string) => clave === 'checklist.carpetaDir' ? raiz : locales,
    } as unknown as ConfigService);
  }
  protected override async inspeccionesPendientes() { return this.inspecciones; }
  protected override async fotosPendientes() { return this.fotos; }
  protected override async buscarInspeccion() { return this.guardada; }
  protected override async marcarInspeccion() { this.inspecciones = []; }
  protected override async marcarFoto() { this.fotos = []; }
}
async function conCarpeta(prueba: (base: string) => Promise<void>) {
  const base = await mkdtemp(join(tmpdir(), 'carpeta-'));
  try { await prueba(base); } finally { await rm(base, { recursive: true }); }
}

test('crea placa, mes y día con el PDF y las fotos aparte; sin red queda pendiente', () => conCarpeta(async (base) => {
  const raiz = join(base, 'red');
  const servicio = new ServicioPrueba(raiz, join(base, 'local'));
  assert.equal(await servicio.copiarPendientes(), 0);
  assert.equal(servicio.inspecciones.length + servicio.fotos.length, 2);

  await mkdir(join(base, 'local', '2026-12-31', ID), { recursive: true });
  await writeFile(join(base, 'local', '2026-12-31', ID, `${FOTO}.jpg`), 'foto');
  await mkdir(raiz);
  assert.equal(await servicio.copiarPendientes(), 2);
  assert.equal(servicio.inspecciones.length + servicio.fotos.length, 0);

  const dia = join(raiz, 'AFT-456', '2026-12 Diciembre', '31');
  assert.deepEqual((await readdir(dia)).sort(), ['Checklist 00-10 Ana Núñez Peña.pdf', 'Fotos 00-10 Ana Núñez Peña']);
  const foto = '01 Estado de neumáticos - FALLA (1).jpg';
  assert.deepEqual(await readdir(join(dia, 'Fotos 00-10 Ana Núñez Peña')), [foto]);
  assert.equal(await readFile(join(dia, 'Fotos 00-10 Ana Núñez Peña', foto), 'utf8'), 'foto');
}));

test('una foto con problemas no detiene el PDF', () => conCarpeta(async (base) => {
  const servicio = new ServicioPrueba(base, join(base, 'no-existe'));
  assert.equal(await servicio.copiarPendientes(), 1);
  assert.equal(servicio.fotos.length, 1);
}));

test('los nombres no pueden salir de la carpeta', () => {
  assert.equal(nombreSeguro('..'), 'SIN NOMBRE');
  assert.ok(!/[\\/]/.test(nombreSeguro('../../x')));
  assert.equal(carpetaDelDia('raiz', 'a/b', '2026-01-05'), join('raiz', 'A-B', '2026-01 Enero', '05'));
});

test('el PDF tiene índice correcto, tildes y varias páginas si hace falta', () => {
  const pdf = pdfInspeccion({ ...registro, notes: 'palabra '.repeat(1500) }).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-1.4') && pdf.includes('Ana Núñez Peña') && pdf.includes('RIESGO INMEDIATO'));
  assert.equal((pdf.match(/palabra/g) ?? []).length, 1500);
  assert.ok((pdf.match(/\/Type \/Page /g) ?? []).length > 1);
  const inicio = Number(/startxref\n(\d+)/.exec(pdf)![1]);
  assert.ok(pdf.slice(inicio).startsWith('xref'));
  [...pdf.slice(inicio).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) =>
    assert.ok(pdf.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)));
});
