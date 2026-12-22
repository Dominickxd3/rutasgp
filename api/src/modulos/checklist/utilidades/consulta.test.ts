import assert from 'node:assert/strict';
import test from 'node:test';

import { leerRango, leerRegistro } from './consulta';

test('el rango exige fechas reales, en orden y no más de 92 días', () => {
  assert.deepEqual(leerRango('2026-12-01', '2026-12-22'), { desde: '2026-12-01', hasta: '2026-12-22' });
  assert.doesNotThrow(() => leerRango('2026-10-01', '2026-12-31'));
  for (const [desde, hasta] of [['2026-02-30', '2026-03-01'], ['2026-12-02', '2026-12-01'], ['2026-09-30', '2026-12-31'], [undefined, '2026-12-01'], ["1' OR 1=1", '2026-12-01']]) {
    assert.throws(() => leerRango(desde, hasta), `${desde} ${hasta}`);
  }
});

const base = {
  id: 'x', plate: 'AFT-758', operationalDate: '2026-12-21', startedAt: 1, completedAt: 2, userId: 'chofer', padlocks: '4',
  inspector: { dni: '00000001', nombres: 'Ana', apellidos: 'Prueba' },
};

test('muestra cada control con su orden, su detalle y qué fotos llegaron', () => {
  const r = leerRegistro({ ...base,
    catalog: [{ number: 7, section: 'Neumáticos', name: 'Estado' }, { number: 16, section: 'Carga', name: 'Candados' }, { number: 24, section: 'Carga', name: 'Frío' }],
    answers: { 7: { answer: 'NO', risk: true, reasons: ['Corte'], observation: 'Llanta posterior.', photos: ['AB', 'cd'] }, 16: { answer: 'YES' } } }, ['ab']);
  assert.deepEqual(r.controls.map((c) => [c.position, c.answer, c.risk, c.detail]),
    [[1, 'NO', true, 'Corte. Llanta posterior'], [2, 'YES', false, 'Cantidad: 4'], [3, '', false, '']]);
  assert.deepEqual(r.controls[0]!.photos, [{ id: 'ab', received: true }, { id: 'cd', received: false }]);
  assert.equal(r.number, 1);
});

test('sin catálogo ni firma igual se puede leer', () => {
  const r = leerRegistro({ ...base, answers: { 3: { answer: 'YES' } } }, []);
  assert.equal(r.controls[0]!.name, 'Control 3');
  assert.deepEqual(r.signature, []);
});
