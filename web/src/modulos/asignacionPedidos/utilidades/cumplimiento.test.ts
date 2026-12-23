import assert from 'node:assert/strict';
import test from 'node:test';
import { cumplimiento, porViaje, retorno, viajePrevisto } from './cumplimiento';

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

test('duración prevista y día del regreso', () => {
  assert.deepEqual(viajePrevisto('2026-12-23', '13:35', '17:30'), { returnDate: '2026-12-23', duration: '3 h 55 min' });
  assert.deepEqual(viajePrevisto('2026-12-31', '20:00', '02:00'), { returnDate: '2027-01-01', duration: '6 h' });
  assert.equal(viajePrevisto('2026-12-23', '13:35', ''), null);
  assert.equal(viajePrevisto('2026-12-23', '13:35', '13:35'), null);
});

const viajes = (horas: string[], salio: string[], volvio: string[], ahora = '20:00') => porViaje('2026-12-23', horas, salidas(...salio), salidas(...volvio))
  .map(({ exits, entries }, i) => [cumplimiento('2026-12-23', horas[i], exits, lima(ahora)).exit, retorno('2026-12-23', horas[i], null, exits, entries, lima(ahora)).entry]);

test('cada viaje del día se compara con su propia salida y regreso', () => {
  assert.deepEqual(viajes(['06:00', '13:00'], ['06:05', '13:10'], ['12:00', '17:00']), [['06:05', '12:00'], ['13:10', '17:00']]);
  // Recarga en 15 minutos: el regreso del primer viaje no es un simple paso por planta
  assert.deepEqual(viajes(['06:00', '12:00'], ['06:05', '12:10'], ['11:55', '17:00']), [['06:05', '11:55'], ['12:10', '17:00']]);
  // El primero no salió: la salida de la tarde es solo del segundo
  assert.deepEqual(viajes(['06:00', '13:00'], ['13:10'], ['17:00']), [[null, null], ['13:10', '17:00']]);
  // Sin registro de la primera vuelta: no toma prestada la del segundo viaje
  assert.deepEqual(viajes(['06:00', '13:00'], ['06:05', '13:10'], ['17:00']), [['06:05', null], ['13:10', '17:00']]);
});
