import assert from 'node:assert/strict';
import test from 'node:test';

import type { AccessEvent } from '../servicios/access.service';
import { displayName, eventAuthor, filterEvents, formatDate, initials, periodOf } from './access-format';

const event = (change: Partial<AccessEvent>): AccessEvent => ({
  id: 1, at: '2026-12-22T02:30:00.000Z', action: 'SOLICITUD', account: 'ana@example.com', name: 'Ana Núñez',
  deviceId: null, deviceModel: null, role: null, detail: null, by: null, ip: null, ...change,
});

test('una decisión sin autor se muestra como no registrada, no como hecha por la persona', () => {
  assert.equal(eventAuthor(event({ action: 'APROBADA' })), 'No quedó registrado');
  assert.equal(eventAuthor(event({ action: 'APROBADA', by: 'Juan (jperez)' })), 'Juan (jperez)');
  assert.match(eventAuthor(event({})), /Desde la app/);
});

test('filtra por tipo y busca sin tildes', () => {
  const events = [event({}), event({ id: 2, action: 'CELULAR_RETIRADO' }), event({ id: 3, action: 'INGRESO', name: null, account: 'otro' })];
  assert.deepEqual(filterEvents(events, 'retiros', '').map((item) => item.id), [2]);
  assert.deepEqual(filterEvents(events, 'todos', 'nunez').map((item) => item.id), [1, 2]);
});

test('la fecha sale en hora de Lima', () => assert.match(formatDate('2026-12-22T02:30:00.000Z'), /^21\/12\/2026 · 21:30$/));

test('el nombre se muestra ordenado sin tocar las placas, y sin nombre usa la cuenta', () => {
  assert.equal(displayName('Dominick ortiz castillo', 'd@x.pe'), 'Dominick Ortiz Castillo');
  assert.equal(displayName('CEA 922', null), 'CEA 922');
  assert.equal(displayName(null, 'd@x.pe'), 'd@x.pe');
  assert.equal(initials('Dominick Ortiz Castillo'), 'DO');
});

test('el pie dice los meses que abarca la lista', () => {
  assert.equal(periodOf([event({})]), 'Diciembre de 2026');
  assert.equal(periodOf([event({}), event({ at: '2026-11-05T12:00:00.000Z' })]), 'Noviembre de 2026 a Diciembre de 2026');
  assert.equal(periodOf([]), '');
});
