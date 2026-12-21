import test from 'node:test';
import assert from 'node:assert/strict';

import {
  communicationState, countByStatus, getUnitStatus, signalAgeText, unitMarkerState, unitStatusLabel,
} from './unit-status.utils';
import type { FleetUnit } from '../tipos/fleet.types';

const unit = (patch: Partial<FleetUnit>): FleetUnit => ({
  idUnidad: '1', placa: 'ABC-123', cliente: null, estadoMotor: '', motorEncendido: false, velocidad: 0,
  latitud: 0, longitud: 0, orientacion: 0, bateria: null, kilometraje: null, fecha: null, modulo: null, ...patch,
});

test('movimiento: en movimiento, parado con motor encendido y motor apagado', () => {
  assert.equal(getUnitStatus(unit({ velocidad: 30 })), 'moving');
  assert.equal(getUnitStatus(unit({ motorEncendido: true })), 'idle');
  assert.equal(getUnitStatus(unit({})), 'stopped');
  assert.equal(unitStatusLabel.moving, 'En movimiento');
  assert.deepEqual(countByStatus([unit({ velocidad: 5 }), unit({})]), { all: 2, moving: 1, idle: 0, stopped: 1 });
});

test('comunicación GPS según la antigüedad del último reporte', () => {
  const now = new Date('2026-12-20T12:00:00').getTime();
  assert.equal(communicationState('2026-12-20 11:58:00', now), 'online');
  assert.equal(communicationState('2026-12-20 11:50:00', now), 'late');
  assert.equal(communicationState('2026-12-20 10:00:00', now), 'offline');
  assert.equal(communicationState(null, now), 'offline');
  // Sin comunicación prevalece sobre el movimiento en el color del marcador
  assert.equal(unitMarkerState(unit({ velocidad: 40, fecha: '2026-12-20 09:00:00' }), now), 'offline');
  assert.equal(unitMarkerState(unit({ velocidad: 40, fecha: '2026-12-20 11:59:00' }), now), 'moving');
});

test('texto de antigüedad de la señal', () => {
  assert.equal(signalAgeText(5.2), 'hace aproximadamente 5 min');
  assert.equal(signalAgeText(130), 'hace aproximadamente 2 h');
  assert.equal(signalAgeText(3_000), 'hace 2 días');
});
