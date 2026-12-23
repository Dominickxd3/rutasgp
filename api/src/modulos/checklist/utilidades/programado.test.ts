import assert from 'node:assert/strict';
import test from 'node:test';

import { fotosDelPdf, pdfInspeccion, type Registro } from './carpeta';
import { comparar } from './programado';

const filas = [{ placa: 'ABC-123', fecha: '2026-12-23', chofer: 'José Ejemplo  Uno', auxiliar: 'Ana Ejemplo Dos' }];

test('compara quién hizo el checklist con quién programó Distribución', () => {
  assert.deepEqual(comparar(filas, 'abc123', '2026-12-23', 'JOSE EJEMPLO UNO'), { chofer: 'José Ejemplo  Uno', coincide: true, esAuxiliar: false });
  assert.deepEqual(comparar(filas, 'ABC-123', '2026-12-23', 'Ana Ejemplo Dos'), { chofer: 'José Ejemplo  Uno', coincide: false, esAuxiliar: true });
  assert.equal(comparar(filas, 'ABC-123', '2026-12-23', 'Otra Persona')?.coincide, false);
  assert.equal(comparar(filas, 'ABC-123', '2026-12-22', 'Otra Persona'), null);
  const dos = [...filas, { ...filas[0], chofer: 'Luis Ejemplo Tres', auxiliar: null }];
  assert.deepEqual(comparar(dos, 'ABC-123', '2026-12-23', 'Luis Ejemplo Tres'), { chofer: 'José Ejemplo  Uno / Luis Ejemplo Tres', coincide: true, esAuxiliar: false });
  assert.equal(comparar([], 'ABC-123', '2026-12-23', 'Otra Persona'), null);
});

test('el PDF dice quién estaba programado solo si había alguien', () => {
  const registro: Registro = {
    id: 'x', plate: 'ABC-123', operationalDate: '2026-12-23', startedAt: 1, completedAt: 2, userId: 'u', answers: {},
    inspector: { dni: '00000001', nombres: 'Otra', apellidos: 'Persona' },
  };
  assert.deepEqual(fotosDelPdf(registro), []);
  const con = pdfInspeccion(registro, new Map(), null, comparar(filas, 'ABC-123', '2026-12-23', 'Otra Persona'));
  assert.ok(con.length > pdfInspeccion(registro).length);
});
