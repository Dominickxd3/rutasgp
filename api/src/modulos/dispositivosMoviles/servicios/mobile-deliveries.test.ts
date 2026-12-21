import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDeliveries } from './mobile-deliveries.service';

const delivery = {
  id: '052c23d1-de8e-4b15-ab9b-467d1e8634ab',
  deviceId: 'a1b2c3',
  dispatchId: 'Despacho-10',
  destinationId: 'Destino-20',
  confirmedTimestamp: 1_796_965_499_615,
  result: 'COMPLETA',
};

test('conserva la última ubicación conocida y enviada como referencias distintas', () => {
  const lastSent = { latitude: -12.05, longitude: -77.04, accuracyMeters: 12,
    gpsTimestamp: delivery.confirmedTimestamp - 300_000, ageSeconds: 300 };
  const lastKnown = { ...lastSent, latitude: -12.04,
    gpsTimestamp: delivery.confirmedTimestamp - 150_000, ageSeconds: 150 };
  const [stored] = parseDeliveries({ deliveries: [{ ...delivery, lastSent, lastKnown }] }, delivery.deviceId);
  assert.deepEqual(stored.lastSent, lastSent);
  assert.deepEqual(stored.lastKnown, lastKnown);
  assert.equal(stored.locationStatus, 'LAST_KNOWN');
  assert.equal(stored.latitude, null);
});

test('acepta una entrega anterior sin metadatos de ubicación', () => {
  const [stored] = parseDeliveries({ deliveries: [delivery] }, delivery.deviceId);
  assert.equal(stored.locationStatus, 'NO_POSITION');
  assert.equal(stored.lastSent, null);
});

test('rechaza entregar un lote con el identificador de otro celular', () => {
  assert.throws(() => parseDeliveries({ deliveries: [delivery] }, 'otraSesion'));
});
