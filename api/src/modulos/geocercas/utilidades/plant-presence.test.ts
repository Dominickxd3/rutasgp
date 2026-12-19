import assert from 'node:assert/strict';
import test from 'node:test';

import { PlantPresence, type PlantEvent } from './plant-presence';

/** Pares [segundo, metros hasta la planta]. */
function run(readings: Array<[number, number]>, presence = new PlantPresence(null)) {
  const events = readings
    .map(([second, distance], id) => presence.next({ id, time: second * 1_000, distance, geofenceId: 'G1' }))
    .filter((event): event is PlantEvent => event !== null);
  return { presence, events: events.map((event) => [event.type, event.reading.time / 1_000]) };
}

test('la salida usa la hora de la última lectura en planta', () => {
  const { presence, events } = run([[0, 0], [30, 0], [60, 120], [90, 600], [120, 900]]);
  assert.deepEqual(events, [['SALIDA', 30]]);
  assert.equal(presence.place, 'RUTA');
});

test('tras un silencio largo estacionado, la salida es la primera lectura cercana afuera', () => {
  // Caso real CNL-835, 12/12/2026: última lectura en planta 16 min antes de salir
  assert.deepEqual(run([[0, 0], [951, 92], [1_011, 135], [1_071, 682], [1_131, 970]]).events, [['SALIDA', 951]]);
});

test('si el GPS calló durante toda la salida, se informa el intervalo y no una hora exacta', () => {
  const presence = new PlantPresence(null);
  const at = (id: number, second: number, distance: number) =>
    presence.next({ id, time: second * 1_000, distance, geofenceId: null });
  at(1, 0, 0);
  at(2, 2_400, 5_000);
  assert.deepEqual(at(3, 2_430, 5_200)?.window, { from: 0, to: 2_400_000 });
});

test('una salida durante la noche sin señal no alarga el recorrido desde el día anterior', () => {
  // Caso real BXU-791, 31/10 16:01 → 02/11/2026 07:21
  const night = 39 * 3_600;
  assert.deepEqual(run([[0, 0], [night, 4_000], [night + 30, 4_200]]).events, [['SALIDA', night]]);
});

test('maniobrar o estacionar a 209 m no es salir a ruta', () => {
  // Caso real AFT-758, 14/12/2026
  const { presence, events } = run([[0, 0], [60, 131], [120, 209], [3_600, 209]]);
  assert.deepEqual(events, []);
  assert.equal(presence.place, 'CERCA');
  assert.deepEqual(run([[3_660, 0]], presence).events, []);
  assert.equal(presence.place, 'PLANTA');
});

test('un solo salto lejano del GPS no es una salida', () => {
  assert.deepEqual(run([[0, 0], [30, 900], [60, 0], [90, 0]]).events, []);
});

test('estacionar a 1 m del polígono es haber vuelto, con la hora de llegada', () => {
  // Caso real A4V-941, 14/12/2026: se guardaba 5 h tarde
  const { events } = run([[0, 2_000], [60, 155], [276, 1], [622, 1], [1_800, 1]]);
  assert.deepEqual(events, [['ENTRADA', 276]]);
});

test('pasar junto a la planta sin detenerse no es volver', () => {
  const { presence, events } = run([[0, 800], [15, 20], [30, 25], [45, 300], [60, 900]]);
  assert.deepEqual(events, []);
  assert.equal(presence.place, 'RUTA');
});

test('si nunca se le vio en planta no se inventa una salida', () => {
  assert.deepEqual(run([[0, 700], [30, 900]]).events, []);
  assert.deepEqual(run([[0, 700], [30, 900]], new PlantPresence(true)).events, []);
});

test('las lecturas repetidas o atrasadas no cuentan', () => {
  assert.deepEqual(run([[0, 0], [30, 600], [30, 600], [20, 700]]).events, []);
});
