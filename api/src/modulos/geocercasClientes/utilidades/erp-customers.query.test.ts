import assert from 'node:assert/strict';
import { test } from 'node:test';

import { customerCondition, customersByIdQuery, customerSearchQuery, searchWords } from './erp-customers.query';

test('las palabras se buscan por separado, en cualquier orden', () => {
  const query = customerSearchQuery('Dominick ortiz', '20251222') ?? '';
  assert.match(query, /LIKE N''%Dominick%'' AND .*LIKE N''%ortiz%''/);
});

test('del texto solo pasan letras, números y espacios', () => {
  assert.deepEqual(searchWords("Peña'; DROP TABLE x --%_["), ['Peña', 'DROP', 'TABLE', 'x']);
  const quotes = (customerSearchQuery("a'b'c'", '20251222') ?? '').replaceAll("''", '').match(/'/g);
  assert.equal(quotes?.length, 2);
});

test('también busca en la abreviatura y siempre pide clientes activos', () => {
  const query = customerSearchQuery('bodega ana', '20251222') ?? '';
  assert.match(query, /Ana_Abrevi .*%bodega%'' AND m\.Ana_Abrevi .*%ana%''/);
  assert.match(query, /Ana_EsClien=''1'' AND m\.st_anulado=''0'' AND \(/);
});

test('un número también busca por código o RUC; muy corto no consulta', () => {
  assert.match(customerSearchQuery('162388', '20251222') ?? '', /m\.Id_Analit=162388\b/);
  assert.doesNotMatch(customerSearchQuery('20512345678', '20251222') ?? '', /Id_Analit=20512345678/);
  assert.equal(customerSearchQuery('ab', '20251222'), null);
});

test('código o RUC a medio escribir, también con letras; las palabras parciales van al nombre', () => {
  const columns = { id: 'id', names: ['nombre'], codes: ['codigo', 'ruc'] };
  assert.match(customerCondition('CLI001', columns) ?? '', /nombre .*OR codigo LIKE 'CLI001%' OR ruc LIKE 'CLI001%'/);
  assert.match(customerCondition('12345678=', columns) ?? '', /codigo LIKE '12345678=%'/);
  assert.match(customerCondition('001234', columns) ?? '', /codigo LIKE '001234%'/);
  assert.doesNotMatch(customerCondition('Ort Cast', columns) ?? '', /codigo/);
  assert.doesNotMatch(customerCondition("20601%' --", columns) ?? '', /codigo/);
});

test('solo se aceptan ids enteros positivos', () => {
  assert.match(customersByIdQuery([1, 2]), /IN \(1,2\)/);
  assert.throws(() => customersByIdQuery([0]));
  assert.throws(() => customersByIdQuery([1.5]));
});
