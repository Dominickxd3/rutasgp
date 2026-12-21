import assert from 'node:assert/strict';
import test from 'node:test';

import type { MobileDevice, MobileDiagnostics } from '../servicios/mobile-devices.service';
import { diagnosticRows } from './device-diagnostics';
import { formatAgo, parseModel } from './device-format';
import { currentNotice, deviceAttention, deviceCondition, deviceCounts, filterDevices, type DeviceFilters } from './device-status';

const NOW = Date.UTC(2026, 11, 21, 20);
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const device = (id: string, change: Partial<MobileDevice> = {}): MobileDevice => ({
  deviceId: id, model: 'SAMSUNG SM-A235M (Android 14)', lastUser: null, firstSeenAt: ago(9_000), lastSeenAt: ago(1),
  lastGpsAt: ago(1), locationState: null, vehicleId: 1, plate: `AAA-${id}`, providerUnitId: 1, assignedBy: null,
  assignedAt: null, active: true, ...change,
});
const diagnostics = (change: Partial<MobileDiagnostics>): MobileDiagnostics => ({
  observedAt: ago(1), batteryPercent: null, charging: null, powerSaveMode: null, batteryUnrestricted: null, gpsServiceRunning: null,
  locationEnabled: null, preciseLocationGranted: null, backgroundLocationGranted: null, accuracyMeters: null, connection: null,
  pendingPositions: null, storageFreeBytes: null, storageTotalBytes: null, appVersionName: null, appVersionCode: null, ...change,
});
const off = (minutes: number) => ({ state: 'UBICACION_DESACTIVADA' as const, plate: '', observedAt: ago(minutes) });

test('separa comunicación, GPS y asignación', () => {
  assert.equal(deviceCondition(device('1'), NOW), 'operativo');
  assert.equal(deviceCondition(device('1', { plate: null }), NOW), 'operativo');
  assert.equal(deviceCondition(device('1', { lastGpsAt: ago(10) }), NOW), 'gps_desactualizado');
  assert.equal(deviceCondition(device('1', { lastGpsAt: null }), NOW), 'gps_desactualizado');
  assert.equal(deviceCondition(device('1', { lastSeenAt: ago(30), lastGpsAt: ago(30) }), NOW), 'sin_comunicacion');
  assert.equal(deviceCondition(device('1', { lastGpsAt: ago(60), locationState: off(50) }), NOW), 'gps_desactivado');
  assert.equal(deviceCondition(device('1', { active: false }), NOW), 'retirado');
});

test('un aviso histórico no es una incidencia vigente', () => {
  // Llegó GPS después del aviso
  assert.equal(currentNotice(device('1', { lastGpsAt: ago(20), locationState: off(50) })), null);
  assert.equal(deviceCondition(device('1', { lastGpsAt: ago(20), locationState: off(50) }), NOW), 'gps_desactualizado');
  // El diagnóstico posterior dice que la ubicación está activa
  const solved = device('1', { lastGpsAt: ago(90), locationState: off(50), diagnostics: diagnostics({ locationEnabled: true }) });
  assert.equal(currentNotice(solved), null);
  // Apagarse no significa que el GPS esté desactivado
  assert.equal(currentNotice(device('1', { lastGpsAt: ago(90), locationState: { ...off(50), state: 'APAGADO_REPORTADO' } })), null);
  assert.ok(currentNotice(device('1', { lastGpsAt: ago(90), locationState: off(50) })));
});

test('cuenta, filtra y pone primero las incidencias con camión', () => {
  const list = [
    device('1'),
    device('2', { plate: null, lastSeenAt: ago(9_000), lastGpsAt: null }),
    device('3', { lastSeenAt: ago(900), lastGpsAt: ago(7_000), identity: { imei: '356789012345678', imei2: null, serialNumber: null } }),
    device('4', { active: false, plate: null }),
  ];
  const base: DeviceFilters = { scope: 'todos', query: '', condition: 'todas', sort: 'prioridad', retired: false };
  assert.deepEqual(deviceCounts(list, NOW), { todos: 3, asignados: 2, sin_asignar: 1, sin_gps: 2, retirados: 1 });
  const ids = (change: Partial<DeviceFilters>) => filterDevices(list, { ...base, ...change }, NOW).map((item) => item.deviceId);
  assert.deepEqual(ids({}), ['3', '2', '1']);
  assert.deepEqual(ids({ scope: 'sin_gps' }), ['3', '2']);
  assert.deepEqual(ids({ condition: 'operativo' }), ['1']);
  assert.deepEqual(ids({ query: '35678901' }), ['3']);
  assert.deepEqual(ids({ retired: true }), ['4']);
  assert.deepEqual(ids({ sort: 'placa' }), ['1', '3', '2']);
});

test('el diagnóstico ausente es «No disponible», nunca un valor inventado', () => {
  assert.ok(diagnosticRows(device('1'), NOW, null).every((row) => row.value === null && row.tone === 'neutral'));
  const rows = Object.fromEntries(diagnosticRows(device('1', { diagnostics: diagnostics({
    accuracyMeters: 4.7, pendingPositions: 0, storageFreeBytes: 41_200_000_000, preciseLocationGranted: true,
    backgroundLocationGranted: true, appVersionName: '1.6', appVersionCode: 10 }) }), NOW, { code: 11, name: '1.7' })
    .map((row) => [row.id, row]));
  assert.equal(rows.accuracy.value, '5 metros');
  assert.deepEqual([rows.pending.value, rows.pending.tone], ['0', 'ok']);
  assert.equal(rows.storage.value, '41 GB');
  assert.equal(rows.permissions.value, 'Concedidos');
  assert.deepEqual([rows.version.value, rows.version.tone], ['1.6 · hay 1.7', 'warn']);
  assert.equal(rows.connection.value, null);
  const old = diagnosticRows(device('1', { diagnostics: diagnostics({ observedAt: ago(90), pendingPositions: 5 }) }), NOW, null);
  assert.equal(old.find((row) => row.id === 'pending')?.tone, 'neutral');
});

test('separa fabricante, modelo y sistema', () => {
  assert.deepEqual(parseModel('MOTOROLA moto g77 (Android 16)'),
    { maker: 'Motorola', model: 'moto g77', system: 'Android 16', name: 'Motorola moto g77' });
  assert.equal(parseModel(null).name, 'Modelo desconocido');
  assert.equal(formatAgo(new Date(NOW + 60_000).toISOString(), NOW), 'Hace un momento');
  assert.equal(formatAgo(ago(15 * 60), NOW), 'Hace 15 h');
});

test('la atención explica lo comprobado y no confunde un aviso viejo con el problema actual', () => {
  assert.equal(deviceAttention(device('1'), NOW), null);
  const lost = deviceAttention(device('1', { lastSeenAt: ago(900), lastGpsAt: ago(7_000), locationState: off(6_990) }), NOW);
  assert.equal(lost?.title, 'Sin comunicación');
  assert.match(lost?.text ?? '', /Último aviso antes de eso: Ubicación desactivada/);
  const solved = deviceAttention(device('1', { lastGpsAt: ago(20), locationState: off(50) }), NOW);
  assert.doesNotMatch(solved?.text ?? '', /desactivada/);
  assert.match(deviceAttention(device('1', { lastGpsAt: null }), NOW)?.text ?? '', /nunca se ha recibido/);
});
