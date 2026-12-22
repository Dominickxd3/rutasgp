import assert from 'node:assert/strict';
import test from 'node:test';

import { cambioPorErp, USUARIO_ERP } from './estado-erp';

test('si el cliente se anula en el ERP su geocerca se inhabilita, y vuelve si lo activan', () => {
  assert.equal(cambioPorErp({ activa: true, ultimoCambioDe: null }, [true]), 'DESACTIVAR');
  assert.equal(cambioPorErp({ activa: false, ultimoCambioDe: USUARIO_ERP }, [false]), 'ACTIVAR');
});

test('lo que anuló una persona no se reactiva solo', () => {
  assert.equal(cambioPorErp({ activa: false, ultimoCambioDe: 'Ana' }, [false]), null);
  assert.equal(cambioPorErp({ activa: false, ultimoCambioDe: null }, [false]), null);
});

test('sin cambios, o si el ERP no informa el estado, no se toca nada', () => {
  assert.equal(cambioPorErp({ activa: true, ultimoCambioDe: null }, [false]), null);
  assert.equal(cambioPorErp({ activa: false, ultimoCambioDe: USUARIO_ERP }, [true]), null);
  assert.equal(cambioPorErp({ activa: true, ultimoCambioDe: null }, [undefined]), null);
});

test('un mercado con varios clientes sigue activo mientras quede uno', () => {
  const activa = { activa: true, ultimoCambioDe: null };
  assert.equal(cambioPorErp(activa, [true, false, true]), null);
  assert.equal(cambioPorErp(activa, [true, true]), 'DESACTIVAR');
  assert.equal(cambioPorErp(activa, [true, undefined]), null);
  assert.equal(cambioPorErp({ activa: false, ultimoCambioDe: USUARIO_ERP }, [true, false]), 'ACTIVAR');
});
