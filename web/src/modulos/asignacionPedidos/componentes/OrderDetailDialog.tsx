import type { ReactNode } from 'react';
import type { Order } from '../tipos/dispatch.types';
import type { Transfer } from '../tipos/trasbordo.types';
import { clientOf, groupLabel, kg, porPesar, productsOf, routeLabel } from '../utilidades/order-labels';
import { FloatingWindow } from './FloatingWindow';
import { OrderTimeline } from './OrderTimeline';
import './transfers.scss';

/** Detalle de un pedido de la orden: ocupa el lugar de la ventana que lo abrió y al cerrarse vuelve a ella. */
export function OrderDetailDialog({ order, tag, note, transfers, plate, backLabel = 'Volver a la orden', onOpenTransfer, onClose }: {
  order: Order; tag: ReactNode; /** Si ya se trasbordó o falta, y a quién. */ note?: string; transfers: Transfer[]; plate: string; backLabel?: string; onOpenTransfer: (id: number) => void; onClose: () => void;
}) {
  const products = productsOf(order);
  return <FloatingWindow title={clientOf(order)} subtitle={`Pedido #${order.numero.trim()} · ${plate}`} icon="pi pi-box" tag={tag} className="order-detail" onClose={onClose}
    footer={<button type="button" className="dispatch-btn dispatch-btn--primary" onClick={onClose}><i className="pi pi-arrow-left" aria-hidden="true" />{backLabel}</button>}>
    <div className="dispatch-trip">
      <dl className="order-detail__facts">
        <div><dt>Peso neto</dt><dd>{porPesar(order) ? 'Por pesar' : kg(order.peso_neto)}</dd></div>
        <div><dt>Ruta</dt><dd>{routeLabel(order)}</dd></div>
        <div className="is-wide"><dt>Grupo y cartera</dt><dd>{groupLabel(order)}</dd></div>
        {note && <div className="is-wide"><dt>Trasbordo</dt><dd>{note}</dd></div>}
      </dl>
      <section><h3>{products.length === 1 ? 'Producto' : products.length + ' productos'}</h3>
        <ol className="order-detail__products">{products.map((product, index) => {
          // «MEDA-001 · Medallones de pavo»: el código va aparte; algunos no lo traen
          const [, code, name] = /^([A-Z]{2,}-\d+) · (.+)$/.exec(product) ?? [null, null, product];
          return <li key={index}><span aria-hidden="true">{index + 1}</span><p><strong>{name}</strong>{code && <small>Código {code}</small>}</p></li>;
        })}</ol></section>
      <OrderTimeline transfers={transfers} plate={plate} showEnd={false} onOpen={onOpenTransfer} />
    </div>
  </FloatingWindow>;
}
