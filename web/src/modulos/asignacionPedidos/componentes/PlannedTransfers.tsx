import { useState } from 'react';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import type { Schedule } from '../tipos/schedule.types';
import type { TransferPlan } from '../tipos/trasbordo.types';
import { totalKg } from '../utilidades/order-labels';
import { previstoDe, type PorTrasbordar } from '../utilidades/trasbordos';
import { PlannedOrdersDialog } from './PlannedOrdersDialog';

/** A dónde van los pedidos de un camión y si ya se sabe dónde se encuentran. */
function destino(orders: Order[], plans: TransferPlan[]): { label: string; detail: string; missing: boolean } {
  const list = orders.map(order => previstoDe(order, plans));
  const missing = list.filter(item => !item?.to).length;
  if (missing) return { label: 'Falta indicar', detail: missing === orders.length ? 'Quién recibe y dónde' : missing === 1 ? 'En 1 pedido' : `En ${missing} pedidos`, missing: true };
  const names = [...new Set(list.map(item => item!.to === 'AGENCIA' ? item!.agency ?? 'Agencia' : 'Camión del cliente'))];
  const places = [...new Set(list.map(item => item!.place).filter(Boolean))];
  return { label: names.join(', '), detail: places.join(', '), missing: false };
}

/** Lo que todavía tiene que pasar a otro vehículo hoy, por camión. */
export function PlannedTransfers({ groups, unassigned, vehicles, schedule, plans, onPlan, onRegister, onOpenOrders, onOpenDispatch }: {
  groups: PorTrasbordar[]; unassigned: Order[]; vehicles: Vehicle[]; schedule: Schedule; plans: TransferPlan[];
  onPlan: (group: PorTrasbordar) => void; onRegister: (group: PorTrasbordar) => void; onOpenOrders: () => void; onOpenDispatch: () => void;
}) {
  /** El camión cuya lista está abierta; 'sin-camion' para los que faltan asignar. */
  const [opened, setOpened] = useState<string | null>(null);
  const keyOf = (group: PorTrasbordar) => group.vehicleId + '-' + (group.orderId ?? 0);
  const plateOf = (group: PorTrasbordar) => vehicles.find(({ id_vehiculo: id }) => id === group.vehicleId)?.placa.trim() ?? '';
  // Si alguien los registra mientras se miran, la ventana se cierra sola
  const shown = groups.find(group => keyOf(group) === opened);
  return <>
    {unassigned.length > 0 && <div className="transfer-note"><i className="pi pi-truck" aria-hidden="true" />
      <p><strong>{unassigned.length === 1 ? '1 pedido de trasbordo sin camión' : unassigned.length + ' pedidos de trasbordo sin camión'}</strong><span>Asígnales un camión para poder indicar su punto de encuentro.</span></p>
      <button type="button" className="dispatch-btn" aria-haspopup="dialog" onClick={() => setOpened('sin-camion')}>Ver pedidos</button>
      <button type="button" className="dispatch-btn" onClick={onOpenOrders}>Ir a Asignación</button></div>}
    {groups.length > 0 && <table className="dispatch-order__table dispatch-day__table transfer-table transfer-table--plan">
      <thead><tr><th scope="col">Camión</th><th scope="col">Pedidos</th><th scope="col">Quién recibe</th><th scope="col">Orden de despacho</th><th scope="col"><span className="dispatch-sr">Acciones</span></th></tr></thead>
      <tbody>{groups.map(group => {
        const order = schedule.truckOrders.find(({ id }) => id === group.orderId);
        const trip = order && schedule.departures.find(({ id }) => id === order.departureId);
        const to = destino(group.orders, plans);
        return <tr key={keyOf(group)} onClick={() => setOpened(keyOf(group))}>
          <th scope="row"><i className="pi pi-truck" aria-hidden="true" />{plateOf(group)}</th>
          <td data-label="Pedidos"><strong>{group.orders.length === 1 ? '1 pedido' : group.orders.length + ' pedidos'}</strong><small>{totalKg(group.orders)}</small></td>
          <td data-label="Quién recibe">{to.missing ? <span className="dispatch-tag dispatch-tag--pending">{to.label}</span> : <strong>{to.label}</strong>}<small>{to.detail}</small></td>
          <td data-label="Orden de despacho">{order ? <><strong>{order.number}</strong><small>{trip?.driver.name}</small></> : <span className="dispatch-tag dispatch-tag--muted">Sin orden</span>}</td>
          <td onClick={event => event.stopPropagation()}><button type="button" className="dispatch-btn" aria-haspopup="dialog" onClick={() => setOpened(keyOf(group))}>Ver pedidos<span className="dispatch-sr"> de {plateOf(group)}</span></button>
            <button type="button" className={'dispatch-btn' + (to.missing ? ' dispatch-btn--primary' : '')} aria-haspopup="dialog" onClick={() => onPlan(group)}>{to.missing ? 'Programar' : 'Cambiar'}</button>
            {order ? <button type="button" className={'dispatch-btn' + (to.missing ? '' : ' dispatch-btn--primary')} aria-haspopup="dialog" onClick={() => onRegister(group)}>Registrar</button>
              : <button type="button" className={'dispatch-btn' + (to.missing ? '' : ' dispatch-btn--primary')} onClick={onOpenDispatch}>Crear orden</button>}</td>
        </tr>;
      })}</tbody></table>}
    {shown && <PlannedOrdersDialog title={plateOf(shown)} orders={shown.orders} plans={plans} onClose={() => setOpened(null)}
      footer={<button type="button" className="dispatch-btn dispatch-btn--primary" onClick={() => { setOpened(null); onPlan(shown); }}>Programar trasbordo</button>} />}
    {opened === 'sin-camion' && unassigned.length > 0 && <PlannedOrdersDialog title="Sin camión" orders={unassigned} plans={plans} onClose={() => setOpened(null)}
      footer={<button type="button" className="dispatch-btn dispatch-btn--primary" onClick={onOpenOrders}>Ir a Asignación</button>} />}
  </>;
}
