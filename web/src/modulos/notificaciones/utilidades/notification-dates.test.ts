import assert from 'node:assert/strict';
import test from 'node:test';

import { groupByDay, timeAgo } from './notification-dates';

const NOW = Date.parse('2026-12-21T00:30:00-05:00');

test('dice hace cuánto ocurrió', () => {
  const ago = (minutes: number) => timeAgo(NOW - minutes * 60_000, NOW);
  assert.deepEqual([0, 2, 59, 60, 150, 1440].map(ago),
    ['Ahora', 'Hace 2 min', 'Hace 59 min', 'Hace 1 h', 'Hace 2 h', 'Hace 1 d']);
});

test('agrupa por el día de Lima, no por las últimas 24 horas', () => {
  const at = (minutes: number) => ({ at: NOW - minutes * 60_000 });
  const groups = groupByDay([at(5), at(40), at(100), at(1600)], NOW);
  assert.deepEqual(groups.map(({ day, items }) => [day, items.length]), [['Hoy', 1], ['Ayer', 2], ['19 de diciembre', 1]]);
});
