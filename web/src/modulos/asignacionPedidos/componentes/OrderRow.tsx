import type { Order } from '../tipos/dispatch.types';
import type { OrderPlace } from '../tipos/punto.types';
import { clientOf, groupLabel, kg, porPesar, previousKg, productsOf, routeLabel } from '../utilidades/order-labels';
import { FALTA, lugarDe } from '../utilidades/puntos';
import type { TransferTag } from '../utilidades/trasbordos';
import './place.scss';
import './transfers.scss';

export type RowState = { selection: number[]; saving: boolean; full: boolean; onToggle: (order: Order) => void;
  /** null = todavía no se sabe dónde se entrega cada pedido. */
  places: Map<number, OrderPlace> | null; onPlace: (order: Order) => void;
  /** «Pedido con trasbordo»; los demás no llevan etiqueta. */
  transferTag?: (order: Order) => TransferTag | null };

/** Un pedido. En la ventana de su camión (`detailed`) lista todos los productos; con `readOnly` no se marca. */
export function OrderRow({ order, selection, saving, full, onToggle, places, onPlace, transferTag, detailed = false, readOnly = false }: RowState & {
  order: Order; detailed?: boolean; readOnly?: boolean;
}) {
  const route = routeLabel(order);
  const products = productsOf(order);
  const before = previousKg(order);
  const tag = transferTag?.(order);
  const place = places?.get(order.id_pedido);
  const checked = selection.includes(order.id_pedido);
  return <div role="row"
    className={'dispatch-row' + (checked ? ' is-selected' : '') + (!order.puede_cargar && !readOnly ? ' is-locked' : '')}
    onClick={event => { if (!readOnly && !(event.target as HTMLElement).closest('input, button')) onToggle(order); }}>
    {!readOnly && <span role="cell" className="dispatch-cell-check"><input type="checkbox"
      aria-label={'Seleccionar pedido ' + (order.numero || order.id_pedido)}
      checked={checked} disabled={saving || !order.puede_cargar || (full && !checked)}
      onChange={() => onToggle(order)} /></span>}
    <span role="cell" className="dispatch-cell-order"><strong>{order.numero || order.id_pedido}</strong></span>
    <span role="cell" className="dispatch-cell-client">
      <strong title={clientOf(order)}>{clientOf(order)}</strong>
      {detailed ? products.map((product, index) => <small key={index}>{product}</small>)
        : <small title={products.join('\n')}>{products.join(', ')}</small>}
      {tag && <span className="dispatch-tag dispatch-tag--transfer" title={tag.title}>{tag.label}</span>}
      {place && <button type="button" className="dispatch-place" aria-haspopup="dialog" title={'Punto de entrega: ' + lugarDe(place)} onClick={() => onPlace(order)}>
        <i className="pi pi-map-marker" aria-hidden="true" /><span>{lugarDe(place)}</span>
        {place.clientPoints > 1 && <span className="dispatch-tag dispatch-tag--muted">{place.clientPoints} puntos</span>}
        {FALTA[place.status] && <span className={'dispatch-tag dispatch-tag--' + (place.status === 'ELEGIR' ? 'pending' : 'muted')}>{FALTA[place.status]}</span>}
      </button>}
    </span>
    <span role="cell" className="dispatch-cell-route">
      {route === 'Sin ruta' ? <span className="dispatch-tag dispatch-tag--pending">Sin ruta</span> : <strong title={route}>{route}</strong>}
      <small title={groupLabel(order)}>{order.supervisor_nombre?.trim() || 'Sin cartera'}</small>
    </span>
    <span role="cell" className="dispatch-num dispatch-cell-weight">{porPesar(order) ? <span className="dispatch-tag dispatch-tag--muted">Por pesar</span> : <strong>{kg(order.peso_neto)}</strong>}
      {before && <small className="dispatch-changed" title="El peso cambió en el ERP después de cargarlo">Antes {before}</small>}</span>
  </div>;
}
