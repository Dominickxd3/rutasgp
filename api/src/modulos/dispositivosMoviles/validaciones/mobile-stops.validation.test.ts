import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStops } from './mobile-stops.validation';

const parada = {
  id: '052c23d1-de8e-4b15-ab9b-467d1e8634ab', deviceId: 'a1b2c3', plate: 'PRU-001', providerUnitId: 900001, dispatchId: null,
  startTimestamp: 1_796_965_499_615, endTimestamp: null, latitude: -12.05, longitude: -77.04, accuracyMeters: 8,
  alertTimestamp: 1_796_966_099_615, skipReason: null, foreignClient: 'Cliente de prueba',
  responseStatus: 'PENDIENTE', reason: null, notes: null, responseTimestamp: null, updatedTimestamp: 1_796_966_099_700,
};
const leer = (cambios: object) => parseStops({ stops: [{ ...parada, ...cambios }] }, 'a1b2c3')[0];

test('conserva la hora de inicio y acepta una parada que sigue en curso', () => {
  assert.deepEqual(leer({}), parada);
});

test('acepta la parada respondida y la que no pidió el motivo', () => {
  const respondida = leer({ responseStatus: 'RESPONDIDA', reason: 'OTRO', notes: 'Llanta baja', endTimestamp: parada.updatedTimestamp });
  assert.equal(respondida.reason, 'OTRO');
  assert.equal(respondida.notes, 'Llanta baja');
  for (const skipReason of ['BASE', 'CLIENTE_DEL_DESPACHO', 'SIN_DESPACHO', 'TODO_ENTREGADO']) {
    assert.equal(leer({ alertTimestamp: null, responseStatus: 'NO_REQUERIDA', skipReason }).skipReason, skipReason);
  }
});

test('rechaza lo que no corresponde', () => {
  for (const mal of [{ id: 'x' }, { deviceId: 'otro' }, { startTimestamp: null }, { startTimestamp: 1.5 }, { latitude: 95 },
    { skipReason: 'PORQUE_SI' }, { responseStatus: 'X' }, { reason: '<b>' }, { notes: 'a'.repeat(501) }, { updatedTimestamp: null }]) {
    assert.throws(() => leer(mal), /inválido/, JSON.stringify(mal));
  }
  assert.throws(() => parseStops({ stops: [] }, 'a1b2c3'));
  assert.throws(() => parseStops({ stops: Array(51).fill(parada) }, 'a1b2c3'));
});
