import assert from 'node:assert/strict';
import test from 'node:test';

import { escribirArchivo, leerArchivo } from './archivo-clave';
import { diaGoogle, renuevaEn } from './dia-google';
import { resumir } from './resumir';

test('el día de Google empieza a la medianoche del Pacífico', () => {
  assert.equal(diaGoogle(new Date('2026-12-28T07:59:00Z')), '2026-12-27');
  assert.equal(renuevaEn(new Date('2026-12-28T07:59:00Z')).toISOString(), '2026-12-28T08:00:00.000Z');
  assert.equal(renuevaEn(new Date('2026-07-01T07:30:00Z')).toISOString(), '2026-07-02T07:00:00.000Z');
});

test('resume hoy, el mes y cada día', () => {
  const { services, days } = resumir([
    { dia: '2026-12-02', servicio: 'MAPA', consultas: 5, rechazadas: 1 }, { dia: '2026-12-02', servicio: 'TEXTO', consultas: 2, rechazadas: 0 },
    { dia: '2026-12-01', servicio: 'MAPA', consultas: 7, rechazadas: 0 }, { dia: '2026-11-30', servicio: 'MAPA', consultas: 9, rechazadas: 0 },
  ], '2026-12-02');
  assert.deepEqual(services[0], { service: 'MAPA', today: 5, rejectedToday: 1, month: 12, freeMonth: 10_000 });
  assert.deepEqual(days.map(({ date, total }) => [date, total]), [['2026-12-02', 7], ['2026-12-01', 7], ['2026-11-30', 9]]);
});

test('la clave se escribe y se lee igual, y no admite código', () => {
  const clave = 'clave_de_ejemplo-0123456789.abcdef';
  assert.equal(leerArchivo(escribirArchivo(clave)), clave);
  assert.equal(leerArchivo('window.__GP_MAPA__ = { googleMapsKey: "otra" }'), 'otra');
  assert.equal(leerArchivo(''), null);
  assert.throws(() => escribirArchivo(`${clave}'};alert(1)//`));
});
