import assert from 'node:assert/strict';
import test from 'node:test';
import { cumplimiento, retorno } from './cumplimiento';

const lima = (hora: string) => Date.parse(`2026-12-23T${hora}:00-05:00`);
const salidas = (...horas: string[]) => horas.map(hora => ({ vehicleId: 1, at: new Date(lima(hora)).toISOString() }));
const estado = (programado: string, horas: string[], ahora = '12:00') => {
  const { exit, label } = cumplimiento('2026-12-23', programado, salidas(...horas), lima(ahora));
  return `${exit ?? '—'} ${label}`;
};

test('compara la salida real con la programada', () => {
  assert.equal(estado('06:00', ['06:15']), '06:15 15 min tarde');
  assert.equal(estado('07:00', ['06:58']), '06:58 A tiempo');
  assert.equal(estado('07:00', ['07:05']), '07:05 A tiempo');
  assert.equal(estado('07:00', ['08:10']), '08:10 1 h 10 min tarde');
});

test('usa la primera salida del viaje, no una anterior ni un segundo viaje', () => {
  assert.equal(estado('08:30', ['05:10', '08:31', '10:00']), '08:31 A tiempo');
});

test('sin salida: programado, atrasado o día terminado', () => {
  assert.equal(estado('08:30', [], '08:00'), '— Programado');
  assert.equal(estado('08:30', [], '08:50'), '— No sale · 20 min');
  assert.equal(cumplimiento('2026-12-22', '08:30', [], lima('08:00')).label, 'Sin salida');
});

test('ignora una salida con hora futura por un reloj mal puesto', () => {
  assert.equal(estado('08:30', ['18:55'], '08:00'), '— Programado');
});

const vuelta = (previsto: string | null, salio: string[], volvio: string[], ahora = '18:00') => {
  const { entry, label } = retorno('2026-12-23', '06:00', previsto, salidas(...salio), salidas(...volvio), lima(ahora));
  return `${entry ?? '—'} ${label ?? ''}`.trim();
};

test('compara el regreso con la hora estimada', () => {
  assert.equal(vuelta('13:00', ['06:02'], ['13:10']), '13:10 A tiempo');
  assert.equal(vuelta('13:00', ['06:02'], ['13:40']), '13:40 40 min tarde');
  assert.equal(vuelta(null, ['06:02'], ['13:40']), '13:40');
  assert.equal(vuelta('13:00', ['06:02'], [], '12:00'), '— En ruta');
  assert.equal(vuelta('13:00', ['06:02'], [], '14:00'), '— Demora 1 h');
  assert.equal(vuelta('13:00', [], ['13:10']), '—');
});

test('un paso corto por planta no es el regreso, y puede volver al día siguiente', () => {
  assert.equal(vuelta('13:00', ['06:02', '06:30'], ['06:26', '13:05']), '13:05 A tiempo');
  assert.equal(vuelta('01:00', ['06:02'], [], '23:00'), '— En ruta');
  const { entry, label } = retorno('2026-12-23', '06:00', '01:00', salidas('06:02'), [{ vehicleId: 1, at: '2026-12-24T06:05:00Z' }], Date.parse('2026-12-24T09:00:00Z'));
  assert.deepEqual([entry, label], ['01:05', 'A tiempo']);
});
