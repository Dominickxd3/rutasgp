import assert from 'node:assert/strict';
import test from 'node:test';

import { collectorOutages, SIGNAL_LOST_MOVING_MS, signalChanges } from './signal-gaps';

const MIN = 60_000;
const DAY = 1_440 * MIN;

test('avisa a los 30 minutos sin señal y cuando vuelve', () => {
  assert.deepEqual(signalChanges({ last: 100 * MIN, next: 160 * MIN }, [], 0, DAY),
    [{ kind: 'sin-senal', at: 130 * MIN }, { kind: 'senal', at: 160 * MIN }]);
  assert.deepEqual(signalChanges({ last: 100 * MIN, next: 120 * MIN }, [], 0, DAY), []);
});

test('un camión que aún no vuelve solo tiene la pérdida, y solo pasada la media hora', () => {
  assert.deepEqual(signalChanges({ last: 100 * MIN, next: null }, [], 0, 200 * MIN), [{ kind: 'sin-senal', at: 130 * MIN }]);
  assert.deepEqual(signalChanges({ last: 100 * MIN, next: null }, [], 0, 110 * MIN), []);
});

test('cada día muestra solo lo que ocurrió en él', () => {
  assert.deepEqual(signalChanges({ last: -100 * MIN, next: 10 * MIN }, [], 0, DAY), [{ kind: 'senal', at: 10 * MIN }]);
});

test('si el que se detuvo fue el sistema, no se culpa al camión', () => {
  const outages = collectorOutages([1 * MIN, 2 * MIN, 60 * MIN, 61 * MIN], 0, 62 * MIN);
  assert.deepEqual(outages, [{ from: 2 * MIN, to: 60 * MIN }]);
  assert.deepEqual(signalChanges({ last: 1 * MIN, next: 60 * MIN }, outages, 0, DAY), []);
  assert.equal(signalChanges({ last: 61 * MIN, next: 120 * MIN }, outages, 0, DAY).length, 2);
});

test('un celular que iba en marcha se avisa a los 10 minutos', () => {
  assert.deepEqual(signalChanges({ last: 100 * MIN, next: null }, [], 0, 115 * MIN, SIGNAL_LOST_MOVING_MS), [{ kind: 'sin-senal', at: 110 * MIN }]);
});
