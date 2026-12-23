import assert from 'node:assert/strict';
import test from 'node:test';
import { estadoSalida } from './estado-salida';

test('un camión está programado solo con chofer y auxiliar', () => {
  const salida = { id: 1, vehicleId: 1, plate: 'BXU-791', time: '06:00', returnTime: null, driver: { id: 1, name: 'A' }, assistant: { id: 2, name: 'B' } };
  assert.deepEqual(estadoSalida(), { label: 'Sin programar', complete: false });
  assert.deepEqual(estadoSalida({ ...salida, assistant: null }), { label: 'Falta auxiliar', complete: false });
  assert.deepEqual(estadoSalida(salida), { label: 'Programado', complete: true });
});
