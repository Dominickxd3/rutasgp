import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';

const MAX_LINES = 700;
const root = resolve(__dirname, '../../..');

test(`ningún archivo de código pasa de ${MAX_LINES} líneas`, () => {
  const long = ['api/src', 'web/src'].flatMap((folder) => readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|tsx|scss)$/.test(file))
    .map((file) => ({ file: join(folder, file), lines: readFileSync(join(root, folder, file), 'utf8').split('\n').length }))
    .filter((item) => item.lines > MAX_LINES));
  assert.deepEqual(long, []);
});
