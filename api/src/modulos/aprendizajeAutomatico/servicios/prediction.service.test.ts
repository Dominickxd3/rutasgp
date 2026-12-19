import assert from 'node:assert/strict';
import test from 'node:test';

import { PredictionService } from './prediction.service';

const request = { idVehiculo: 9, idSede: 1, salidaUtc: '2026-12-18T11:00:00Z', pedidosPlanificados: 12, pesoKg: 850 };
const service = (enabled: boolean) => new PredictionService({
  get: (key: string) => ({ 'ml.enabled': enabled, 'ml.baseUrl': 'http://ml.test', 'ml.timeoutMs': 500 })[key],
} as any);

test('apagado no llama al servicio ni entrega predicciones', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  assert.deepEqual(await service(false).status(), { activado: false, disponible: false, version: null });
  await assert.rejects(service(false).tripDuration(request), { status: 503 });
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('encendido pero sin modelo o sin servicio informa que no está disponible', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 503 }));
  await assert.rejects(service(true).tripDuration(request), { status: 503 });
  fetchMock.mock.mockImplementation(async () => { throw new TypeError('caído'); });
  assert.deepEqual(await service(true).status(), { activado: true, disponible: false, version: null });
});
