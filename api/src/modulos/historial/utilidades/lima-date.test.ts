import assert from 'node:assert/strict';
import test from 'node:test';

import { limaDate } from './lima-date';

test('a las 02:00 UTC en Lima todavía es el día anterior', () => {
  assert.equal(limaDate(new Date('2026-12-21T02:00:00Z')), '2026-12-20');
  assert.equal(limaDate(new Date('2026-12-21T06:00:00Z')), '2026-12-21');
  assert.equal(limaDate(new Date('2026-12-21T06:00:00Z'), 1), '2026-12-20');
});
