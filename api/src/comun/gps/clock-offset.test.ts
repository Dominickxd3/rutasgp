import assert from 'node:assert/strict';
import test from 'node:test';

import { clockAheadMinutes } from './clock-offset';

test('reconoce el reloj adelantado 8 horas pese al retraso de recepción', () => {
  for (const seconds of [28_685, 28_800, 28_847, 28_987]) assert.equal(clockAheadMinutes(seconds), 480);
});

test('no corrige relojes correctos, envíos tardíos ni desfases sin explicación', () => {
  for (const seconds of [null, 0, -5, 120, 300, -40_000, 28_800 + 420]) assert.equal(clockAheadMinutes(seconds), 0);
});
