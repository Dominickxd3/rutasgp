import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import type { ConfigService } from '@nestjs/config';

import { signMobileToken } from '../../../comun/autenticacion/mobile-token';
import type { DatabaseService } from '../../../baseDatos/database.service';
import { LOGO } from '../../checklist/utilidades/logo';
import type { ClientGeofencesService } from '../../geocercasClientes/servicios/client-geofences.service';
import type { ClientGeofence } from '../../geocercasClientes/validaciones/client-geofences.validation';
import { compararGeocerca, type EntregaGuardada } from '../utilidades/reporte-entrega';
import type { DespachoCelularService } from './despacho-celular.service';
import { EvidenciasEntregaService } from './evidencias-entrega.service';

const ENTREGA = '0a000000-0000-4000-8000-000000000001';
const FOTO = '0a000000-0000-4000-8000-000000000002';
const FIRMA = '0a000000-0000-4000-8000-000000000003';
const entrega = (cambios: Partial<EntregaGuardada> = {}): EntregaGuardada => ({
  id: ENTREGA, destinationId: 'ped-12', confirmedTimestamp: Date.parse('2026-12-23T10:05:00-05:00'), result: 'COMPLETA', clientId: '7', plate: 'EJE-001',
  receiverName: 'Receptor de Prueba', notes: null, latitude: -12, longitude: -77, accuracyMeters: 8, lastKnown: null, ...cambios,
});
const geocerca = (radius: number) => [{
  name: 'Tienda', clienteId: 7, geometry: { shape: 'circle', latitude: -12.001, longitude: -77, radius },
}] as unknown as ClientGeofence[];

class Prueba extends EvidenciasEntregaService {
  protected override async buscar(id: string, celular: string | null = null) { return id === ENTREGA && (!celular || celular === 'cel') ? entrega() : null; }
  protected override async buscarEntre() { return [entrega()]; }
}

test('compara dónde se entregó con la geocerca del cliente', () => {
  assert.equal(compararGeocerca(entrega(), 7, geocerca(150)).estado, 'DENTRO');
  const fuera = compararGeocerca(entrega(), 7, geocerca(50));
  assert.equal(fuera.estado, 'FUERA');
  assert.ok(fuera.metros! > 55 && fuera.metros! < 66);
  assert.equal(compararGeocerca(entrega(), 9, geocerca(50)).estado, 'SIN_GEOCERCA');
  assert.equal(compararGeocerca(entrega({ latitude: null, longitude: null }), 7, geocerca(50)).estado, 'SIN_UBICACION');
});

test('guarda fotos y firma, las copia a la carpeta con su PDF y no duplica', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'entregas-'));
  const compartida = await mkdtemp(join(tmpdir(), 'compartida-'));
  try {
    const valores: Record<string, unknown> = { 'auth.secret': 'secreto-de-prueba', 'checklist.photosDir': raiz, 'checklist.carpetaDir': compartida };
    const servicio = new Prueba({} as DatabaseService, { get: (clave: string, otro: unknown) => valores[clave] ?? otro } as unknown as ConfigService,
      { resumir: async () => new Map([[12, { numero: '0012', cliente: 'BODEGA / EJEMPLO', clienteId: 7 }]]) } as unknown as DespachoCelularService,
      { list: async () => geocerca(50) } as unknown as ClientGeofencesService);
    const token = (deviceId: string) => `Bearer ${signMobileToken({ sub: 'u', name: 'U', role: 'CONDUCTOR', deviceId, exp: Date.now() + 3_600_000 } as Parameters<typeof signMobileToken>[0], 'secreto-de-prueba')}`;

    await servicio.porCopiar(ENTREGA);
    assert.equal(await servicio.copiarPendientes(), 1, 'el PDF sale aunque falten las fotos');
    await assert.rejects(servicio.recibir(ENTREGA, FOTO, 'FOTO_PRODUCTO', LOGO, token('otro')), /no pertenece/);
    await assert.rejects(servicio.recibir(ENTREGA, FOTO, '../x', LOGO, token('cel')), /Tipo/);
    await assert.rejects(servicio.recibir(ENTREGA, FOTO, 'FIRMA', Buffer.from('no es una foto'), token('cel')), /JPEG/);
    for (const [id, tipo] of [[FOTO, 'FOTO_PRODUCTO'], [FIRMA, 'FIRMA'], [FOTO, 'FOTO_PRODUCTO']]) await servicio.recibir(ENTREGA, id, tipo, LOGO, token('cel'));
    assert.equal(await servicio.copiarPendientes(), 1);
    assert.equal(await servicio.copiarPendientes(), 0);

    const dia = join(compartida, 'EJE-001', '2026-12 Diciembre', '23', 'Entregas');
    const nombre = 'Entrega 10-05 Pedido 0012 BODEGA - EJEMPLO 0a00';
    assert.deepEqual((await readdir(dia)).sort(), [`Fotos ${nombre}`], 'la constancia no se copia: solo la ve un administrador en la web');
    assert.equal((await readdir(join(dia, `Fotos ${nombre}`))).length, 2);

    const { deliveries: [vista] } = await servicio.listar('2026-12-23', '2026-12-23');
    assert.deepEqual([vista.order, vista.geofence.status, vista.photos.length], ['0012', 'FUERA', 2]);
    assert.ok((await servicio.foto(ENTREGA, FIRMA)).length > 0);
    assert.equal((await servicio.pdf(ENTREGA)).content.subarray(0, 5).toString(), '%PDF-');
  } finally {
    await Promise.all([raiz, compartida].map((carpeta) => rm(carpeta, { recursive: true, force: true })));
  }
});
