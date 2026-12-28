import type { Transfer } from '../tipos/trasbordo.types';
import { estadoTrasbordo, horaTrasbordo } from '../utilidades/trasbordos';

/** Trasbordos de una orden: a quién pasó sus pedidos o de quién los recibió. */
export function TripTransfers({ transfers, orderId, onOpen }: { transfers: Transfer[]; orderId: number; onOpen: (id: number) => void }) {
  return <ul className="trip-transfers">{transfers.map(item => {
    const gave = item.from.orderId === orderId;
    const state = estadoTrasbordo(item);
    return <li key={item.id}><button type="button" aria-haspopup="dialog" onClick={() => onOpen(item.id)}>
      <i className={'pi ' + (!gave ? 'pi-arrow-down-left' : item.to ? 'pi-arrow-up-right' : 'pi-send')} aria-hidden="true" />
      <span><small>{!gave ? 'Recibió de' : item.to ? 'Pasó a' : 'Entregó a'}</small>
        <strong>{!gave ? item.from.plate : item.to?.plate ?? item.agency ?? item.plate}</strong>
        <small>{horaTrasbordo(item.at)} · {item.orders.length === 1 ? '1 pedido' : item.orders.length + ' pedidos'}</small></span>
      <span className={'dispatch-tag dispatch-tag--' + state.tone}>{state.label}</span>
      <i className="pi pi-chevron-right" aria-hidden="true" /></button></li>;
  })}</ul>;
}
