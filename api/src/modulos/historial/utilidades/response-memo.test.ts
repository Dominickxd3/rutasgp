import assert from 'node:assert/strict';
import test from 'node:test';

import { ResponseMemo } from './response-memo';

test('descarta la respuesta usada hace más tiempo cuando se llena', () => {
  const memo = new ResponseMemo<number>(2);
  memo.set('a', 1);
  memo.set('b', 2);
  assert.equal(memo.get('a'), 1); // «a» se usó: ahora la más antigua es «b»
  memo.set('c', 3);
  assert.equal(memo.get('b'), undefined);
  assert.equal(memo.get('a'), 1);
  assert.equal(memo.get('c'), 3);
  assert.equal(memo.size, 2);
});
