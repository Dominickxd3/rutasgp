import assert from 'node:assert/strict';
import test from 'node:test';

import { checklistNotification } from './checklist-notification';

test('el aviso distingue conforme, con fallas y riesgo, y usa la hora de llegada', () => {
  const item = { id: 'a', date: '2026-12-21', plate: 'AFT-758', inspector: 'Ana', findings: 0, risks: 0, receivedAt: new Date('2026-12-22T01:00:00Z') };
  assert.deepEqual([item, { ...item, findings: 2 }, { ...item, findings: 1, risks: 1 }].map((value) => checklistNotification(value).kind),
    ['checklist', 'checklist-fallas', 'checklist-riesgo']);
  assert.equal(checklistNotification(item).at, '2026-12-22T01:00:00.000Z');
});
