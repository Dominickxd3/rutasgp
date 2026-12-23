import assert from 'node:assert/strict';
import test from 'node:test';
import { alEntrar, explicarFallo } from './aviso-ubicacion';

test('con el permiso dado nunca se muestra la ventana al entrar', () => {
  for (const despues of [true, false]) for (const ya of [true, false]) assert.equal(alEntrar('granted', despues, ya), 'tomar');
});
test('«Ahora no» se respeta aunque falte el permiso o esté bloqueado', () => {
  for (const permiso of ['prompt', 'denied', undefined] as const) assert.equal(alEntrar(permiso, true, false), 'nada');
});
test('la primera vez se pide y si está bloqueada se explica', () => {
  assert.equal(alEntrar('prompt', false, false), 'pedir');
  assert.equal(alEntrar(undefined, false, false), 'pedir');
  assert.equal(alEntrar('denied', false, true), 'bloqueada');
});
test('un permiso temporal vencido usa solo el aviso del navegador', () => {
  assert.equal(alEntrar('prompt', false, true), 'tomar');
});
test('una lectura fallida no vuelve a abrir la ventana a quien ya la activó o pospuso', () => {
  assert.equal(explicarFallo(false, true), false);
  assert.equal(explicarFallo(true, false), false);
  assert.equal(explicarFallo(false, false), true);
});
