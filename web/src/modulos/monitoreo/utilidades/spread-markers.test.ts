import test from 'node:test';
import assert from 'node:assert/strict';

import { groupNearby, project, spreadOffsets, spreadOverlapping, unproject } from './spread-markers';

test('proyectar y volver da el mismo punto', () => {
  const back = unproject(project({ lng: -76.98, lat: -12.01 }, 17), 17);
  assert.ok(Math.abs(back.lng + 76.98) < 1e-9 && Math.abs(back.lat + 12.01) < 1e-9);
});

test('los marcadores separados no se tapan entre sí', () => {
  for (const count of [2, 5, 8, 27]) {
    const offsets = spreadOffsets(count, 30);
    assert.equal(offsets.length, count);
    for (let a = 0; a < count; a += 1) {
      for (let b = a + 1; b < count; b += 1) {
        assert.ok(Math.hypot(offsets[a].x - offsets[b].x, offsets[a].y - offsets[b].y) >= 24, `${count}: ${a}-${b}`);
      }
    }
  }
});

test('solo se separan los que se superponen; los aislados no se mueven', () => {
  const same = { lng: -76.98, lat: -12.01 };
  const spread = spreadOverlapping([
    { id: 'a', position: same }, { id: 'b', position: same }, { id: 'c', position: { lng: -76.9, lat: -12 } },
  ], 18);
  assert.equal(spread.size, 2);
  assert.ok(!spread.has('c'));
  const a = project(spread.get('a')!, 18);
  const b = project(spread.get('b')!, 18);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 26);
});

test('agrupa paradas cercanas a bajo zoom y las separa al acercar', () => {
  const stops = [
    { id: 1, position: { lng: -77, lat: -12 } },
    { id: 2, position: { lng: -77.0005, lat: -12.0005 } },
    { id: 3, position: { lng: -76.9, lat: -12 } },
  ];
  assert.deepEqual(groupNearby(stops, 12, 36).map((group) => group.ids), [[1, 2], [3]]);
  assert.equal(groupNearby(stops, 18, 36).length, 3);
});
