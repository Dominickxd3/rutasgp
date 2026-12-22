import assert from 'node:assert/strict';
import test from 'node:test';

import { parseLocationsCsv } from './locations-csv';

test('al importar clientes, cada fila exige su cliente del ERP; una zona no', () => {
  const csv = 'nombre;latitud;longitud;radio_m;cliente_erp\nBodega;-12,04;-77,04;60;1520\nSin cliente;-12,05;-77,05;60;';
  const clients = parseLocationsCsv(csv, 60, 'cliente');
  assert.deepEqual(clients.rows.map((row) => row.clienteId), [1520]);
  assert.match(clients.errors.join(), /Línea 3: falta el código del cliente/);
  assert.equal(parseLocationsCsv(csv, 60, 'zona').rows.length, 2);
});
