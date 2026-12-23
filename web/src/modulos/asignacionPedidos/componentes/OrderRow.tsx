import type { Order } from '../tipos/dispatch.types';
import { clientOf, groupLabel, kg, porPesar, previousKg, productsOf, routeLabel } from '../utilidades/order-labels';

export type RowState = { selection: number[]; saving: boolean; full: boolean; onToggle: (order: Order) => void };

/** Un pedido. En la ventana de su camión (`detailed`) lista todos los productos; con `readOnly` no se marca. */
export function OrderRow({ order, selection, saving, full, onToggle, detailed = false, readOnly = false }: RowState & {
  order: Order; detailed?: boolean; readOnly?: boolean;
}) {
  const route = routeLabel(order);
  const products = productsOf(order);
  const before = previousKg(order);
  const checked = selection.includes(order.id_pedido);
  return <div role="row"
    className={'dispatch-row' + (checked ? ' is-selected' : '') + (!order.puede_cargar && !readOnly ? ' is-locked' : '')}
    onClick={event => { if (!readOnly && !(event.target as HTMLElement).closest('input')) onToggle(order); }}>
    {!readOnly && <span role="cell" className="dispatch-cell-check"><input type="checkbox"
      aria-label={'Seleccionar pedido ' + (order.numero || order.id_pedido)}
      checked={checked} disabled={saving || !order.puede_cargar || (full && !checked)}
      onChange={() => onToggle(order)} /></span>}
    <span role="cell" className="dispatch-cell-order"><strong>{order.numero || order.id_pedido}</strong></span>
    <span role="cell" className="dispatch-cell-client">
      <strong title={clientOf(order)}>{clientOf(order)}</strong>
      {detailed ? products.map((product, index) => <small key={index}>{product}</small>)
        : <small title={products.join('\n')}>{products.join(', ')}</small>}
    </span>
    <span role="cell" className="dispatch-cell-route">
      {route === 'Sin ruta' ? <span className="dispatch-tag dispatch-tag--pending">Sin ruta</span> : <strong title={route}>{route}</strong>}
      <small title={groupLabel(order)}>{order.supervisor_nombre?.trim() || 'Sin cartera'}</small>
    </span>
    <span role="cell" className="dispatch-num dispatch-cell-weight">{porPesar(order) ? <span className="dispatch-tag dispatch-tag--muted">Por pesar</span> : <strong>{kg(order.peso_neto)}</strong>}
      {before && <small className="dispatch-changed" title="El peso cambió en el ERP después de cargarlo">Antes {before}</small>}</span>
  </div>;
}
