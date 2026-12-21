import assert from 'node:assert/strict';
import test from 'node:test';

import { parseMobileDiagnostics } from './mobile-diagnostics.validation';

const NOW = Date.UTC(2026, 11, 21, 20);

test('acepta un diagnóstico completo', () => {
  const result = parseMobileDiagnostics({
    timestamp: NOW, batteryPercent: 78, charging: true, accuracyMeters: 4.6, connection: 'DATOS_MOVILES',
    pendingPositions: 0, storageFreeBytes: 41_000_000_000, appVersionName: ' 1.7 ', appVersionCode: 11,
  }, NOW);
  assert.equal(result.batteryPercent, 78);
  assert.equal(result.charging, true);
  assert.equal(result.accuracyMeters, 4.6);
  assert.equal(result.pendingPositions, 0);
  assert.equal(result.appVersionName, '1.7');
  assert.equal(result.observedAt, new Date(NOW).toISOString());
});

test('lo que la app no informa queda vacío, no en cero', () => {
  const result = parseMobileDiagnostics({ timestamp: NOW, batteryPercent: null }, NOW);
  assert.equal(result.batteryPercent, null);
  assert.equal(result.pendingPositions, null);
  assert.equal(result.locationEnabled, null);
  assert.equal(result.connection, null);
});

test('rechaza valores imposibles', () => {
  assert.throws(() => parseMobileDiagnostics(null, NOW));
  assert.throws(() => parseMobileDiagnostics({ batteryPercent: 50 }, NOW));
  assert.throws(() => parseMobileDiagnostics({ timestamp: NOW, batteryPercent: 101 }, NOW));
  assert.throws(() => parseMobileDiagnostics({ timestamp: NOW, charging: 'sí' }, NOW));
  assert.throws(() => parseMobileDiagnostics({ timestamp: NOW, connection: '5G' }, NOW));
  assert.throws(() => parseMobileDiagnostics({ timestamp: NOW + 3_600_000 }, NOW));
});
