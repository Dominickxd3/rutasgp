import assert from 'node:assert/strict';
import test from 'node:test';

import { parseImport, parseLimaDay, parseUserHeader } from './locations.validation';

const circle = { shape: 'circle', latitude: -12.0461, longitude: -77.0428, radius: 60 };

test('el usuario de auditoría se limpia y se recorta', () => {
  assert.equal(parseUserHeader('  Ana\u0007 Pérez '), 'Ana Pérez');
  assert.equal(parseUserHeader('x'.repeat(120))?.length, 80);
  assert.equal(parseUserHeader(''), null);
  assert.equal(parseUserHeader(undefined), null);
});

test('la fecha por defecto es el día de Lima', () => {
  assert.equal(parseLimaDay(undefined, new Date('2026-12-21T03:00:00Z')), '2026-12-20');
  assert.equal(parseLimaDay('2026-12-19'), '2026-12-19');
  assert.throws(() => parseLimaDay('19/12/2026'));
});

test('la importación indica la fila con error', () => {
  assert.equal(parseImport({ rows: [{ name: 'Bodega', clienteId: 1, geometry: circle }] }).length, 1);
  assert.throws(() => parseImport({ rows: [{ name: 'Bodega', clienteId: 1, geometry: circle }, { name: '', clienteId: 1, geometry: circle }] }), /Fila 2/);
  assert.throws(() => parseImport({ rows: [{ name: 'Sin cliente', geometry: circle }] }), /Fila 1.*cliente del ERP/);
  assert.throws(() => parseImport({ rows: [] }));
});

test('una zona no se vincula a un cliente del ERP', () => {
  const [row] = parseImport({ rows: [{ name: 'Cochera', kind: 'zona', clienteId: 5, geometry: circle }] });
  assert.equal(row.kind, 'zona');
  assert.equal(row.clienteId, null);
});
