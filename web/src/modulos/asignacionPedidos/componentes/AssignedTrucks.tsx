import { useState, type ReactNode } from 'react';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import { normalizarPlaca } from '../utilidades/buscar-camiones';
import { faltanPesar, totalKg } from '../utilidades/order-labels';
import type { RowState } from './OrderRow';
import { TruckOrdersDialog } from './TruckOrdersDialog';

/** Camiones con carga: el ojo abre sus pedidos solo para verlos; el lápiz, para moverlos o retirarlos. */
export function AssignedTrucks({ vehicles, orders, closed, missing, onOrder, ...dialog }: RowState & {
  /** Camiones cerrados por su orden de despacho, y el número de esta. */
  closed: Map<number, string>;
  /** Camiones con pedidos sin orden de despacho, y cuántos son. */
  missing: Map<number, number>; onOrder: (vehicleId: number) => void;
  vehicles: Vehicle[]; orders: Order[]; date: string; loading: boolean; max: number; error: string; actions: ReactNode;
  onDate: (date: string) => void; onSelectMany: (ids: number[]) => void;
}) {
  const [plate, setPlate] = useState('');
  const [otherDates, setOtherDates] = useState(false);
  const [opened, setOpened] = useState<{ id: number; editing: boolean } | null>(null);
  const trucks = vehicles.map(vehicle => {
    const list = orders.filter(order => order.id_vehiculo === vehicle.id_vehiculo);
    return { vehicle, list, clients: new Set(list.map(order => order.id_cliente)).size,
      // Pedidos que siguen a bordo pero son de otra fecha
      others: Math.max(0, vehicle.pedidos_a_bordo - list.length) };
  });
  const visible = trucks
    .filter(({ vehicle, list, others }) => (list.length || (otherDates && others)) && normalizarPlaca(vehicle.placa).includes(normalizarPlaca(plate)))
    .sort((a, b) => b.list.length - a.list.length || a.vehicle.placa.localeCompare(b.vehicle.placa, 'es'));
  const current = opened && trucks.find(({ vehicle }) => vehicle.id_vehiculo === opened.id);

  const waiting = trucks.filter(({ vehicle }) => missing.has(vehicle.id_vehiculo)).length;

  return <div className="dispatch-fleet">
    <div className="dispatch-fleet__tools">
      <input type="search" aria-label="Buscar por placa" placeholder="Buscar por placa…" value={plate} onChange={event => setPlate(event.target.value)} />
      <label className="dispatch-fleet__others"><input type="checkbox" checked={otherDates}
        onChange={event => setOtherDates(event.target.checked)} />Mostrar otras fechas</label>
    </div>
    <div className="dispatch-fleet__title">
      <h2>{otherDates ? 'Vehículos con carga' : 'Vehículos con carga del día'}</h2>
      <span role="status">{visible.length} {visible.length === 1 ? 'vehículo' : 'vehículos'}</span>
    </div>
    {waiting > 0 && <p className="dispatch-fleet__missing" role="status"><i className="pi pi-exclamation-triangle" aria-hidden="true" />
      <span><strong>{waiting === 1 ? '1 camión sin orden de despacho.' : waiting + ' camiones sin orden de despacho.'}</strong> El chofer no recibe esos pedidos en la app hasta que la tenga.</span></p>}
    <div className="dispatch-fleet__list" role="table" aria-label="Vehículos con carga">
      <div className="dispatch-fleet__row dispatch-fleet__row--head" role="row">
        <span role="columnheader">Vehículo</span>
        <span role="columnheader" className="dispatch-num">Pedidos</span>
        <span role="columnheader" className="dispatch-num">Clientes</span>
        <span role="columnheader" className="dispatch-num">Peso neto</span>
        <span role="columnheader">Estado</span>
        <span role="columnheader"><span className="dispatch-sr">Acciones</span></span>
      </div>
      {visible.map(({ vehicle, list, clients, others }) => <div key={vehicle.id_vehiculo} className="dispatch-fleet__row" role="row"
        onClick={event => { if (!(event.target as HTMLElement).closest('.dispatch-fleet__actions, .dispatch-fleet__order')) setOpened({ id: vehicle.id_vehiculo, editing: false }); }}>
        <span role="cell" className="dispatch-fleet__plate"><i className="pi pi-truck" aria-hidden="true" /><strong>{vehicle.placa}</strong></span>
        <span role="cell" className="dispatch-num"><strong>{list.length}</strong><small> {list.length === 1 ? 'pedido' : 'pedidos'}</small></span>
        <span role="cell" className="dispatch-num">{clients}<small> {clients === 1 ? 'cliente' : 'clientes'}</small></span>
        <span role="cell" className="dispatch-num"><strong>{list.length ? totalKg(list) : '—'}</strong>{faltanPesar(list) && <small>{faltanPesar(list)}</small>}</span>
        <span role="cell" className="dispatch-fleet__state">
          {list.length > 0 && (missing.has(vehicle.id_vehiculo)
            ? <button type="button" className="dispatch-btn dispatch-fleet__order" aria-haspopup="dialog" aria-label={'Crear la orden de despacho de ' + vehicle.placa}
              onClick={() => onOrder(vehicle.id_vehiculo)}>Crear orden</button>
            : <span className={'dispatch-tag dispatch-tag--' + (closed.has(vehicle.id_vehiculo) ? 'info' : 'loaded')}>{closed.has(vehicle.id_vehiculo) ? 'Con orden' : 'Con carga'}</span>)}
          {otherDates && others > 0 && <span className="dispatch-tag dispatch-tag--pending">{others} de otra fecha</span>}
        </span>
        <span role="cell" className="dispatch-fleet__actions">
          <button type="button" title="Ver detalle" aria-label={'Ver los pedidos de ' + vehicle.placa} aria-haspopup="dialog"
            onClick={() => setOpened({ id: vehicle.id_vehiculo, editing: false })}><i className="pi pi-eye" aria-hidden="true" /></button>
          <button type="button" title={closed.has(vehicle.id_vehiculo) ? 'Orden ' + closed.get(vehicle.id_vehiculo) + ': solo un administrador puede reabrir su salida' : list.length ? 'Editar carga' : 'Para editarla, elija la fecha de esos pedidos'}
            aria-label={'Editar la carga de ' + vehicle.placa} aria-haspopup="dialog" disabled={!list.length || closed.has(vehicle.id_vehiculo)}
            onClick={() => setOpened({ id: vehicle.id_vehiculo, editing: true })}><i className="pi pi-pencil" aria-hidden="true" /></button>
        </span>
      </div>)}
      {!visible.length && <p className="dispatch-empty">{dialog.loading ? 'Cargando los pedidos de ese día…' : plate ? `Ningún camión con carga coincide con «${plate}».` : 'Todavía no hay camiones con pedidos asignados.'}</p>}
    </div>
    {opened && current && <TruckOrdersDialog key={opened.id} vehicle={current.vehicle} orders={current.list} others={current.others}
      editing={opened.editing} {...dialog} onClose={() => { setOpened(null); dialog.onSelectMany([]); }} />}
  </div>;
}
