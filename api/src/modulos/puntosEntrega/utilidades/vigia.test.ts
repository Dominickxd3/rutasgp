import assert from 'node:assert/strict';
import test from 'node:test';

import { crearVigia } from './vigia';

test('avisa solo cuando un punto cambió, también si cambió durante una caída', async () => {
  const caida = new Error('sin conexión');
  const marcas = ['2:A', '2:A', '2:B', caida, caida, '1:B', '1:B'];
  let avisos = 0;
  let fallos = 0;
  const revisar = crearVigia(async () => {
    const marca = marcas.shift()!;
    if (marca instanceof Error) throw marca;
    return marca;
  }, () => { avisos += 1; }, () => { fallos += 1; });
  const total: number[] = [];
  for (let i = 0; i < 7; i++) { await revisar(); total.push(avisos); }
  assert.deepEqual(total, [0, 0, 1, 1, 1, 2, 2]);
  assert.equal(fallos, 1);
});
