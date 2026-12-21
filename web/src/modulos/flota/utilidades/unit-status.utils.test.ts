import assert from 'node:assert/strict';
import test from 'node:test';

import type { FleetUnit } from '../tipos/fleet.types';
import { countByStatus, getUnitStatus } from './unit-status.utils';

test('estado de la unidad: en ruta, en ralentí o detenida', () => {
  assert.equal(getUnitStatus({ velocidad: 12, motorEncendido: true }), 'moving');
  assert.equal(getUnitStatus({ velocidad: 0, motorEncendido: true }), 'idle');
  assert.equal(getUnitStatus({ velocidad: 0, motorEncendido: false }), 'stopped');
});

test('los tres estados suman el total de la flota', () => {
  const units = [
    { velocidad: 30, motorEncendido: true },
    { velocidad: 0, motorEncendido: true },
    { velocidad: 0, motorEncendido: false },
    { velocidad: 0, motorEncendido: false },
  ] as FleetUnit[];
  assert.deepEqual(countByStatus(units), { all: 4, moving: 1, idle: 1, stopped: 2 });
});
