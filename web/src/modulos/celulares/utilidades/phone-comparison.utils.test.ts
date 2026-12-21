import assert from 'node:assert/strict';
import test from 'node:test';

import type { MobileLiveResult } from '../servicios/mobile-devices.service';
import { companionWarning, togetherLabel, comparisonPoints, filterTracks, isPhonePlate } from './phone-comparison.utils';

const track = (longitude: number) => ({
  vehicleId: 1, plate: 'X', trail: [],
  last: { latitude: -12, longitude, time: '2026-12-19T17:00:00.000Z', speedKmh: 0 },
  road: [{ kind: 'matched' as const, coordinates: [[longitude, -12], [longitude, -12.1]] as [number, number][] }],
});
const data = {
  from: '', to: '',
  devices: [{ phone: track(-77), truck: track(-76), stopList: [{ type: 'BASE' }] }],
} as unknown as MobileLiveResult;

test('distingue celulares de camiones por la placa', () => {
  assert.equal(isPhonePlate('CEL-D91BCE0C'), true);
  assert.equal(isPhonePlate('C8H-713'), false);
  assert.equal(isPhonePlate('CEA-844'), false);
});

test('muestra solo la línea marcada sin perder los datos originales', () => {
  const truckOnly = filterTracks(data, { phone: false, truck: true })!.devices[0];
  assert.equal(truckOnly.phone, null);
  assert.equal(truckOnly.stopList.length, 0);
  assert.ok(truckOnly.truck);
  assert.equal(filterTracks(data, { phone: true, truck: false })!.devices[0].truck, null);
  assert.equal(filterTracks(data, { phone: true, truck: true }), data);
  assert.ok(data.devices[0].phone);
});

test('encuadra las dos rutas y la última posición del celular', () => {
  assert.equal(comparisonPoints(data.devices[0]).length, 5);
});

test('avisa si el celular no va con su camión y no inventa avisos', () => {
  const base = { deviceId: 'a', assignedPlate: 'CJT-915', vehicleId: null, plate: null, matchPct: null, separatedAt: null };
  assert.match(companionWarning({ ...base, status: 'SE_QUEDO', separatedAt: '2026-12-19T17:32:00Z' })!, /CJT-915 viaja sin este celular/);
  assert.equal(companionWarning({ ...base, status: 'OTRO_CAMION', vehicleId: 5, plate: 'CNK-742' }), 'Viaja con CNK-742, no con su camión asignado CJT-915.');
  assert.equal(companionWarning({ ...base, status: 'SIN_EVIDENCIA' }), null);
  assert.equal(companionWarning(undefined), null);
});

test('estar estacionados juntos no cuenta como viajar juntos', () => {
  const comparison = { phoneKm: 0, truckKm: 30, pairedSamples: 400, averageSeparationM: 1200, maxSeparationM: 7900, togetherPct: 82, currentSeparationM: 7900 };
  assert.deepEqual(togetherLabel({ ...comparison, travelTogetherPct: 0 }), { label: 'Juntos en ruta', pct: 0 });
  assert.deepEqual(togetherLabel({ ...comparison, travelTogetherPct: null }), { label: 'Juntos', pct: 82 });
});
