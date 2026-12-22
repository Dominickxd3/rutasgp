import assert from 'node:assert/strict';
import test from 'node:test';

import type { GeofenceRecord } from '../tipos/geofence.types';
import type { DirectoryResponse } from '../tipos/location.types';
import { locationsToCsv, parseLocationsCsv } from './locations-csv';
import { buildLocations, filterLocations, locationCounts } from './locations.utils';

const plant: GeofenceRecord = { id: 'g1', name: 'Geocerca 1', sedeNombre: 'Grupo Pecuario S.A.C.', geometry: {
  shape: 'polygon', vertices: [{ latitude: -12, longitude: -77 }, { latitude: -12, longitude: -76.999 },
    { latitude: -11.999, longitude: -76.999 }, { latitude: -11.999, longitude: -77 }] } };
const client = { id: 'c1', name: 'Bodega Ñaña', kind: 'cliente' as const, color: null, clienteId: 1520, active: true,
  geometry: { shape: 'circle' as const, latitude: -12.05, longitude: -77.05, radius: 60 }, createdAt: '', updatedAt: '' };
const directory: DirectoryResponse = { audit: false, zones: false, customers: { 1520: 'BODEGA ÑAÑA SAC' },
  locations: [client, { ...client, id: 'c2', name: 'Mercado viejo', clienteId: null, active: false }] };
const units = [{ placa: 'AFT-758', latitud: -11.9995, longitud: -76.9995 }, { placa: 'CEL-0001', latitud: -11.9995, longitud: -76.9995 }];

test('une sedes, clientes del servidor y zonas del navegador, con camiones dentro', () => {
  const zone: GeofenceRecord = { id: 'z1', name: 'Cochera', purpose: 'zona',
    geometry: { shape: 'circle', latitude: -12.1, longitude: -77.1, radius: 50 } };
  const rows = buildLocations([plant, zone], directory, units);
  assert.deepEqual(rows.map((r) => r.id), ['g1', 'c1', 'z1', 'c2']);
  assert.deepEqual(rows[0].platesInside, ['AFT-758']); // el celular no cuenta
  assert.equal(rows[1].subtitle, 'BODEGA ÑAÑA SAC · 1520');
  assert.equal(rows[2].storage, 'navegador');
  assert.equal(rows[3].active, false);
  assert.equal(locationCounts(rows).inPlant, 1);
  assert.deepEqual(filterLocations(rows, { tab: 'todas', query: 'nana', status: 'todas', shape: 'todas' }).map((r) => r.id), ['c1']);
  assert.equal(filterLocations(rows, { tab: 'cliente', query: '', status: 'inactivas', shape: 'todas' }).length, 1);
});

test('exporta con separador ; y coma decimal, y lee el CSV de vuelta', () => {
  const csv = locationsToCsv(buildLocations([plant], directory, units));
  assert.ok(csv.startsWith('\uFEFFUbicación;Tipo'));
  assert.match(csv, /Bodega Ñaña;Cliente;BODEGA ÑAÑA SAC · 1520;1520;Activa;Círculo;-12,050000;-77,050000;60/);
  const parsed = parseLocationsCsv('nombre;latitud;longitud;radio_m;cliente_erp\n"Bodega; Sur";-12,05;-77,05;;1520\nSin coords;;;;\n', 80, 'zona');
  assert.deepEqual(parsed.rows, [{ line: 2, name: 'Bodega; Sur', latitude: -12.05, longitude: -77.05, radius: 80, clienteId: 1520 }]);
  assert.deepEqual(parsed.errors, ['Línea 3: coordenadas no válidas.']);
  assert.equal(parseLocationsCsv('name,lat,lng\nA,-12.1,-77.1\n', 50, 'zona').rows[0].radius, 50);
  assert.match(parseLocationsCsv('a;b\n1;2', 50, 'zona').errors[0], /Faltan columnas/);
});

test('cada fila toma el color de su clasificación, salvo que tenga uno propio', async () => {
  const { DEFAULT_MAP_STYLES } = await import('../configuracion/map-styles.config');
  const { categoryCounts } = await import('./locations.utils');
  const styled: DirectoryResponse = { ...directory, locations: [
    { ...client, erpClassification: 'principal' },
    { ...client, id: 'c3', clienteId: null, classification: 'tercero', color: '#123456' },
  ] };
  const rows = buildLocations([plant], styled, units, null, { ...DEFAULT_MAP_STYLES, principal: '#AA00AA' });
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(byId.g1.category, 'sede');
  assert.equal(byId.g1.color, DEFAULT_MAP_STYLES.sede);
  assert.equal(byId.c1.category, 'principal');
  assert.equal(byId.c1.color, '#AA00AA');
  assert.equal(byId.c1.colorOverride, null);
  assert.equal(byId.c3.category, 'tercero');
  assert.equal(byId.c3.color, '#123456');
  assert.deepEqual(filterLocations(rows, { tab: 'todas', query: '', status: 'todas', shape: 'todas', category: 'tercero' })
    .map((r) => r.id), ['c3']);
  assert.equal(categoryCounts(rows).principal, 1);
});
