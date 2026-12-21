import assert from 'node:assert/strict';
import test from 'node:test';

import { LoginAttempts } from './login-attempts';

const MIN = 60_000;

function reloj() {
  let t = 1_000_000;
  return { ahora: () => t, avanzar: (ms: number) => { t += ms; } };
}

test('3 fallos bloquean 10 minutos y avisa cuántos intentos quedan', () => {
  const r = reloj();
  const intentos = new LoginAttempts(3, 10 * MIN, r.ahora);
  assert.equal(intentos.registrarFallo('dortiz', 'cel1'), 2);
  assert.equal(intentos.registrarFallo('dortiz', 'cel1'), 1);
  assert.equal(intentos.esperaRestante('dortiz', 'cel1'), 0);
  assert.equal(intentos.registrarFallo('dortiz', 'cel1'), 0);
  assert.equal(intentos.esperaRestante('dortiz', 'cel1'), 10 * MIN);
  r.avanzar(9 * MIN);
  assert.equal(intentos.esperaRestante('dortiz', 'cel1'), MIN);
  r.avanzar(MIN);
  assert.equal(intentos.esperaRestante('dortiz', 'cel1'), 0);
  // Tras el bloqueo vuelve a tener 3 intentos.
  assert.equal(intentos.registrarFallo('dortiz', 'cel1'), 2);
});

test('el bloqueo sigue al celular aunque pruebe con otro usuario (reinstalar no lo quita)', () => {
  const r = reloj();
  const intentos = new LoginAttempts(3, 10 * MIN, r.ahora);
  intentos.registrarFallo('a', 'cel1');
  intentos.registrarFallo('b', 'cel1');
  intentos.registrarFallo('c', 'cel1');
  assert.ok(intentos.esperaRestante('otro', 'cel1') > 0);
  assert.equal(intentos.esperaRestante('otro', 'cel2'), 0);
});

test('el bloqueo sigue al usuario aunque cambie de celular', () => {
  const r = reloj();
  const intentos = new LoginAttempts(3, 10 * MIN, r.ahora);
  intentos.registrarFallo('DOrtiz', 'cel1');
  intentos.registrarFallo('dortiz', 'cel2');
  intentos.registrarFallo('dortiz', null);
  assert.ok(intentos.esperaRestante('dortiz', 'cel9') > 0);
});

test('un ingreso correcto reinicia el conteo', () => {
  const r = reloj();
  const intentos = new LoginAttempts(3, 10 * MIN, r.ahora);
  intentos.registrarFallo('dortiz', 'cel1');
  intentos.registrarFallo('dortiz', 'cel1');
  intentos.registrarExito('dortiz', 'cel1');
  assert.equal(intentos.registrarFallo('dortiz', 'cel1'), 2);
});
