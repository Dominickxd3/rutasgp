import assert from 'node:assert/strict';
import test from 'node:test';

import type { GeofenceRecord } from '../tipos/geofence.types';
import { buildGeofenceLabels, geofenceLabelPoint } from './geofence-labels';

const square = (lat: number, lon: number, d = 0.002) => ({ shape: 'polygon' as const, vertices: [
  { latitude: lat, longitude: lon }, { latitude: lat, longitude: lon + d },
  { latitude: lat + d, longitude: lon + d }, { latitude: lat + d, longitude: lon }] });

test('el punto de la etiqueta es el centro del polígono o del círculo', () => {
  const point = geofenceLabelPoint(square(-12, -77));
  assert.ok(Math.abs(point.latitude - -11.999) < 1e-7);
  assert.ok(Math.abs(point.longitude - -76.999) < 1e-7);
  assert.deepEqual(geofenceLabelPoint({ shape: 'circle', latitude: -12, longitude: -77, radius: 80 }),
    { latitude: -12, longitude: -77 });
});

test('en una L el centro queda dentro de la figura, no en el promedio de vértices', () => {
  const l = { shape: 'polygon' as const, vertices: [
    { latitude: 0, longitude: 0 }, { latitude: 0, longitude: 3 }, { latitude: 1, longitude: 3 },
    { latitude: 1, longitude: 1 }, { latitude: 3, longitude: 1 }, { latitude: 3, longitude: 0 }] };
  const point = geofenceLabelPoint(l);
  assert.ok(point.latitude < 1.5 && point.longitude < 1.5);
});

test('cada etiqueta lleva el nombre y el color de su geocerca y marca la seleccionada', () => {
  const records: GeofenceRecord[] = [
    { id: 'a', name: 'Planta', geometry: square(-12, -77), color: '#7c3aed' },
    { id: 'b', name: '', geometry: square(-11, -76) },
  ];
  const [a, b] = buildGeofenceLabels(records, 'a');
  assert.equal(a.name, 'Planta');
  assert.equal(a.color, '#7c3aed');
  assert.equal(a.selected, true);
  assert.equal(b.name, 'Geocerca');
  assert.equal(b.selected, false);
  assert.equal(a.count, null);
});

test('las sedes llevan el contador de camiones dentro; los clientes no', () => {
  const records: GeofenceRecord[] = [
    { id: 's', name: 'Canto Bello 177', sedeNombre: 'Grupo Pecuario', geometry: square(-12, -77) },
    { id: 'c', name: 'Bodega', purpose: 'cliente', geometry: square(-11, -76) },
  ];
  const [sede, client] = buildGeofenceLabels(records, null, undefined, { counts: new Map([['s', 13], ['c', 2]]), named: true });
  assert.equal(sede.count, 13);
  assert.equal(sede.detail, '13 vehículos en sede');
  assert.equal(client.count, null);
  assert.equal(client.named, true);
});
