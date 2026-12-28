import { useState } from 'react';
import { askConfirmation, notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { useSchedule } from '../hooks/useSchedule';
import { createOrders } from '../servicios/schedule.service';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import type { Departure, TruckOrder } from '../tipos/schedule.types';
import { buscarPersonas } from '../utilidades/buscar-personas';
import { porViaje, retorno, type Retorno } from '../utilidades/cumplimiento';
import { estadoSalida, type EstadoSalida } from '../utilidades/estado-salida';
import { pedidosPorViaje } from '../utilidades/orden-camion';
import { faltanPesar, routeLabel, totalKg } from '../utilidades/order-labels';
import { resumenRutas } from '../utilidades/resumen-rutas';
import { DepartureDialog } from './DepartureDialog';
import { TruckHistoryDialog } from './TruckHistoryDialog';
import './dispatch-order.scss';

type Row = EstadoSalida & { key: string; id: number; plate: string; load: Order[]; departure?: Departure; order?: TruckOrder;
  /** Pedidos del camión que no entraron en ninguna orden. */
  loose: number; trip: number | null; back: Retorno | null;
  /** El último viaje del camión: desde ahí se agrega otro. */
  last: boolean };
type Filter = 'all' | 'pending' | 'done';
const hour = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' });
const FILTERS: [Filter, string][] = [['all', 'Todos'], ['pending', 'Pendientes'], ['done', 'Listos']];

/** Programación del día: a qué hora sale cada camión, con quién y con qué orden de despacho. */
export function DispatchOrder({ date, orders, vehicles }: { date: string; orders: Order[]; vehicles: Vehicle[] }) {
  const { schedule, error, reload } = useSchedule(date);
  // null = camión por elegir
  const [opened, setOpened] = useState<{ vehicleId: number | null; departureId: number | null } | null>(null);
  const [history, setHistory] = useState<{ id: number; plate: string } | null>(null);
  const [creating, setCreating] = useState(false);
  /** Salidas marcadas para generar su orden. */
  const [marked, setMarked] = useState<number[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  if (!schedule) return <p className={error ? 'dispatch-message dispatch-message--error' : 'dispatch-empty'} role={error ? 'alert' : 'status'}>
    {error || 'Cargando la orden de despacho…'}</p>;

  const { departures, exits, entries, ready, returnReady, tripsReady, truckOrders, truckOrdersReady } = schedule;
  const ordersOf = (vehicleId: number) => orders.filter(item => item.id_vehiculo === vehicleId);
  // Los que llevan pedidos ese día y los que ya tienen salida, aunque no lleven
  const trucks = [
    ...vehicles.filter(({ id_vehiculo: id }) => ordersOf(id).length || departures.some(item => item.vehicleId === id))
      .map(({ id_vehiculo: id, placa }) => ({ id, plate: placa.trim() })),
    ...[...new Map(departures.filter(item => !vehicles.some(({ id_vehiculo: id }) => id === item.vehicleId)).map(item => [item.vehicleId, { id: item.vehicleId, plate: item.plate }])).values()],
  ].sort((a, b) => a.plate.localeCompare(b.plate, 'es'));
  /** Los viajes de un camión en orden, cada uno con lo que el GPS detectó para él. */
  const tripsOf = (vehicleId: number) => {
    const own = departures.filter(item => item.vehicleId === vehicleId).sort((a, b) => a.time.localeCompare(b.time));
    const moves = porViaje(date, own.map(({ time }) => time), exits.filter(item => item.vehicleId === vehicleId), entries.filter(item => item.vehicleId === vehicleId));
    return own.map((departure, index) => ({ departure, trip: own.length > 1 ? index + 1 : null,
      back: retorno(date, departure.time, departure.returnTime, moves[index].exits, moves[index].entries) }));
  };
  // Una fila por viaje; el camión sin programar tiene una sola
  const rows = trucks.flatMap((truck): Row[] => {
    const trips = tripsOf(truck.id);
    const load = ordersOf(truck.id);
    if (!trips.length) return [{ ...truck, key: 't' + truck.id, departure: undefined, trip: null, back: null, load, loose: 0, last: false, ...estadoSalida() }];
    const { byTrip, loose } = pedidosPorViaje(trips.map(({ departure }) => departure), load, truckOrders.filter(item => item.vehicleId === truck.id));
    return trips.map((item, index) => {
      const order = truckOrders.find(({ departureId }) => departureId === item.departure.id);
      const own = byTrip.get(item.departure.id) ?? [];
      const last = index === trips.length - 1;
      return { ...truck, ...item, key: 'v' + item.departure.id, load: own, loose: last ? loose.length : 0, last, order,
        ...(order ? { label: 'Con orden', complete: true } : estadoSalida(item.departure, truckOrdersReady && own.length > 0)) };
    });
  });
  const pending = rows.filter(row => !row.complete);
  const visible = rows.filter(row => (filter === 'all' || row.complete === (filter === 'done'))
    && buscarPersonas([{ id: row.id, name: [row.plate, row.plate.replace('-', ''), row.departure?.driver.name, row.departure?.assistant?.name].join(' ') }], search).length > 0);
  const count = { all: rows.length, pending: pending.length, done: rows.length - pending.length };
  // Va en una orden lo que ya tiene hora, chofer y pedidos; el auxiliar puede faltar
  const canOrder = (row: Row) => truckOrdersReady && !!row.departure && !row.order && row.load.length > 0;
  const chosen = rows.filter(row => canOrder(row) && marked.includes(row.departure!.id));
  const selectable = visible.filter(canOrder);
  const allMarked = selectable.length > 0 && selectable.every(row => chosen.includes(row));
  const toggle = (id: number) => setMarked(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);

  async function generate() {
    const alone = chosen.filter(row => !row.departure!.assistant).map(({ plate }) => plate);
    if (!(await askConfirmation({ title: chosen.length === 1 ? `¿Generar la orden de ${chosen[0].plate}?` : `¿Generar ${chosen.length} órdenes, una por camión?`, confirmLabel: 'Sí, generar',
      text: `${chosen.slice(0, 6).map(({ plate, load }) => `${plate}: ${load.length === 1 ? '1 pedido' : load.length + ' pedidos'} (${totalKg(load)}${faltanPesar(load)})`).join('; ')}${chosen.length > 6 ? '…' : ''}. Sus pedidos quedan cerrados; los demás camiones siguen abiertos.${alone.length ? ' Sin auxiliar: ' + alone.join(', ') + '.' : ''}` }))) return;
    setCreating(true);
    try {
      await createOrders(date, chosen.map(({ id, departure, load }) => ({ vehicleId: id, departureId: departure!.id, orders: load.map(item => item.id_pedido) })));
      setMarked([]);
      notifySuccess(chosen.length === 1 ? 'Orden generada' : chosen.length + ' órdenes generadas', chosen.map(({ plate }) => plate).join(', '));
    } catch (failure) {
      notifyError('No se generó la orden', (failure as Error).message);
    } finally {
      setCreating(false);
      reload();
    }
  }

  return <div className="dispatch-order">
    {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}
    {!ready && <p className="dispatch-order__notice" role="status">Todavía no se puede guardar: falta activar las órdenes de despacho en la base de datos.</p>}

    {rows.length > 0 && <section className="dispatch-day__card" aria-label="Órdenes de despacho">
      <div>
        <div><h2>Órdenes de despacho</h2>
          <p role="status">{chosen.length ? (chosen.length === 1 ? '1 salida marcada' : chosen.length + ' salidas marcadas') + ': cada una tendrá su propia orden' : 'Cada camión tiene su propia orden. Marca uno o varios para generarlas.'}</p></div>
        <button type="button" className="dispatch-btn dispatch-btn--primary" disabled={creating || !chosen.length} onClick={() => void generate()}
          title={!truckOrdersReady ? 'Falta activar las órdenes de despacho en la base' : undefined}>
          {creating ? 'Generando…' : chosen.length ? chosen.length > 1 ? `Generar ${chosen.length} órdenes` : 'Generar orden' : 'Generar orden'}</button>
      </div>
      {truckOrders.length > 0 && <ul className="dispatch-day__orders">{truckOrders.map(({ number, confirmedBy, confirmedAt, departureId }) => { const departure = departures.find(({ id }) => id === departureId);
        // Los que siguen en el camión: si el ERP anula uno, deja de contar
        const total = rows.find(row => row.departure?.id === departureId)?.load.length ?? 0; return <li key={number}>
        <strong>{number}</strong>
        <span>{departure?.plate} · sale {departure?.time} · {total === 1 ? '1 pedido' : total + ' pedidos'}</span>
        <small>{hour.format(new Date(confirmedAt))} · {confirmedBy}</small></li>; })}</ul>}
      <div><span>Programación de vehículos</span><strong>{count.done} de {rows.length} listos</strong>
        <progress max={rows.length} value={count.done} aria-label="Avance de la programación" /></div>
    </section>}
    <div className="dispatch-day__tools">
      <div className="dispatch-day__filters" role="group" aria-label="Filtrar por estado">
        {FILTERS.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
          {label} · {count[key]}</button>)}
      </div>
      <button type="button" className="dispatch-btn" aria-haspopup="dialog" onClick={() => setOpened({ vehicleId: null, departureId: null })}>
        <i className="pi pi-plus" aria-hidden="true" /> Programar camión</button>
    </div>
    <input type="search" className="dispatch-day__search" aria-label="Buscar vehículo, chofer o auxiliar" placeholder="Buscar vehículo, chofer o auxiliar…"
      value={search} onChange={event => setSearch(event.target.value)} />

    {visible.length > 0 ? <table className="dispatch-order__table dispatch-day__table">
      <thead><tr><th scope="col" className="dispatch-day__check"><input type="checkbox" aria-label="Marcar todas las salidas listas" checked={allMarked} disabled={!selectable.length || creating}
          onChange={() => setMarked(allMarked ? [] : [...new Set([...marked, ...selectable.map(row => row.departure!.id)])])} /></th>
        <th scope="col">Vehículo / Pedidos</th><th scope="col">Salida prevista</th><th scope="col">Retorno previsto</th>
        <th scope="col">Personal asignado</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
      <tbody>{visible.map(row => { const { key, id, plate, trip, last, departure, back, load, loose, label, complete, order: own } = row; const entry = back?.entry; return <tr key={key} onClick={() => setOpened({ vehicleId: id, departureId: departure?.id ?? null })}>
        <td className="dispatch-day__check" onClick={event => event.stopPropagation()}>{!own && <input type="checkbox" aria-label={'Marcar la salida de ' + plate + (trip ? ', viaje ' + trip : '')}
          checked={chosen.includes(row)} disabled={!canOrder(row) || creating} onChange={() => toggle(departure!.id)}
          title={canOrder(row) || !truckOrdersReady ? undefined : !departure ? 'Falta programar su horario y chofer' : 'Todavía no lleva pedidos'} />}</td>
        <th scope="row" title={resumenRutas(load.map(routeLabel))}><i className="pi pi-truck" aria-hidden="true" />{plate}
          <small>{trip && 'Viaje ' + trip + ' · '}{load.length === 1 ? '1 pedido' : load.length + ' pedidos'}</small>
          {loose > 0 && <small className="dispatch-changed">{loose === 1 ? '1 pedido fuera de la orden' : loose + ' pedidos fuera de la orden'}</small>}</th>
        <td data-label="Salida prevista">{departure ? <strong>{departure.time}</strong> : <span>Sin horario</span>}</td>
        <td data-label="Retorno previsto">{departure?.returnTime ? <strong>{departure.returnTime}</strong> : <span>Sin horario</span>}{entry && <small>Llegó {entry}</small>}</td>
        <td data-label="Personal" className="dispatch-day__crew">
          <div><i className="pi pi-user" role="img" aria-label="Chofer" />{departure?.driver.name ?? 'Sin chofer'}</div>
          <div><i className="pi pi-users" role="img" aria-label="Auxiliar" /><span>{departure?.assistant?.name ?? 'Sin auxiliar'}</span></div></td>
        <td data-label="Estado"><span className={'dispatch-tag dispatch-tag--' + (own ? 'info' : complete ? 'loaded' : 'pending')}>{label}</span>{own && <small>{own.number}</small>}</td>
        <td>{last && tripsReady && <button type="button" className="dispatch-day__icon" aria-haspopup="dialog" aria-label={'Agregar otro viaje a ' + plate} title="Agregar otro viaje"
          onClick={event => { event.stopPropagation(); setOpened({ vehicleId: id, departureId: null }); }}><i className="pi pi-plus" aria-hidden="true" /></button>}
          <button type="button" className="dispatch-day__icon" aria-haspopup="dialog" aria-label={'Ver historial de ' + plate} title="Ver historial"
          onClick={event => { event.stopPropagation(); setHistory({ id, plate }); }}><i className="pi pi-history" aria-hidden="true" /></button>
          <button type="button" className="dispatch-btn" aria-haspopup="dialog">{own ? 'Ver orden' : complete ? 'Editar' : departure ? 'Completar' : 'Programar'}<span className="dispatch-sr"> {plate}</span></button></td>
      </tr>; })}</tbody>
    </table> : <p className="dispatch-empty">{!rows.length ? 'Todavía no hay camiones con pedidos en esta fecha.'
      : search.trim() ? 'Ningún vehículo ni persona coincide.' : filter === 'pending' ? 'No queda ningún camión pendiente.' : 'Todavía no hay camiones listos.'}</p>}

    {history && <TruckHistoryDialog vehicleId={history.id} plate={history.plate} onClose={() => setHistory(null)} />}
    {opened && <DepartureDialog date={date} vehicleId={opened.vehicleId} departureId={opened.departureId} departures={departures} vehicles={vehicles} ordersOf={ordersOf}
      truckOrders={truckOrders} truckOrdersReady={truckOrdersReady}
      ready={ready} returnReady={returnReady} tripsReady={tripsReady} onSaved={reload} onClose={() => setOpened(null)} />}
  </div>;
}
