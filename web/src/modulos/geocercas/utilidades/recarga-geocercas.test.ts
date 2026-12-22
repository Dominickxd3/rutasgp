import assert from 'node:assert/strict';
import test from 'node:test';

import { escuchar, repartir } from '../../../compartido/tiempoReal/reparto';
import type { Cambio } from '../../../compartido/tiempoReal/cambio.types';
import type { GeofenceRecord } from '../tipos/geofence.types';
import { avisoDeCambio } from './avisos-geocerca';
import { mezclarGeocercas } from './recarga-geocercas';

const geo = (id: string, name = id): GeofenceRecord => ({ id, name, purpose: 'cliente',
  geometry: { shape: 'circle', latitude: -12, longitude: -77, radius: 50 } });
const mezclar = (actuales: GeofenceRecord[], servidor: GeofenceRecord[], extra: { retenidas?: string[]; conocidas?: string[]; registradas?: string[] } = {}) =>
  mezclarGeocercas({ actuales, servidor, retenidas: new Set(extra.retenidas), conocidas: new Set(extra.conocidas),
    registradas: new Set(extra.registradas), esDelServidor: (record) => record.purpose === 'cliente' }).map((record) => record.name);

test('trae lo que otra persona creó o cambió', () => {
  assert.deepEqual(mezclar([geo('a', 'Antes')], [geo('a', 'Después'), geo('b')], { conocidas: ['a'] }), ['Después', 'b']);
});

test('lo que se está editando aquí no se pierde', () => {
  assert.deepEqual(mezclar([geo('a', 'Mi borrador')], [geo('a', 'De otra persona')], { retenidas: ['a'], conocidas: ['a'] }), ['Mi borrador']);
  assert.deepEqual(mezclar([geo('nueva')], [], { retenidas: ['nueva'] }), ['nueva']);
});

test('la que otra persona anuló desaparece, aunque no llegue el directorio', () => {
  assert.deepEqual(mezclar([geo('a')], [], { conocidas: ['a'] }), []);
  assert.deepEqual(mezclar([geo('a')], [], { registradas: ['a'] }), []);
});

test('una que solo está en este navegador se conserva para subirla', () => {
  assert.deepEqual(mezclar([geo('local')], []), ['local']);
});

const cambio = (extra: Partial<Cambio>): Cambio => ({ tema: 'geocercas', accion: 'MODIFICAR', nombre: 'Bodega', usuario: 'Ana', pestana: 'otra', fecha: '', ...extra });

test('cada pantalla recibe solo sus temas y nunca los cambios propios', () => {
  const vistos: string[] = [];
  const cerrar = escuchar(['geocercas'], (cambios) => vistos.push(cambios.map((item) => item.nombre).join() || 'releer'));
  repartir([cambio({ nombre: 'A' }), cambio({ nombre: 'mía', pestana: 'yo' }), cambio({ tema: 'pedidos', nombre: 'P' })], false, 'yo');
  repartir([cambio({ pestana: 'yo' })], false, 'yo');
  repartir([], true, 'yo');
  cerrar();
  repartir([cambio({})], false, 'yo');
  assert.deepEqual(vistos, ['A', 'releer']);
});

test('el aviso dice quién lo hizo, o que fue por el ERP', () => {
  assert.equal(avisoDeCambio(cambio({ accion: 'DESACTIVAR' }))?.title, 'Ana anuló «Bodega»');
  const erp = avisoDeCambio(cambio({ accion: 'DESACTIVAR', porErp: true }));
  assert.equal(erp?.title, 'Geocerca «Bodega» inhabilitada');
  assert.equal(erp?.text, 'El cliente se anuló en el ERP.');
  assert.match(avisoDeCambio(cambio({}), true)?.text ?? '', /quedará tu versión/);
  assert.equal(avisoDeCambio(cambio({ accion: undefined })), null);
});
