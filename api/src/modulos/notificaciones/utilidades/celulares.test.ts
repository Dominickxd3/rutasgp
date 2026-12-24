import assert from 'node:assert/strict';
import test from 'node:test';

import { avisoDeParada, horaReal, PARADA_LARGA_MS, placaEn } from './celulares';

test('el aviso conserva el camión que el celular llevaba en ese momento', () => {
  const historial = [{ plate: 'BBB-222', desde: 200, hasta: null }, { plate: 'AAA-111', desde: 100, hasta: 200 }];
  assert.equal(placaEn(historial, 150), 'AAA-111');
  assert.equal(placaEn(historial, 200), 'BBB-222');
  assert.equal(placaEn(historial, 50), null);
});

test('un reloj adelantado no deja avisos en el futuro', () => {
  const antes = new Date(1_000);
  const despues = new Date(2_000);
  assert.equal(horaReal(despues, antes), antes);
  assert.equal(horaReal(antes, despues), antes);
});

test('una parada avisa a los 10 minutos, siga detenido o no, y nunca si fue más corta', () => {
  assert.equal(avisoDeParada(0, null, PARADA_LARGA_MS - 1), null);
  assert.equal(avisoDeParada(0, null, PARADA_LARGA_MS), PARADA_LARGA_MS);
  assert.equal(avisoDeParada(0, PARADA_LARGA_MS * 3, PARADA_LARGA_MS * 4), PARADA_LARGA_MS);
  assert.equal(avisoDeParada(0, PARADA_LARGA_MS - 1, PARADA_LARGA_MS * 4), null);
});
