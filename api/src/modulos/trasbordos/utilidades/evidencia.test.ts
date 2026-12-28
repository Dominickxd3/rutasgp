import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { FotoTrasbordo, TipoFoto, Trasbordo } from '../tipos/trasbordo.types';
import { avisosDeEvidencia, fotosDelRol, fotosQueFaltan, metrosEntre, paraCelular } from './evidencia';

const camion = (vehicleId: number, plate: string) => ({ orderId: vehicleId, number: 'OD-2026-000' + vehicleId, vehicleId, plate, driver: 'Chofer', assistant: null, position: null });
const foto = (type: TipoFoto, at: string): FotoTrasbordo => ({ id: type, type, source: 'WEB', by: 'x', at, takenAt: null, position: null });
const base: Trasbordo & { unitId: string } = {
  id: 7, unitId: '90', type: 'PROPIO', reason: 'NO_LLEGA', note: null, date: '2026-12-28', at: '2026-12-28T15:00:00.000Z', registeredBy: 'x', registeredAt: '2026-12-28T15:00:00.000Z',
  from: camion(1, 'AAA-001'), to: camion(2, 'BBB-002'), plate: null, receiver: null, document: null, agency: null, voucher: null, meters: null,
  orders: [{ id: 10, number: '10', client: 'Cliente', zone: null, weightKg: 5 }], photos: [], missing: ['ENTREGA', 'RECEPCION'], received: null, cancelled: null,
};

test('entre camiones propios prueban los dos; con un externo, la mercadería y su documento', () => {
  assert.deepEqual(fotosQueFaltan('PROPIO', [{ type: 'ENTREGA' }]), ['RECEPCION']);
  assert.deepEqual(fotosQueFaltan('CLIENTE', []), ['MERCADERIA', 'GUIA']);
  assert.deepEqual(fotosQueFaltan('AGENCIA', [{ type: 'MERCADERIA' }, { type: 'COMPROBANTE' }]), []);
  assert.deepEqual(fotosDelRol('PROPIO', 'RECEPCION'), ['RECEPCION']);
  assert.deepEqual(fotosDelRol('AGENCIA', 'RECEPCION'), []);
});

test('cada celular ve solo su parte, y nada si se anuló o no participó', () => {
  assert.deepEqual([paraCelular(base, 1)?.role, paraCelular(base, 1)?.missingPhotos, paraCelular(base, 1)?.confirmPending], ['ENTREGA', ['ENTREGA'], false]);
  assert.deepEqual([paraCelular(base, 2)?.role, paraCelular(base, 2)?.confirmPending], ['RECEPCION', true]);
  assert.equal(paraCelular(base, 3), null);
  assert.equal(paraCelular({ ...base, cancelled: { by: 'x', at: base.at, reason: 'error' } }, 1), null);
});

test('avisa a los 15 minutos sin fotos y queda resuelto si llegan después', () => {
  assert.deepEqual([avisosDeEvidencia([base])[0].status, avisosDeEvidencia([base])[0].at.toISOString()], ['FALTA', '2026-12-28T15:15:00.000Z']);
  const tarde = avisosDeEvidencia([{ ...base, photos: [foto('ENTREGA', '2026-12-28T15:05:00.000Z'), foto('RECEPCION', '2026-12-28T15:40:00.000Z')] }]);
  assert.deepEqual([tarde[0].status, tarde[0].resolvedAt?.toISOString()], ['RESUELTO', '2026-12-28T15:40:00.000Z']);
  assert.deepEqual(avisosDeEvidencia([{ ...base, photos: [foto('ENTREGA', '2026-12-28T15:05:00.000Z'), foto('RECEPCION', '2026-12-28T15:10:00.000Z')] }]), []);
  assert.deepEqual(avisosDeEvidencia([{ ...base, cancelled: { by: 'x', at: '2026-12-28T15:03:00.000Z', reason: 'error' } }]), []);
});

test('mide la distancia entre los dos camiones', () => {
  assert.equal(metrosEntre({ latitude: -12, longitude: -77 }, { latitude: -12, longitude: -77 }), 0);
  const km = metrosEntre({ latitude: -12, longitude: -77 }, { latitude: -12.01, longitude: -77 });
  assert.ok(km > 1100 && km < 1125);
});
