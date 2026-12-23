import type { Order } from '../tipos/dispatch.types';
import { aProductos, aTitulo } from './dispatch-format';

const formatWeight = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 });
export const routeOf = (order: Order) => order.ruta_entrega?.startsWith('094')
  ? order.ruta_entrega.slice(3).trim() : order.ruta_cliente?.trim();
const formatTotal = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const totalKg = (list: Order[]) => formatTotal.format(sumKg(list)) + ' kg';
export const kg = (value: number | null | undefined) => value == null ? '—' : formatWeight.format(value) + ' kg';
export const sumKg = (list: Order[]) => list.reduce((total, order) => total + (order.peso_neto ?? 0), 0);
/** Peso con el que se cargó, solo si el ERP lo cambió después. */
export const previousKg = ({ id_vehiculo, peso_neto, peso_al_confirmar_carga: antes }: Pick<Order, 'id_vehiculo' | 'peso_neto' | 'peso_al_confirmar_carga'>) =>
  id_vehiculo !== null && antes != null && Math.abs(antes - (peso_neto ?? 0)) >= .001 ? kg(antes) : null;
export const clientOf = (order: Order) => order.cliente_nombre?.trim() || 'Cliente sin nombre';
export const productsOf = (order: Order) => {
  const productos = aProductos(order.productos ?? '');
  return productos.length ? productos : ['Producto sin descripción'];
};
// El ERP también tiene una ruta llamada «SIN RUTA»: es lo mismo que no tener ninguna
export const routeLabel = (order: Order) => {
  const nombre = aTitulo(order.ruta_nombre ?? '');
  if (/^sin ruta$/i.test(nombre)) return 'Sin ruta';
  return nombre || (routeOf(order) ? 'Ruta ' + routeOf(order) : 'Sin ruta');
};
export const groupLabel = (order: Order) =>
  (aTitulo(order.grupo_nombre ?? '') || 'Sin grupo') + ' · ' + (order.supervisor_nombre?.trim() || 'Sin cartera');
