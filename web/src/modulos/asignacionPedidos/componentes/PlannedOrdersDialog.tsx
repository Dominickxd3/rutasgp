import type { ReactNode } from 'react';
import type { Order } from '../tipos/dispatch.types';
import type { TransferPlan } from '../tipos/trasbordo.types';
import { clientOf, kg, porPesar, productsOf, routeLabel, totalKg } from '../utilidades/order-labels';
import { previstoDe } from '../utilidades/trasbordos';
import { FloatingWindow } from './FloatingWindow';
import './dispatch-order.scss';
import './transfers.scss';

/** Qué pedidos faltan trasbordar: cliente, productos, peso y a dónde va cada uno. */
export function PlannedOrdersDialog({ title, orders, plans, footer, onClose }: { title: string; orders: Order[]; plans: TransferPlan[]; footer: ReactNode; onClose: () => void }) {
  return <FloatingWindow title={title} subtitle={`Por trasbordar · ${orders.length === 1 ? '1 pedido' : orders.length + ' pedidos'} · ${totalKg(orders)}`}
    icon="pi pi-arrow-right-arrow-left" className="transfer-window" footer={footer} onClose={onClose}>
    <div className="dispatch-trip"><section><ul className="dispatch-trip__orders">{orders.map(order => {
      const plan = previstoDe(order, plans);
      return <li key={order.id_pedido}>
        <span><strong>{clientOf(order)}</strong>
          {productsOf(order).map((product, index) => <span key={index} className="dispatch-trip__product">{product}</span>)}
          <small>#{order.numero.trim()} · {routeLabel(order)}</small>
          <small className={plan?.to ? 'transfer-planned' : 'dispatch-changed'}>{!plan?.to ? 'Falta indicar quién recibe'
            : (plan.to === 'AGENCIA' ? 'Agencia ' + (plan.agency ?? '') : 'Camión del cliente').trim() + (plan.place ? ' · ' + plan.place : '')}</small></span>
        <span className="dispatch-num">{porPesar(order) ? 'Por pesar' : kg(order.peso_neto)}</span></li>;
    })}</ul></section></div>
  </FloatingWindow>;
}
