import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order } from '../tipos/dispatch.types';
import { routeLabel } from './order-labels';

const conRuta = (ruta_nombre: string | null, ruta_cliente: string | null) => ({ ruta_nombre, ruta_cliente }) as Order;

test('la ruta «SIN RUTA» del ERP se muestra igual que no tener ruta', () => {
  assert.equal(routeLabel(conRuta('SIN RUTA', '099')), 'Sin ruta');
  assert.equal(routeLabel(conRuta(null, null)), 'Sin ruta');
  assert.equal(routeLabel(conRuta('SECTOR 03', '003')), 'Sector 03');
  assert.equal(routeLabel(conRuta(null, '003')), 'Ruta 003');
});
