import assert from 'node:assert/strict';
import test from 'node:test';

import { limaDayStart } from './notification-dates';
import { mergeAlerts, replaceRange, withRead, type StoredAlert } from './notification-history';

const MIN = 60_000;
const alert = (id: string, minute: number, change: Partial<StoredAlert> = {}): StoredAlert =>
  ({ id, kind: 'salida', unitId: '1', plate: 'AAA-111', sede: 'Grupo Pecuario', at: minute * MIN, ...change });

test('lo detectado en vivo no se repite cuando llega del servidor, y sigue leído', () => {
  const read = withRead({ until: 0, ids: [] }, 'vivo-1');
  const merged = mergeAlerts([alert('evento-9', 98)], [alert('vivo-1', 100)], read);
  assert.deepEqual(merged.map(({ id, read: seen }) => [id, seen]), [['evento-9', true]]);
});

test('otro camión, otro tipo u otra hora son novedades distintas', () => {
  const stored = [alert('evento-9', 98)];
  const live = [alert('v1', 100, { unitId: '2' }), alert('v2', 100, { kind: 'retorno' }), alert('v3', 200)];
  assert.deepEqual(mergeAlerts(stored, live, { until: 0, ids: [] }).map(({ id }) => id), ['v3', 'v1', 'v2', 'evento-9']);
});

test('actualizar hoy conserva los días anteriores ya cargados', () => {
  const stored = [alert('hoy-1', 2_000), alert('ayer', 1_000)];
  const updated = replaceRange(stored, [alert('hoy-1', 2_000), alert('hoy-2', 2_100)], 1_500 * MIN, 2_200 * MIN);
  assert.deepEqual(updated.map(({ id }) => id), ['hoy-2', 'hoy-1', 'ayer']);
});

test('todo lo anterior a «marcar todo» queda leído', () => {
  const merged = mergeAlerts([alert('a', 10), alert('b', 30)], [], { until: 20 * MIN, ids: [] });
  assert.deepEqual(merged.map(({ id, read }) => [id, read]), [['b', false], ['a', true]]);
});

test('el día empieza a la medianoche de Lima', () => {
  assert.equal(limaDayStart(Date.parse('2026-12-21T04:59:00Z')), Date.parse('2026-12-20T05:00:00Z'));
  assert.equal(limaDayStart(Date.parse('2026-12-21T05:00:00Z')), Date.parse('2026-12-21T05:00:00Z'));
});
