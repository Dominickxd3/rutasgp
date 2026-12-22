import assert from 'node:assert/strict';
import { test } from 'node:test';

import { crearVigia } from './conexion';

const sinEspera = () => ({ fin: Promise.resolve(), saltar: () => {} });

function vigiar(respuestas: boolean[]) {
  const vistos: string[] = [];
  const vigia = crearVigia({ probar: async () => respuestas.shift() ?? true, esperar: sinEspera });
  vigia.escuchar(() => vistos.push(vigia.estado()));
  return { vigia, vistos };
}

test('un fallo suelto no muestra el corte', async () => {
  const { vigia, vistos } = vigiar([false, true]);
  await vigia.sospechar();
  assert.deepEqual(vistos, ['comprobando', 'normal']);
});

test('sin respuesta dos veces se da por perdida y vuelve sola', async () => {
  const { vigia, vistos } = vigiar([false, false, false, true]);
  await vigia.sospechar();
  assert.deepEqual(vistos, ['comprobando', 'perdida', 'normal']);
});

test('varias consultas fallidas a la vez abren una sola revisión', async () => {
  const { vigia, vistos } = vigiar([false, false, true]);
  await Promise.all([vigia.sospechar(), vigia.sospechar(), vigia.sospechar()]);
  assert.deepEqual(vistos, ['comprobando', 'perdida', 'normal']);
});
