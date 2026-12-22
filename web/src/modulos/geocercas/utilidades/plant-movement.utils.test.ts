import assert from 'node:assert/strict';
import test from 'node:test';

import type { PlantMovement } from '../tipos/plant-movement.types';
import { departureLabel, placeLabel, sortMovements, staleLabel, timeOutside } from './plant-movement.utils';

const at = (iso: string) => ({ at: iso, between: null });
const row = (extra: Partial<PlantMovement>): PlantMovement => ({
  vehicleId: 1, plate: 'AAA-111', kind: 'CAMION', model: null, assignedPlate: null, sedeId: 1, sedeName: 'GP',
  place: 'PLANTA', lastReadingAt: '2026-12-19T20:00:00Z', trips: [], ...extra,
});

test('muestra la hora de Lima y el tiempo fuera', () => {
  const trip = { departure: at('2026-12-19T13:53:02Z'), return: at('2026-12-19T15:25:35Z') };
  assert.equal(departureLabel(trip), 'Salió 08:53');
  assert.equal(timeOutside(trip), '1 h 33 min');
});

test('sin señal en el cruce muestra el intervalo y no calcula el tiempo fuera', () => {
  const trip = {
    departure: { at: '2026-12-19T13:00:00Z', between: { from: '2026-12-19T13:00:00Z', to: '2026-12-19T13:40:00Z' } },
    return: at('2026-12-19T15:00:00Z'),
  };
  assert.equal(departureLabel(trip), 'Salió entre 08:00 y 08:40');
  assert.equal(timeOutside(trip), null);
});

test('el estado distingue hoy de un día pasado y avisa si dejó de reportar', () => {
  assert.equal(placeLabel(row({ place: 'RUTA' }), true), 'Fuera de planta');
  assert.equal(placeLabel(row({ place: 'RUTA' }), false), 'No volvió');
  assert.equal(staleLabel(row({}), Date.parse('2026-12-19T20:10:00Z')), null);
  assert.equal(staleLabel(row({}), Date.parse('2026-12-19T21:00:00Z')), 'Sin señal desde las 15:00');
});

test('el movimiento más reciente va primero', () => {
  const early = row({ plate: 'A', trips: [{ departure: at('2026-12-19T11:00:00Z'), return: null }] });
  const late = row({ plate: 'B', trips: [{ departure: at('2026-12-19T12:00:00Z'), return: null }] });
  assert.deepEqual(sortMovements([row({ plate: 'C' }), early, late]).map((item) => item.plate), ['B', 'A', 'C']);
});
