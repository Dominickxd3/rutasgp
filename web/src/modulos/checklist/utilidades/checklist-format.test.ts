import assert from 'node:assert/strict';
import test from 'node:test';

import type { ChecklistControl, ChecklistSummary } from '../servicios/checklist.service';
import { addDays, bySection, coverage, filterRows, fleetRows, todayInLima } from './checklist-format';

const item = (id: string, findings: number, risks: number, hour: number, plate = 'AFT-758'): ChecklistSummary => ({
  id, date: '2026-12-21', plate, inspector: 'Ana Núñez', completedAt: `2026-12-21T1${hour}:00:00.000Z`, receivedAt: '',
  findings, risks, photos: 0, photosReceived: 0, supervisor: null,
});

test('la jornada es la de Perú y cruza bien los meses', () => {
  assert.equal(todayInLima(Date.parse('2026-12-22T04:59:00Z')), '2026-12-21');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('la flota muestra primero lo que necesita atención y al final los que faltan', () => {
  const rows = fleetRows(['AAA-111', 'BBB-222', 'CCC-333', 'DDD-444'],
    [item('bien', 0, 0, 9, 'AAA-111'), item('riesgo', 1, 1, 0, 'CCC333'), item('falla', 1, 0, 1, 'AAA-111')]);
  assert.deepEqual(rows.map((row) => [row.plate, row.status]),
    [['CCC333', 'riesgo'], ['AAA-111', 'fallas'], ['AAA-111', 'conforme'], ['BBB-222', 'pendiente'], ['DDD-444', 'pendiente']]);
  assert.deepEqual((['todos', 'pendientes', 'recibidos', 'fallas'] as const).map((filter) => filterRows(rows, filter).length), [5, 2, 3, 2]);
  assert.deepEqual(filterRows(rows, 'todos', 'bbb222').map((row) => row.plate), ['BBB-222']);
  assert.equal(filterRows(rows, 'todos', 'nunez').length, 3);
});

test('la cobertura cuenta vehículos, no inspecciones, y no llega a 100 % si falta uno', () => {
  const fleet = Array.from({ length: 200 }, (_, n) => `P-${n}`);
  assert.deepEqual(coverage(fleet, fleet.slice(1).map((plate, n) => item(String(n), 0, 0, 1, plate))), { done: 199, percent: 99 });
  assert.deepEqual(coverage(['A-1', 'B-2'], [item('1', 0, 0, 1, 'A-1'), item('2', 0, 0, 2, 'A-1'), item('3', 0, 0, 2, 'ZZZ')]), { done: 1, percent: 50 });
  assert.deepEqual(coverage([], []), { done: 0, percent: 0 });
});

test('agrupa los controles por sección sin cambiar su orden', () => {
  const control = (position: number, section: string) => ({ position, section }) as ChecklistControl;
  assert.deepEqual(bySection([control(1, 'A'), control(2, 'A'), control(3, 'B')]).map((g) => [g.section, g.controls.length]), [['A', 2], ['B', 1]]);
});
