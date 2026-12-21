import assert from 'node:assert/strict';
import test from 'node:test';

import { deviceTimeline } from './device-timeline';

test('mezcla asignaciones y avisos, del más reciente al más antiguo', () => {
  const entries = deviceTimeline({
    assignments: [
      { plate: 'BPK-838', from: '2026-12-15T13:57:00Z', to: null, assignedBy: 'dortiz' },
      { plate: 'CAM-101', from: '2026-12-10T10:00:00Z', to: '2026-12-15T13:57:00Z', assignedBy: null },
    ],
    notices: [{ state: 'UBICACION_DESACTIVADA', plate: 'BPK-838', observedAt: '2026-12-16T14:46:29Z' }],
  });
  assert.equal(entries.length, 4);
  assert.deepEqual([entries[0].label, entries[0].warn], ['Ubicación desactivada', true]);
  assert.equal(entries[3].label, 'Asignado a CAM-101');
  assert.ok(entries.some((entry) => entry.label === 'Dejó de llevar CAM-101'));
});
