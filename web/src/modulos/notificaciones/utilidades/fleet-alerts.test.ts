import assert from 'node:assert/strict';
import test from 'node:test';

import type { FleetUnit } from '../../flota/tipos/fleet.types';
import type { UnitPlace } from '../../flota/utilidades/unit-location.utils';
import { alertText, detectFleetAlerts, type FleetMemory } from './fleet-alerts';

const START = Date.parse('2026-12-21T15:00:00-05:00');
const lima = (time: number) => new Date(time - 5 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
const SEDE: UnitPlace = { kind: 'sede', name: 'Canto Bello' };
const OUT: UnitPlace = { kind: 'fuera', name: null };

/** Repite reportes [minuto del reporte, lugar, minuto actual] y devuelve los avisos. */
function run(steps: Array<[number, UnitPlace, number?]>, plate = 'ABC-123', motorEncendido = true) {
  let memory: FleetMemory = new Map();
  const kinds: string[] = [];
  for (const [report, place, now = report] of steps) {
    const unit = { idUnidad: '1', placa: plate, motorEncendido, velocidad: 0, fecha: lima(START + report * 60_000) } as FleetUnit;
    const result = detectFleetAlerts(memory, [unit], new Map([['1', place]]), START + now * 60_000);
    memory = result.memory;
    kinds.push(...result.alerts.map((alert) => `${alert.kind}:${alert.sede ?? ''}`));
  }
  return kinds;
}

test('al abrir la web no avisa de lo que ya estaba pasando', () => {
  assert.deepEqual(run([[0, OUT]]), []);
  assert.deepEqual(run([[0, OUT, 90]]), []);
});

test('avisa la salida y el retorno una sola vez, con su sede', () => {
  assert.deepEqual(run([[0, SEDE], [1, OUT], [2, OUT], [3, OUT], [4, SEDE], [5, SEDE], [6, SEDE]]),
    ['salida:Canto Bello', 'retorno:Canto Bello']);
});

test('un punto desviado, o el mismo reporte repetido, no es una salida', () => {
  assert.deepEqual(run([[0, SEDE], [1, OUT], [2, SEDE], [3, OUT], [4, SEDE]]), []);
  assert.deepEqual(run([[0, SEDE], [1, OUT], [1, OUT], [1, OUT]]), []);
});

test('avisa cuando pierde la señal y cuando la recupera', () => {
  assert.deepEqual(run([[0, OUT], [0, OUT, 20], [0, OUT, 31], [0, OUT, 40], [41, OUT]]), ['sin-senal:', 'senal:']);
});

test('un camión estacionado con el motor apagado que deja de reportar no es una pérdida de señal', () => {
  assert.deepEqual(run([[0, OUT], [0, OUT, 31], [41, OUT]], 'ABC-123', false), []);
});

test('los celulares no generan avisos', () => {
  assert.deepEqual(run([[0, SEDE], [1, OUT], [2, OUT]], 'CEL-0001'), []);
});

test('la parada larga dice desde cuándo y, si ya terminó, cuánto duró', () => {
  const phone = { deviceId: 'a', model: null };
  const punto = { latitude: -12, longitude: -77 };
  const from = '2026-12-24T14:00:00Z';
  assert.match(alertText({ kind: 'celular-detenido', sede: null, phone: { ...phone, stop: { ...punto, from, to: null } } }).text, /^Desde las 09:00/);
  assert.match(alertText({ kind: 'celular-detenido', sede: null, phone: { ...phone, stop: { ...punto, from, to: '2026-12-24T15:05:00Z' } } }).text, /detenido 1 h 5 min/);
});
