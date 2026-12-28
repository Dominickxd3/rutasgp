import type { ReactNode } from 'react';
import type { Order } from '../tipos/dispatch.types';
import { clientOf, kg, porPesar, productsOf, routeLabel } from '../utilidades/order-labels';

/** Pedidos de un viaje. Al tocar uno se abre su detalle con todos sus productos. */
export function TripOrders({ orders, tagOf, onOpen }: { orders: Order[]; tagOf: (order: Order) => ReactNode; onOpen: (id: number) => void }) {
  return <ul className="trip-orders">{orders.map(item => {
    const products = productsOf(item);
    return <li key={item.id_pedido}><button type="button" aria-haspopup="dialog" onClick={() => onOpen(item.id_pedido)}>
      <span><strong>{clientOf(item)}</strong>
        <small>#{item.numero.trim()} · {routeLabel(item)}</small>
        <small>{products.length === 1 ? products[0] : products.length + ' productos'}</small>{tagOf(item)}</span>
      <span className="trip-orders__weight"><strong>{porPesar(item) ? 'Por pesar' : kg(item.peso_neto)}</strong></span>
      <i className="pi pi-chevron-right" aria-hidden="true" /></button></li>;
  })}</ul>;
}
