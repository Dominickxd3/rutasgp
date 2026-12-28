import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import { moverDia, ultimoDia } from '../utilidades/dispatch-format';
import { clientOf, faltanPesar, productsOf, routeLabel, totalKg } from '../utilidades/order-labels';
import { coincideLugar, contarLugares } from '../utilidades/puntos';
import { OrderRow, type RowState } from './OrderRow';

const CLOSE_MS = 180;

/** Pedidos que lleva un camión. Con `editing` se marcan y `actions` permite moverlos o retirarlos; si no, solo se leen. */
export function TruckOrdersDialog({ vehicle, orders, others, date, loading, editing, max, error, actions, onDate, onSelectMany, onClose, ...rows }: RowState & {
  vehicle: Vehicle; orders: Order[]; others: number; date: string; loading: boolean; editing: boolean; max: number; error: string; actions: ReactNode;
  onDate: (date: string) => void; onSelectMany: (ids: number[]) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const leaving = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    return () => clearTimeout(leaving.current);
  }, []);
  // Se quita cuando termina la animación de salida (dispatch.scss)
  function close() {
    if (leaving.current) return;
    leaving.current = setTimeout(onClose, CLOSE_MS);
    dialog.current?.close();
  }
  const [search, setSearch] = useState('');
  const [route, setRoute] = useState('');
  // Las rutas cambian de un día a otro: el filtro anterior podría ocultar todos los pedidos
  function changeDate(next: string) {
    if (!next || next > ultimoDia()) return;
    setRoute('');
    onDate(next);
  }
  const term = search.trim().toLocaleLowerCase('es');
  const routes = [...new Set(orders.map(routeLabel))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  const visible = orders.filter(order => (!route || routeLabel(order) === route)
    && (!term || [order.numero, clientOf(order), ...productsOf(order)].some(value => value?.toLocaleLowerCase('es').includes(term)) || coincideLugar(rows.places?.get(order.id_pedido), term)));
  const clients = new Set(orders.map(order => order.id_cliente)).size;
  const stops = rows.places && contarLugares(orders.map(order => order.id_pedido), rows.places);
  const loadable = visible.filter(order => order.puede_cargar).map(order => order.id_pedido);
  // Al filtrar no se desmarca nada: se avisa cuántos quedaron fuera de la vista
  const hidden = rows.selection.filter(id => !visible.some(order => order.id_pedido === id)).length;
  const withVisible = [...new Set([...rows.selection, ...loadable])];
  const all = loadable.length > 0 && loadable.every(order => rows.selection.includes(order));

  return <dialog ref={dialog} className={'dispatch-dialog' + (editing ? '' : ' dispatch-dialog--view')} aria-labelledby="camion-pedidos" onClose={close}
    onCancel={event => { event.preventDefault(); close(); }}>
    <div className="dispatch-dialog__box">
      <header className="dispatch-dialog__head">
        <span className="dispatch-dialog__icon"><i className="pi pi-truck" aria-hidden="true" /></span>
        <div>
          <h2 id="camion-pedidos">{vehicle.placa}</h2>
          <p>{editing ? 'Editar carga' : 'Detalle de carga'}</p>
        </div>
        <div className="dispatch-dialog__date">
          <button type="button" title="Día anterior" aria-label="Día anterior" disabled={rows.saving} onClick={() => changeDate(moverDia(date, -1))}>
            <i className="pi pi-chevron-left" aria-hidden="true" /></button>
          <input type="date" aria-label="Fecha de la carga" value={date} max={ultimoDia()} disabled={rows.saving} onChange={event => changeDate(event.target.value)} />
          <button type="button" title="Día siguiente" aria-label="Día siguiente" disabled={rows.saving || date >= ultimoDia()} onClick={() => changeDate(moverDia(date, 1))}>
            <i className="pi pi-chevron-right" aria-hidden="true" /></button>
        </div>
        <span className={'dispatch-tag ' + (orders.length ? 'dispatch-tag--loaded' : 'dispatch-tag--muted')}>{loading ? 'Cargando…' : orders.length ? 'Con carga' : 'Sin carga'}</span>
        <button type="button" className="dispatch-dialog__close" aria-label="Cerrar" onClick={close}>
          <i className="pi pi-times" aria-hidden="true" /></button>
      </header>
      {orders.length > 0 && <div className="dispatch-dialog__filters">
        <input type="search" aria-label="Buscar en este camión" placeholder="Buscar cliente, pedido o producto…" value={search}
          disabled={rows.saving} onChange={event => setSearch(event.target.value)} />
        <select aria-label="Ruta" value={route} disabled={rows.saving}
          onChange={event => setRoute(event.target.value)}>
          <option value="">Todas las rutas</option>
          {routes.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </div>}
      {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}
      <div className="dispatch-dialog__list" role="table" aria-label={'Pedidos del camión ' + vehicle.placa}>
        {visible.length > 0 && <div className="dispatch-row dispatch-row--head" role="row">
          {editing && <span role="columnheader"><input type="checkbox" aria-label={'Seleccionar los pedidos de ' + vehicle.placa}
            checked={all} disabled={!loadable.length || withVisible.length > max || rows.saving}
            onChange={() => onSelectMany(all ? rows.selection.filter(id => !loadable.includes(id)) : withVisible)} /></span>}
          <span role="columnheader">Pedido</span>
          <span role="columnheader">Cliente y producto</span>
          <span role="columnheader">Ruta / Cartera</span>
          <span role="columnheader" className="dispatch-num">Peso neto</span>
        </div>}
        {visible.map(order => <OrderRow key={order.id_pedido} order={order} detailed readOnly={!editing} {...rows} />)}
        {!orders.length && !(loading && error) && <p className="dispatch-empty" role="status">{loading ? 'Cargando los pedidos de ese día…' : 'Este camión no lleva pedidos de la fecha elegida.'}</p>}
        {orders.length > 0 && !visible.length && <p className="dispatch-empty">Ningún pedido de este camión coincide.</p>}
        {!loading && others > 0 && <p className="dispatch-dialog__note">
          {others === 1 ? 'Lleva además 1 pedido de otra fecha.' : `Lleva además ${others} pedidos de otras fechas.`}</p>}
      </div>
      <dl className="dispatch-dialog__stats">
        <div><dt>{orders.length === 1 ? 'Pedido' : 'Pedidos'}</dt><dd>{orders.length}</dd></div>
        <div><dt>{clients === 1 ? 'Cliente' : 'Clientes'}</dt><dd>{clients}</dd></div>
        {!!stops && <div><dt>{stops === 1 ? 'Lugar' : 'Lugares'}</dt><dd>{stops}</dd></div>}
        <div><dt>Peso neto</dt><dd>{totalKg(orders)}{faltanPesar(orders)}</dd></div>
      </dl>
      {editing && hidden > 0 && <p className="dispatch-dialog__note" role="status">{hidden === 1 ? '1 pedido marcado no se ve' : hidden + ' pedidos marcados no se ven'} con este filtro.</p>}
      {editing && orders.length > 0 && actions}
    </div>
  </dialog>;
}
